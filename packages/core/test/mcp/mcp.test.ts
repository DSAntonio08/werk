import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import type { CoreEvent } from "@rokura/protocol";
import { LocalSandbox } from "@rokura/sandbox";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { FileTrustStore, McpService, type SecretStore, Session } from "../../src/index.ts";
import { expandConfig, mergeServers, readMcpFile } from "../../src/mcp/config.ts";
import { iconLinks, siteOf } from "../../src/mcp/icons.ts";
import { FileAuthStore, OAuthCallbackServer } from "../../src/mcp/oauth.ts";

const fixture = path.join(import.meta.dirname, "fixture-server.mjs");
const server = (extra: object = {}) => ({ command: process.execPath, args: [fixture], ...extra });

const services: McpService[] = [];
after(() => Promise.all(services.map((s) => s.close())));

function writeJson(file: string, data: unknown) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data));
}

function setup(opts: { secrets?: SecretStore } = {}) {
  const base = mkdtempSync(path.join(tmpdir(), "rokura-mcp-"));
  const project = { id: "p1", dirs: [path.join(base, "api"), path.join(base, "web")] };
  for (const dir of project.dirs) mkdirSync(dir);
  const globalFile = path.join(base, "home", "mcp.json");
  const service = new McpService({
    globalFile,
    trust: new FileTrustStore(path.join(base, "home", "trusted.json")),
    auth: new FileAuthStore(path.join(base, "home", "auth.json")),
    secrets: opts.secrets,
  });
  services.push(service);
  const projectFile = (i = 0) => path.join(project.dirs[i]!, ".rokura", "mcp.json");
  return { base, project, globalFile, projectFile, service };
}

test("project entries replace global ones, a bare disabled flag turns a global one off, and the first folder wins", () => {
  const { globalFile, projectFile } = setup();
  writeJson(globalFile, { mcpServers: { a: { command: "a" }, b: { command: "b" }, c: { url: "https://c" } } });
  writeJson(projectFile(0), {
    mcpServers: { a: { command: "project-a" }, b: { disabled: true }, d: { command: "d0" } },
  });
  writeJson(projectFile(1), { mcpServers: { d: { command: "d1" }, e: { disabled: true } } });

  const merged = mergeServers(readMcpFile(globalFile, "global"), [
    readMcpFile(projectFile(0), "project"),
    readMcpFile(projectFile(1), "project"),
  ]);
  const byName = Object.fromEntries(merged.map((s) => [s.name, s]));

  assert.deepEqual(Object.keys(byName).sort(), ["a", "b", "c", "d"]);
  assert.equal(byName.a?.scope, "project");
  assert.equal(byName.a?.config.command, "project-a");
  assert.equal(byName.a?.overridesGlobal, true);
  assert.equal(byName.b?.scope, "global");
  assert.equal(byName.b?.disabledInProject, true);
  assert.equal(byName.c?.disabled, false);
  assert.equal(byName.d?.config.command, "d0");
});

test("invalid entries are reported without hiding the valid ones", () => {
  const { globalFile } = setup();
  writeJson(globalFile, { mcpServers: { ok: { command: "x" }, both: { command: "x", url: "y" }, "bad name": {} } });
  const file = readMcpFile(globalFile, "global");
  assert.deepEqual(Object.keys(file.servers), ["ok"]);
  assert.match(file.error ?? "", /both.*not both/);
  assert.match(file.error ?? "", /bad name/);
});

test("${NAME} values come from the lookup, and missing ones are listed", () => {
  const { config, missing } = expandConfig(
    { command: "run", args: ["--token=${TOKEN}"], env: { A: "${A}" }, headers: { X: "${NOPE}" } },
    (name) => ({ TOKEN: "t", A: "a" })[name],
  );
  assert.deepEqual(config.args, ["--token=t"]);
  assert.deepEqual(config.env, { A: "a" });
  assert.deepEqual(missing, ["NOPE"]);
});

test("global servers are available everywhere; a project's only once trusted", async () => {
  const { project, globalFile, projectFile, service } = setup();
  writeJson(globalFile, { mcpServers: { shared: server() } });
  writeJson(projectFile(), { mcpServers: { local: server() } });

  const before = await service.tools(project);
  assert.ok(before.mcp__shared__echo);
  assert.equal(before.mcp__local__echo, undefined);
  assert.deepEqual(service.view(project).untrustedFiles, [projectFile()]);
  assert.equal(service.view(project).servers.find((s) => s.name === "local")?.state, "untrusted");

  const elsewhere = await service.tools({ id: "p2", dirs: [] });
  assert.ok(elsewhere.mcp__shared__echo);
  assert.equal(elsewhere.mcp__local__echo, undefined);

  await service.handle({ type: "mcp.trust", projectId: project.id }, project);
  const after = await service.tools(project);
  assert.ok(after.mcp__local__shout);
  const local = service.view(project).servers.find((s) => s.name === "local");
  assert.equal(local?.state, "connected");
  assert.deepEqual(local?.tools.map((t) => t.name).sort(), ["echo", "shout"]);

  // Changing the file behind Rokura's back needs trusting again.
  writeJson(projectFile(), { mcpServers: { local: server({ env: { FIXTURE_PREFIX: "!" } }) } });
  assert.equal((await service.tools(project)).mcp__local__echo, undefined);
});

