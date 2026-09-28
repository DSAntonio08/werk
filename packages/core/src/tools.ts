import { execFile } from "node:child_process";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { ApprovalPolicy, PendingAction } from "@roku/protocol";
import type { Sandbox } from "@roku/sandbox";
import { tool, type ToolSet } from "ai";
import { z } from "zod";
import { decideExec, decideWrite, type Decision } from "./policy.ts";

const execFileAsync = promisify(execFile);

const MAX_READ_LINES = 2000;
const MAX_LINE_CHARS = 2000;
const MAX_LIST_ENTRIES = 500;
const MAX_SEARCH_CHARS = 30_000;
const IGNORED_DIRS = new Set([".git", "node_modules", "dist", "build", ".turbo", ".next"]);

export interface ToolContext {
  sandbox: Sandbox;
  policy: ApprovalPolicy;
  signal: AbortSignal;
  onOutput: (chunk: string) => void;
}

export interface ToolResult {
  ok: boolean;
  /** Full text returned to the model. */
  output: string;
  /** One-line summary for UIs. */
  summary: string;
}

interface ToolDef<S extends z.ZodType> {
  description: string;
  schema: S;
  /** Returns the action to approve, or null if the call never needs approval. */
  approval?: (input: z.infer<S>, ctx: ToolContext) => Promise<{ decision: Decision; action: PendingAction } | null>;
  run: (input: z.infer<S>, ctx: ToolContext) => Promise<ToolResult>;
}

const define = <S extends z.ZodType>(def: ToolDef<S>) => def;

const ok = (output: string, summary: string): ToolResult => ({ ok: true, output, summary });
const fail = (message: string): ToolResult => ({ ok: false, output: `Error: ${message}`, summary: message });

