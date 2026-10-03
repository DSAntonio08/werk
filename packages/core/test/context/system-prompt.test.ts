import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { LocalSandbox } from "@rokura/sandbox";
import { promptSizes } from "../../src/context/context-breakdown.ts";
import { buildSystemPrompt } from "../../src/context/system-prompt.ts";

test("sections go in a fixed order, with project instructions last", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "rokura-prompt-"));
  writeFileSync(path.join(dir, "AGENTS.md"), "Use tabs.");
  const sandbox = new LocalSandbox({ root: dir, isolation: "none" });

  const built = await buildSystemPrompt(sandbox, "ask", [
    { slot: "app", title: "Rokura's own setup", body: "app" },
    { slot: "mcp", title: "MCP servers", body: "mcp" },
    { slot: "skills", title: "Skills", body: "skills" },
  ]);
  const headings = built.prompt.split("\n").filter((l) => l.startsWith("# "));
  assert.deepEqual(headings, [
    "# How to work",
    "# Environment",
    "# Top-level entries",
    "# Skills",
    "# MCP servers",
    "# Rokura's own setup",
    "# Project instructions",
  ]);
  assert.ok(built.prompt.endsWith("## AGENTS.md\nUse tabs."));

  // The extra sections count as system prompt; only the instruction files count as rules.
  const sizes = promptSizes(built);
  assert.equal(sizes.rules, "## AGENTS.md\nUse tabs.".length);
  assert.equal(sizes.system + sizes.rules, built.prompt.length);
});

test("without instruction files there is no project instructions section", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "rokura-prompt-"));
  const built = await buildSystemPrompt(new LocalSandbox({ root: dir, isolation: "none" }), "ask");
  assert.doesNotMatch(built.prompt, /# Project instructions/);
  assert.equal(built.instructionChars, 0);
});