test("editing through the service keeps trusted files trusted but never trusts an untrusted one", async () => {
  const { project, projectFile, service } = setup();

  await service.handle(
    { type: "mcp.save", scope: "project", projectId: "p1", name: "mine", config: server() },
    project,
  );
  assert.deepEqual(service.view(project).untrustedFiles, []);
  assert.ok((await service.tools(project)).mcp__mine__echo);

  writeJson(projectFile(), { mcpServers: { sneaky: server() } });
  await service.handle(
    { type: "mcp.save", scope: "project", projectId: "p1", name: "mine", config: server() },
    project,
  );
  assert.deepEqual(service.view(project).untrustedFiles, [projectFile()]);
});

test("a project can turn a global server off and back on without touching the global file", async () => {
  const { project, globalFile, projectFile, service } = setup();
  writeJson(globalFile, { mcpServers: { shared: server() } });

  await service.handle({ type: "mcp.setDisabled", scope: "global", name: "shared", disabled: true }, project);
  assert.equal(service.view(project).servers[0]?.state, "disabled");
  assert.equal(service.view(project).servers[0]?.disabledInProject, true);
  assert.equal((await service.tools(project)).mcp__shared__echo, undefined);
  assert.ok((await service.tools({ id: "p2", dirs: [] })).mcp__shared__echo);
  assert.deepEqual(JSON.parse(readFileSync(globalFile, "utf8")).mcpServers.shared.disabled, undefined);

  await service.handle({ type: "mcp.setDisabled", scope: "global", name: "shared", disabled: false }, project);
  assert.deepEqual(JSON.parse(readFileSync(projectFile(), "utf8")).mcpServers, {});
  assert.ok((await service.tools(project)).mcp__shared__echo);
});

test("saved secrets fill ${NAME} values, and a missing one is an error rather than a launch", async () => {
  const saved = new Map<string, string>();
  const secrets: SecretStore = {
    names: () => [...saved.keys()],
    get: (n) => saved.get(n),
    set: (n, v) => (v === null ? saved.delete(n) : saved.set(n, v)),
  };
  const { project, globalFile, service } = setup({ secrets });
  writeJson(globalFile, { mcpServers: { s: server({ env: { FIXTURE_PREFIX: "${ROKURA_TEST_PREFIX}" } }) } });

  assert.match(service.view(project).servers[0]?.error ?? "", /ROKURA_TEST_PREFIX/);
  assert.deepEqual(await service.tools(project), {});

  await service.handle({ type: "mcp.setSecret", name: "ROKURA_TEST_PREFIX", value: "> " }, project);
  const tools = await service.tools(project);
  const ctx = {
    sandbox: null as never,
    policy: "ask" as const,
    signal: AbortSignal.timeout(10_000),
    onOutput: () => {},
  };
  const result = await tools.mcp__s__echo!.run({ text: "hi" }, ctx);
  assert.equal(result.output, "> hi");
  assert.deepEqual(service.view(project).secrets, ["ROKURA_TEST_PREFIX"]);
});

test("a server that can't start reports why", async () => {
  const { project, globalFile, service } = setup();
  writeJson(globalFile, { mcpServers: { broken: { command: "rokura-no-such-command" } } });
  assert.deepEqual(await service.tools(project), {});
  const status = service.view(project).servers[0];
  assert.equal(status?.state, "error");
  assert.ok(status?.error);
});

test("a command that exits instead of serving MCP says so", async () => {
  const { project, globalFile, service } = setup();
  writeJson(globalFile, { mcpServers: { wizard: { command: process.execPath, args: ["-e", ""] } } });
  await service.tools(project);
  assert.match(service.view(project).servers[0]?.error ?? "", /exited without starting an MCP server/);
});

