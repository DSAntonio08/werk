import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { frontmatter, listSkills, parseSkill, skillRoots } from "../../src/skills/skills.ts";

function writeSkill(root: string, folder: string, text: string) {
  mkdirSync(path.join(root, folder), { recursive: true });
  writeFileSync(path.join(root, folder, "SKILL.md"), text);
}

test("frontmatter reads plain, quoted, multi-line and block strings", () => {
  const text = [
    "---",
    "name: 'pdf-tools'",
    'title: "Say \\"hi\\""',
    "description: Fills PDF forms",
    "  and merges files.",
    "notes: >",
    "  Folded",
    "  text.",
    "steps: |",
    "  one",
    "  two",
    "metadata:",
    "  version: 1",
    "---",
    "# Body",
    "description: not frontmatter",
  ].join("\n");
  assert.deepEqual(frontmatter(text), {
    fields: {
      name: "pdf-tools",
      title: 'Say "hi"',
      description: "Fills PDF forms and merges files.",
      notes: "Folded text.",
      steps: "one\ntwo",
      metadata: "version: 1",
    },
    body: "# Body\ndescription: not frontmatter",
  });
  assert.deepEqual(frontmatter("---\n---\nbody"), { fields: {}, body: "body" });
  assert.equal(frontmatter("# No frontmatter"), null);
  assert.equal(frontmatter("---\nname: x\n---oops"), null);
});

test("a skill needs a description; its name defaults to its folder", () => {
  assert.deepEqual(parseSkill("---\ndescription: Does a thing.\n---\n\n# Steps\n1. Go\n", "my-skill"), {
    name: "my-skill",
    description: "Does a thing.",
    preview: "# Steps\n1. Go",
  });
  const long = Array.from({ length: 40 }, (_, i) => `line ${i}`).join("\n");
  const { preview } = parseSkill(`---\ndescription: d\n---\n${long}`, "x") as { preview: string };
  assert.equal(preview.split("\n").length, 17);
  assert.ok(preview.endsWith("\n…"));
  assert.match((parseSkill("---\nname: x\n---\n", "x") as { error: string }).error, /no description/);
  assert.match((parseSkill("# Just markdown", "x") as { error: string }).error, /frontmatter/);
});

test("skills are listed per root, by name, once each, with broken ones as problems", async () => {
  const base = mkdtempSync(path.join(tmpdir(), "rokura-skills-"));
  const home = path.join(base, "home");
  const project = path.join(base, "project");
  process.env.ROKURA_HOME = path.join(home, ".rokura");

  writeSkill(path.join(home, ".agents", "skills"), "zeta", "---\nname: zeta\ndescription: Last by name.\n---\n");
  writeSkill(path.join(home, ".agents", "skills"), "alpha", "---\nname: alpha\ndescription: First by name.\n---\n");
  writeSkill(path.join(home, ".agents", "skills"), "broken", "no frontmatter");
  mkdirSync(path.join(home, ".agents", "skills", "not-a-skill"));
  mkdirSync(path.join(home, ".claude", "skills"), { recursive: true });
  symlinkSync(path.join(home, ".agents", "skills", "alpha"), path.join(home, ".claude", "skills", "alpha"));
  writeSkill(path.join(project, ".rokura", "skills"), "deploy", "---\ndescription: Ships it.\n---\n");

  const roots = skillRoots([project], home);
  assert.deepEqual(
    roots.map((r) => r.label),
    [
      "~/.rokura/skills",
      "~/.agents/skills",
      "~/.claude/skills",
      "~/.cursor/skills",
      ".rokura/skills",
      ".agents/skills",
      ".claude/skills",
      ".cursor/skills",
    ],
  );

  const view = await listSkills("p1", roots);
  assert.deepEqual(
    view.skills.map((s) => [s.name, s.scope, s.location]),
    [
      ["alpha", "global", "~/.agents/skills"],
      ["zeta", "global", "~/.agents/skills"],
      ["deploy", "project", ".rokura/skills"],
    ],
  );
  assert.deepEqual(
    view.problems.map((p) => path.basename(path.dirname(p.file))),
    ["broken"],
  );
  assert.equal(view.projectFolders.length, 4);

  // The home folder added as a project folder doesn't list its skills twice.
  assert.ok(skillRoots([home], home).every((r) => r.scope === "global"));
  const globalOnly = await listSkills(null, skillRoots([], home));
  assert.deepEqual(globalOnly.projectFolders, []);
  assert.equal(globalOnly.skills.length, 2);
});