export const tools = {
  read_file: define({
    description:
      "Read a text file from the workspace. Returns lines prefixed with 1-based line numbers. " +
      "Use offset/limit to page through large files.",
    schema: z.object({
      path: z.string().describe("Path relative to the workspace root"),
      offset: z.number().int().min(1).optional().describe("First line to read (1-based)"),
      limit: z.number().int().min(1).max(MAX_READ_LINES).optional(),
    }),
    async run({ path: p, offset = 1, limit = MAX_READ_LINES }, { sandbox }) {
      const text = await sandbox.readFile(p);
      const lines = text.split("\n");
      const slice = lines.slice(offset - 1, offset - 1 + limit);
      const body = slice
        .map((line, i) => {
          const clipped = line.length > MAX_LINE_CHARS ? `${line.slice(0, MAX_LINE_CHARS)}…` : line;
          return `${String(offset + i).padStart(6)}|${clipped}`;
        })
        .join("\n");
      const end = offset - 1 + slice.length;
      const more = end < lines.length ? `\n\n[${lines.length - end} more lines; continue with offset=${end + 1}]` : "";
      return ok(body + more || "(empty file)", `Read ${p} (lines ${offset}-${end} of ${lines.length})`);
    },
  }),

  list_files: define({
    description:
      "List files in the workspace, respecting .gitignore. Optionally filter with a glob like '**/*.ts'.",
    schema: z.object({
      path: z.string().optional().describe("Directory relative to the workspace root (default: root)"),
      glob: z.string().optional(),
    }),
    async run({ path: dir = ".", glob }, { sandbox, signal }) {
      const abs = sandbox.resolve(dir);
      let files: string[];
      try {
        const args = ["--files", "--hidden", "-g", "!.git", ...(glob ? ["-g", glob] : [])];
        const { stdout } = await execFileAsync("rg", args, { cwd: abs, signal, maxBuffer: 16 * 1024 * 1024 });
        files = stdout.split("\n").filter(Boolean).sort();
      } catch (err) {
        // rg exits 1 when nothing matches.
        if ((err as { code?: unknown }).code === 1) files = [];
        else if ((err as { code?: unknown }).code === "ENOENT") files = await walk(abs, glob);
        else throw err;
      }
      const shown = files.slice(0, MAX_LIST_ENTRIES);
      const more = files.length > shown.length ? `\n\n[${files.length - shown.length} more files not shown]` : "";
      return ok(shown.join("\n") + more || "(no files)", `Listed ${files.length} files in ${dir}`);
    },
  }),

  search: define({
    description: "Search file contents with a regular expression (ripgrep syntax). Returns matching lines with paths and line numbers.",
    schema: z.object({
      pattern: z.string(),
      path: z.string().optional().describe("File or directory to search (default: workspace root)"),
      glob: z.string().optional().describe("Only search files matching this glob, e.g. '*.ts'"),
      ignore_case: z.boolean().optional(),
    }),
    async run({ pattern, path: p = ".", glob, ignore_case }, { sandbox, signal }) {
      const target = sandbox.resolve(p);
      const args = ["-n", "--no-heading", "--color=never", "--max-columns=300", "-g", "!.git", "--hidden"];
      if (ignore_case) args.push("-i");
      if (glob) args.push("-g", glob);
      args.push("-e", pattern, path.relative(sandbox.root, target) || ".");
      try {
        const { stdout } = await execFileAsync("rg", args, { cwd: sandbox.root, signal, maxBuffer: 16 * 1024 * 1024 });
        const count = stdout.split("\n").filter(Boolean).length;
        const out = stdout.length > MAX_SEARCH_CHARS ? `${stdout.slice(0, MAX_SEARCH_CHARS)}\n[output truncated]` : stdout;
        return ok(out, `Found ${count} matches for /${pattern}/`);
      } catch (err) {
        const e = err as { code?: unknown; stderr?: string };
        if (e.code === 1) return ok("(no matches)", `No matches for /${pattern}/`);
        if (e.code === "ENOENT") return fail("ripgrep (rg) is not installed");
        return fail(e.stderr?.trim() || String(err));
      }
    },
  }),

  edit_file: define({
    description:
      "Replace an exact string in a file. old_string must match the file exactly, including whitespace, " +
      "and must be unique unless replace_all is true. Read the file first.",
    schema: z.object({
      path: z.string(),
      old_string: z.string().min(1),
      new_string: z.string(),
      replace_all: z.boolean().optional(),
    }),
    async approval(input, { policy }) {
      return {
        decision: decideWrite(policy),
        action: { kind: "write", path: input.path, preview: editPreview(input.old_string, input.new_string) },
      };
    },
    async run({ path: p, old_string, new_string, replace_all }, { sandbox }) {
      const text = await sandbox.readFile(p);
      const count = text.split(old_string).length - 1;
      if (count === 0) return fail(`old_string not found in ${p}. Read the file again and match it exactly.`);
      if (count > 1 && !replace_all) {
        return fail(`old_string matches ${count} times in ${p}. Include more context or set replace_all.`);
      }
      const updated = replace_all ? text.split(old_string).join(new_string) : text.replace(old_string, () => new_string);
      await sandbox.writeFile(p, updated);
      return ok(`Edited ${p} (${count} replacement${count > 1 ? "s" : ""}).`, `Edited ${p}`);
    },
  }),

  write_file: define({
    description: "Create a file or overwrite it entirely. Prefer edit_file for changes to existing files.",
    schema: z.object({ path: z.string(), content: z.string() }),
    async approval(input, { policy, sandbox }) {
      const exists = await stat(sandbox.resolve(input.path)).then(() => true, () => false);
      const preview = `${exists ? "Overwrite" : "Create"} (${input.content.split("\n").length} lines)\n\n${clip(input.content, 1500)}`;
      return { decision: decideWrite(policy), action: { kind: "write", path: input.path, preview } };
    },
    async run({ path: p, content }, { sandbox }) {
      await sandbox.writeFile(p, content);
      return ok(`Wrote ${p}.`, `Wrote ${p}`);
    },
  }),

  run_command: define({
    description:
      "Run a shell command in the workspace root and return its combined stdout/stderr and exit code. " +
      "Use for builds, tests, git and package managers. Commands are non-interactive.",
    schema: z.object({
      command: z.string().min(1),
      timeout_ms: z.number().int().min(1000).max(600_000).optional(),
    }),
    async approval({ command }, { policy }) {
      return { decision: decideExec(policy, command), action: { kind: "exec", command } };
    },
    async run({ command, timeout_ms }, { sandbox, signal, onOutput }) {
      const r = await sandbox.exec(command, { timeoutMs: timeout_ms, signal, onChunk: onOutput });
      const status = r.timedOut ? "timed out" : `exit code ${r.exitCode}`;
      const output = `${r.output || "(no output)"}\n\n[${status}]`;
      return { ok: !r.timedOut && r.exitCode === 0, output, summary: `\`${command}\` → ${status}` };
    },
  }),
};

export type ToolName = keyof typeof tools;

/** Tool schemas for the model. There's no `execute`: the session runs tools itself so it can gate them on approval. */
export function modelToolSet(): ToolSet {
  return Object.fromEntries(
    Object.entries(tools).map(([name, def]) => [
      name,
      tool({ description: def.description, inputSchema: def.schema as z.ZodType<unknown> }),
    ]),
  );
}

function editPreview(oldStr: string, newStr: string): string {
  const fmt = (s: string, sign: string) => clip(s, 1200).split("\n").map((l) => `${sign} ${l}`).join("\n");
  return `${fmt(oldStr, "-")}\n${fmt(newStr, "+")}`;
}

function clip(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max)}\n…` : s;
}

async function walk(root: string, glob?: string): Promise<string[]> {
  const re = glob ? globToRegExp(glob) : null;
  const out: string[] = [];
  const visit = async (dir: string) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (out.length > MAX_LIST_ENTRIES * 4) return;
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) await visit(abs);
      } else {
        const rel = path.relative(root, abs).split(path.sep).join("/");
        if (!re || re.test(rel)) out.push(rel);
      }
    }
  };
  await visit(root);
  return out.sort();
}

function globToRegExp(glob: string): RegExp {
  const src = glob
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*\//g, "\u0000")
    .replace(/\*\*/g, ".*")
    .replace(/\*/g, "[^/]*")
    .replace(/\?/g, "[^/]")
    .replace(/\u0000/g, "(?:.*/)?");
  return new RegExp(glob.includes("/") ? `^${src}$` : `(?:^|/)${src}$`);
}