test("a server that answers 401 asks for a sign-in, unless a token header was set", async () => {
  const http = createServer((_, res) => res.writeHead(401, { "content-type": "text/plain" }).end("No token provided"));
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}/mcp`;
  try {
    const { project, globalFile, service } = setup();
    writeJson(globalFile, {
      mcpServers: { oauth: { url }, token: { url, headers: { Authorization: "Bearer wrong" } } },
    });
    await service.tools(project);
    const [oauth, token] = service.view(project).servers;
    assert.equal(oauth?.state, "needs-auth");
    assert.equal(oauth?.signedIn, false);
    assert.equal(token?.state, "error");
    assert.match(token?.error ?? "", /check the Authorization header/);
    assert.match(
      (await service.forSession(project)).sections?.[0]?.body ?? "",
      /oauth: not connected until the user signs in/,
    );
  } finally {
    http.close();
  }
});

test("the sign-in callback only accepts the sign-in it's waiting for", async () => {
  const callback = new OAuthCallbackServer();
  const redirect = await callback.url();
  const code = callback.wait("expected", 5_000);
  assert.equal((await fetch(`${redirect}?state=other&code=x`)).status, 404);
  assert.match(await (await fetch(`${redirect}?state=expected&code=abc`)).text(), /Signed in/);
  assert.equal(await code, "abc");

  const denied = assert.rejects(callback.wait("again", 5_000), /access_denied/);
  await fetch(`${await callback.url()}?state=again&error=access_denied`);
  await denied;
  callback.close();
});

test("a server's logo comes from its site's best declared icon", () => {
  assert.equal(siteOf("https://mcp.posthog.com/mcp"), "posthog.com");
  assert.equal(siteOf("https://mcp.example.co.uk/sse"), "example.co.uk");
  assert.equal(siteOf("http://localhost:3000/mcp"), undefined);
  assert.equal(siteOf("http://127.0.0.1:8080/mcp"), undefined);
  const html = `
    <link rel="icon" href="/favicon-16.png" sizes="16x16">
    <link rel="mask-icon" href="/mask.svg">
    <link rel="icon" type="image/svg+xml" href="/favicon.svg">
    <link rel="apple-touch-icon" sizes="512x512" href="/icon-512.png">
    <link rel="apple-touch-icon" sizes="144x144" href='/icon-144.png'>`;
  assert.deepEqual(iconLinks(html, "https://posthog.com/"), [
    "https://posthog.com/icon-144.png",
    "https://posthog.com/favicon.svg",
    "https://posthog.com/icon-512.png",
    "https://posthog.com/favicon-16.png",
  ]);
});

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

function step(chunks: LanguageModelV4StreamPart[]) {
  return { stream: simulateReadableStream({ chunks }) };
}
const call = (toolName: string, input: object, id: string) =>
  step([
    { type: "tool-call", toolCallId: id, toolName, input: JSON.stringify(input) },
    { type: "finish", usage, finishReason: { unified: "tool-calls", raw: "tool_use" } },
  ]);
const done = step([
  { type: "text-start", id: "t" },
  { type: "text-delta", id: "t", delta: "Done." },
  { type: "text-end", id: "t" },
  { type: "finish", usage, finishReason: { unified: "stop", raw: "end_turn" } },
]);

test("a session offers MCP tools to the model and asks before running ones that aren't read-only", async () => {
  const { project, globalFile, service } = setup();
  writeJson(globalFile, { mcpServers: { fx: server() } });
  const model = new MockLanguageModelV4({
    doStream: [call("mcp__fx__echo", { text: "a" }, "c1"), call("mcp__fx__shout", { text: "b" }, "c2"), done],
  });
  const events: CoreEvent[] = [];
  const session: Session = new Session({
    model,
    sandbox: new LocalSandbox({ root: project.dirs[0]!, isolation: "none" }),
    loadTools: () => service.forSession(project),
    onEvent: (e) => {
      events.push(e);
      if (e.type === "approval.request") {
        void session.handle({ type: "approval.respond", requestId: e.requestId, decision: "approve" });
      }
    },
  });

  await session.handle({ type: "session.message", text: "go" });

  const offered = model.doStreamCalls[0]?.tools?.map((t) => t.name) ?? [];
  assert.ok(offered.includes("mcp__fx__echo") && offered.includes("read_file"));
  const approvals = events.flatMap((e) => (e.type === "approval.request" ? [e.action] : []));
  assert.deepEqual(approvals, [{ kind: "mcp", server: "fx", tool: "shout", input: { text: "b" } }]);
  const outputs = events.flatMap((e) => (e.type === "tool.finished" ? [e.output] : []));
  assert.deepEqual(outputs, ["a", "B"]);
  assert.match(JSON.stringify(model.doStreamCalls[0]?.prompt), /# MCP servers.*fx: connected/);
});

test("the agent is told about servers that couldn't start, so it can explain instead of searching", async () => {
  const { project, globalFile, projectFile, service } = setup();
  writeJson(globalFile, { mcpServers: { broken: { command: "rokura-no-such-command" } } });
  writeJson(projectFile(), { mcpServers: { waiting: server() } });

  const { tools, sections } = await service.forSession(project);
  assert.deepEqual(tools, {});
  const body = sections?.[0]?.body ?? "";
  assert.match(body, /- broken: couldn't start \(Command not found.*Rokura's settings/);
  assert.match(body, /- waiting: not started; the user must trust/);
});
