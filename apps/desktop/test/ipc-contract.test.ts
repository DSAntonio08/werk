import assert from "node:assert/strict";
import { test } from "node:test";
import { invokes } from "../src/shared/ipc.ts";
import { invokeChannels, pushChannels } from "../src/shared/ipc-channels.ts";

const parse = (name: keyof typeof invokes, ...args: unknown[]) => invokes[name].args.parse(args);

test("every channel is unique", () => {
  const channels = [...Object.values(invokeChannels), ...Object.values(pushChannels)];
  assert.equal(new Set(channels).size, channels.length);
  for (const c of channels) assert.match(c, /^[a-z]+:[a-z-]+$/);
});

test("renderer input is checked for shape before it reaches the store", () => {
  assert.throws(() => parse("updateModel", "m", { credentialId: "x", apiKey: "sneaky" }));
  assert.throws(() => parse("addCredential", { name: "x", providerId: "anthropic", apiKey: 5 }));
  assert.throws(() => parse("addModels", { kind: "catalog" }));
  assert.throws(() =>
    parse("addModels", [{ kind: "custom", name: "x", modelId: "y", contextWindow: 1e12, reasoning: [] }]),
  );
  assert.deepEqual(parse("updateModel", "m", { credentialId: null }), ["m", { credentialId: null }]);
});

test("ids must be non-empty strings and extra arguments are rejected", () => {
  assert.throws(() => parse("removeModel", ""));
  assert.throws(() => parse("removeModel", 5));
  assert.throws(() => parse("removeModel", "a", "b"));
  assert.throws(() => parse("getSettings", "unexpected"));
});

test("artifact inputs from the renderer are validated", () => {
  const project = (artifacts: unknown) => parse("createProject", { name: "p", artifacts });
  assert.deepEqual(project([{ kind: "folder", path: "/a" }]), [
    { name: "p", artifacts: [{ kind: "folder", path: "/a" }] },
  ]);
  assert.doesNotThrow(() => project([{ kind: "folder", path: "C:\\work" }]));
  assert.throws(() => project([{ kind: "folder", path: "relative" }]), /absolute path/);
  assert.throws(() => project([{ kind: "note", text: "hi" }]));
  assert.throws(() => project("nope"));
});

test("session messages use the protocol schema", () => {
  assert.throws(() => parse("send", { type: "session.message", text: "" }));
  assert.deepEqual(parse("send", { type: "session.cancel" }), [{ type: "session.cancel" }]);
});
