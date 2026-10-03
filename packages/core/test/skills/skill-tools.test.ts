import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { LOAD_SKILL } from "@rokura/protocol";
import { skillsForSession } from "../../src/skills/skill-tools.ts";
import type { ToolContext } from "../../src/tools/define-tool.ts";

function write(file: string, text: string) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function setup() {
  const base = realpathSync(mkdtempSync(path.join(tmpdir(), "rokura-skill-tools-")));
  const home = path.join(base, "home");
  const project = path.join(base, "project");
  mkdirSync(project, { recursive: true });
  return { base, home, project };
}

const ctx = {} as ToolContext;

test("skills are listed in the prompt, a project skill replacing a global one of the same name", async () => {
  const { home, project } = setup();
  write(path.join(home, ".agents/skills/deploy/SKILL.md"), "---\ndescription: Global deploy.\n---\nGlobal.");
  write(path.join(home, ".agents/skills/review/SKILL.md"), "---\ndescription: Reviews code.\n---\nReview.");
  write(path.join(project, ".agents/skills/deploy/SKILL.md"), "---\ndescription: Ships it.\n---\nProject.");

  const { tools, sections } = await skillsForSession([project], home);
  assert.deepEqual(Object.keys(tools), [LOAD_SKILL]);
  assert.equal(sections?.[0]?.slot, "skills");
  const lines = sections?.[0]?.body.split("\n").slice(1);
  assert.deepEqual(lines, ["- deploy: Ships it. (this project)", "- review: Reviews code."]);
});

test("without skills there is no tool and no section", async () => {
  const { home, project } = setup();
  assert.deepEqual(await skillsForSession([project], home), { tools: {} });
});

test("load_skill returns the instructions and files, and only reads inside the skill's folder", async () => {
  const { base, home, project } = setup();
  const dir = path.join(home, ".agents/skills/deploy");
  write(path.join(dir, "SKILL.md"), "---\nname: deploy\ndescription: Ships it.\n---\n\nRun scripts/ship.sh.\n");
  write(path.join(dir, "scripts/ship.sh"), "echo shipped\n");
  write(path.join(dir, ".hidden"), "x");
  write(path.join(base, "secret.txt"), "secret");

  const { tools } = await skillsForSession([project], home);
  const load = tools[LOAD_SKILL]!;

  const loaded = await load.run({ name: "deploy" }, ctx);
  assert.ok(loaded.ok);
  assert.equal(
    loaded.output,
    `Skill folder: ${dir}\n\nRun scripts/ship.sh.\n\nOther files, read with ${LOAD_SKILL}'s file:\n- scripts/ship.sh`,
  );

  const script = await load.run({ name: "deploy", file: "scripts/ship.sh" }, ctx);
  assert.equal(script.output, "echo shipped\n");

  const outside = await load.run({ name: "deploy", file: "../../../../secret.txt" }, ctx);
  assert.equal(outside.ok, false);
  assert.match(outside.output, /outside skill deploy's folder/);

  const missing = await load.run({ name: "nope" }, ctx);
  assert.equal(missing.ok, false);
  assert.match(missing.output, /Skills: deploy/);
});
