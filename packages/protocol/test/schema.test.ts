import assert from "node:assert/strict";
import { test } from "node:test";
import { AdapterId, ClientMsg, CoreEvent, PendingAction, toolCallSubject } from "../src/index.ts";

test("client messages round-trip and reject empty text", () => {
  const message = ClientMsg.parse({ type: "session.message", text: "hello" });
  assert.deepEqual(ClientMsg.parse(JSON.parse(JSON.stringify(message))), message);

  const approval = ClientMsg.parse({
    type: "approval.respond",
    requestId: "req-1",
    decision: "approve",
    note: "looks fine",
  });
  assert.equal(approval.type, "approval.respond");
  assert.deepEqual(ClientMsg.parse({ type: "session.cancel" }), { type: "session.cancel" });
  assert.equal(ClientMsg.safeParse({ type: "session.message", text: "" }).success, false);
  assert.equal(ClientMsg.safeParse({ type: "unknown" }).success, false);
});

test("core events round-trip with their session stamp", () => {
  const event = CoreEvent.parse({
    sessionId: "s1",
    seq: 2,
    type: "tool.finished",
    callId: "call-1",
    ok: true,
    summary: "Wrote hello.txt",
    output: "Wrote hello.txt.",
  });
  assert.deepEqual(CoreEvent.parse(JSON.parse(JSON.stringify(event))), event);
  assert.equal(CoreEvent.safeParse({ sessionId: "s1", seq: -1, type: "session.cancel" }).success, false);
});

test("pending actions keep exec and write apart", () => {
  assert.equal(PendingAction.parse({ kind: "exec", command: "pnpm test" }).kind, "exec");
  const write = PendingAction.parse({ kind: "write", path: "src/main.ts", preview: "+ const x = 1;" });
  assert.equal(write.kind, "write");
  assert.equal(PendingAction.safeParse({ kind: "write", path: "src/main.ts" }).success, false);
});

test("adapter ids are the three supported families", () => {
  assert.deepEqual(AdapterId.options, ["anthropic", "openai", "openai-compatible"]);
  assert.equal(AdapterId.safeParse("google").success, false);
});

test("tool call subjects prefer the argument that identifies the call", () => {
  assert.equal(toolCallSubject({ command: "pnpm test", cwd: "apps" }), "pnpm test");
  assert.equal(toolCallSubject({ path: "src/main.ts" }), "src/main.ts");
  assert.equal(toolCallSubject({ pattern: "Session" }), "Session");
  assert.equal(toolCallSubject({ glob: "**/*.ts" }), "**/*.ts");
  assert.equal(toolCallSubject({ path: 12 }), undefined);
  assert.equal(toolCallSubject(null), undefined);
  assert.equal(toolCallSubject("pnpm test"), undefined);
});
