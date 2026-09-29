import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import type { CoreEvent } from "@roku/protocol";
import { LocalSandbox } from "@roku/sandbox";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { decideExec, Session } from "../src/index.ts";

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

function toolCallStep(toolName: string, input: object, id = "call-1") {
  const chunks: LanguageModelV4StreamPart[] = [
    { type: "tool-call", toolCallId: id, toolName, input: JSON.stringify(input) },
    { type: "finish", usage, finishReason: { unified: "tool-calls", raw: "tool_use" } },
  ];
  return { stream: simulateReadableStream({ chunks }) };
}

function textStep(text: string) {
  const chunks: LanguageModelV4StreamPart[] = [
    { type: "text-start", id: "t" },
    { type: "text-delta", id: "t", delta: text },
    { type: "text-end", id: "t" },
    { type: "finish", usage, finishReason: { unified: "stop", raw: "end_turn" } },
  ];
  return { stream: simulateReadableStream({ chunks }) };
}

function setup(steps: ReturnType<typeof textStep>[], answer: "approve" | "reject", policy: "ask" | "read-only" = "ask") {
  const dir = mkdtempSync(path.join(tmpdir(), "roku-test-"));
  const model = new MockLanguageModelV4({ doStream: steps });
  const events: CoreEvent[] = [];
  const session: Session = new Session({
    model,
    policy,
    sandbox: new LocalSandbox({ root: dir, isolation: "none" }),
    onEvent: (e) => {
      events.push(e);
      if (e.type === "approval.request") {
        void session.handle({ type: "approval.respond", requestId: e.requestId, decision: answer, note: "use tabs" });
      }
    },
  });
  return { dir, model, events, session };
}

test("runs an approved write and continues the loop until the model stops", async () => {
  const { dir, model, events, session } = setup(
    [toolCallStep("write_file", { path: "hello.txt", content: "hi\n" }), textStep("Done.")],
    "approve",
  );

  await session.handle({ type: "session.message", text: "create hello.txt" });

  assert.equal(readFileSync(path.join(dir, "hello.txt"), "utf8"), "hi\n");
  assert.equal(model.doStreamCalls.length, 2);
  assert.deepEqual(
    events.map((e) => e.type),
    [
      "turn.started",
      "context.updated",
      "tool.started",
      "approval.request",
      "tool.finished",
      "assistant.delta",
      "context.updated",
      "turn.finished",
    ],
  );
  const contextSizes = events.flatMap((e) => (e.type === "context.updated" ? [e.contextTokens] : []));
  assert.deepEqual(contextSizes, [15, 15]);
  const finished = events.at(-1);
  assert.equal(finished?.type === "turn.finished" && finished.status, "completed");
  assert.deepEqual(finished?.type === "turn.finished" && finished.usage, { inputTokens: 20, outputTokens: 10 });
  assert.deepEqual(events.map((e) => e.seq), events.map((_, i) => i));
});

test("a rejected action is reported to the model with the user's note", async () => {
  const { dir, model, session } = setup(
    [toolCallStep("write_file", { path: "hello.txt", content: "hi\n" }), textStep("OK.")],
    "reject",
  );

  await session.handle({ type: "session.message", text: "create hello.txt" });

  assert.throws(() => readFileSync(path.join(dir, "hello.txt")));
  const secondPrompt = JSON.stringify(model.doStreamCalls[1]?.prompt);
  assert.match(secondPrompt, /execution-denied|rejected this action/);
  assert.match(secondPrompt, /use tabs/);
});

test("edit_file asks the model to retry when old_string is ambiguous", async () => {
  const { dir, model, session } = setup(
    [toolCallStep("edit_file", { path: "a.txt", old_string: "x", new_string: "y" }), textStep("OK.")],
    "approve",
  );
  writeFileSync(path.join(dir, "a.txt"), "x x\n");

  await session.handle({ type: "session.message", text: "edit" });

  assert.equal(readFileSync(path.join(dir, "a.txt"), "utf8"), "x x\n");
  assert.match(JSON.stringify(model.doStreamCalls[1]?.prompt), /matches 2 times/);
});

test("read-only policy blocks writes without asking", async () => {
  const { dir, events, session } = setup(
    [toolCallStep("write_file", { path: "hello.txt", content: "hi" }), textStep("OK.")],
    "approve",
    "read-only",
  );

  await session.handle({ type: "session.message", text: "create hello.txt" });

  assert.throws(() => readFileSync(path.join(dir, "hello.txt")));
  assert.ok(!events.some((e) => e.type === "approval.request"));
});

test("command policy", () => {
  assert.equal(decideExec("ask", "git status"), "allow");
  assert.equal(decideExec("ask", "ls -la"), "allow");
  assert.equal(decideExec("ask", "ls; rm -rf ~"), "ask");
  assert.equal(decideExec("ask", "npm test"), "ask");
  assert.equal(decideExec("auto", "npm test"), "allow");
  assert.equal(decideExec("auto", "git push origin main"), "ask");
  assert.equal(decideExec("auto", "sudo rm file"), "ask");
  assert.equal(decideExec("read-only", "npm install"), "deny");
  assert.equal(decideExec("read-only", "git diff"), "allow");
});
