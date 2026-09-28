import { readdir, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { ApprovalPolicy } from "@roku/protocol";
import type { Sandbox } from "@roku/sandbox";

const INSTRUCTION_FILES = ["AGENTS.md", "CLAUDE.md", ".cursorrules"];
const MAX_INSTRUCTIONS_CHARS = 20_000;

export async function buildSystemPrompt(sandbox: Sandbox, policy: ApprovalPolicy): Promise<string> {
  const [topLevel, instructions] = await Promise.all([listTopLevel(sandbox.root), readInstructions(sandbox.root)]);

  return `You are Roku, a coding agent working inside the user's repository. You read code, make changes and run commands using the tools provided.

# How to work
- Explore before editing: use list_files, search and read_file to understand the relevant code. Never guess at file contents.
- Make focused changes that match the existing style. Prefer edit_file over write_file for existing files.
- After changing code, verify it: run the project's build, typecheck, linter or tests when they exist.
- If a tool call fails, read the error and adjust instead of repeating the same call.
- If the request is ambiguous or risky, ask the user instead of guessing.
- When done, reply with a short summary of what you changed and how you verified it.

# Environment
- Workspace root: ${sandbox.root}
- Platform: ${process.platform} (${os.release()}), shell commands run via ${process.platform === "win32" ? "cmd.exe" : process.env.SHELL ?? "/bin/sh"}
- Sandbox: ${sandbox.description}
- Approval policy: ${policy}${policy === "read-only" ? " (file writes and non-read-only commands will be rejected)" : ""}
- All paths are relative to the workspace root.

# Top-level entries
${topLevel}${instructions ? `\n\n# Project instructions\n${instructions}` : ""}`;
}

async function listTopLevel(root: string): Promise<string> {
  const entries = await readdir(root, { withFileTypes: true });
  return (
    entries
      .filter((e) => e.name !== ".git" && e.name !== "node_modules")
      .map((e) => (e.isDirectory() ? `${e.name}/` : e.name))
      .sort()
      .slice(0, 100)
      .join("\n") || "(empty)"
  );
}

async function readInstructions(root: string): Promise<string> {
  const parts: string[] = [];
  for (const name of INSTRUCTION_FILES) {
    try {
      const text = await readFile(path.join(root, name), "utf8");
      parts.push(`## ${name}\n${text.trim()}`);
    } catch {}
  }
  return parts.join("\n\n").slice(0, MAX_INSTRUCTIONS_CHARS);
}
