import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { defineTool, ok } from "./define-tool.ts";

const execFileAsync = promisify(execFile);

const MAX_LIST_ENTRIES = 500;
const IGNORED_DIRS = new Set([".git", "node_modules", "dist", "build", ".turbo", ".next"]);

export const listFiles = defineTool({
  description: "List files in the workspace, respecting .gitignore. Optionally filter with a glob like '**/*.ts'.",
  concurrent: true,
  schema: z.object({
    path: z.string().optional().describe("Directory in the workspace (default: the workspace root)"),
    glob: z.string().optional(),
  }),
  async run({ path: dir = ".", glob }, { sandbox, signal }) {
    const locations = sandbox.locate(dir);
    const files: string[] = [];
    for (const { mount, abs } of locations) {
      const found = await filesIn(abs, glob, signal);
      files.push(...(locations.length > 1 ? found.map((f) => `${mount.name}/${f}`) : found));
    }
    const shown = files.slice(0, MAX_LIST_ENTRIES);
    const more = files.length > shown.length ? `\n\n[${files.length - shown.length} more files not shown]` : "";
    return ok(shown.join("\n") + more || "(no files)", `Listed ${files.length} files in ${dir}`);
  },
});

async function filesIn(dir: string, glob: string | undefined, signal: AbortSignal): Promise<string[]> {
  try {
    const args = ["--files", "--hidden", "-g", "!.git", ...(glob ? ["-g", glob] : [])];
    const { stdout } = await execFileAsync("rg", args, { cwd: dir, signal, maxBuffer: 16 * 1024 * 1024 });
    return stdout.split("\n").filter(Boolean).sort();
  } catch (err) {
    // rg exits 1 when nothing matches.
    if ((err as { code?: unknown }).code === 1) return [];
    if ((err as { code?: unknown }).code === "ENOENT") return walk(dir, glob);
    throw err;
  }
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
    .replace(/\*\*\//g, "\uE000")
    .replace(/\*\*/g, ".*")
    .replace(/\*/g, "[^/]*")
    .replace(/\?/g, "[^/]")
    .replace(/\uE000/g, "(?:.*/)?");
  return new RegExp(glob.includes("/") ? `^${src}$` : `(?:^|/)${src}$`);
}
