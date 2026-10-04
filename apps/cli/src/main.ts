import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import readline from "node:readline/promises";
import { parseArgs, styleText } from "node:util";
import {
  agentTools,
  appTools,
  type ExtraTools,
  loadCatalog,
  McpRegistry,
  McpService,
  MemoryAgentStore,
  mergeExtraTools,
  modelFromSpec,
  type ResolvedModel,
  resolveModel,
  Session,
  skillsForSession,
  validEffort,
} from "@rokura/core";
import { ApprovalPolicy, type CoreEvent, describeProposal, type TurnStatus, toolCallSubject } from "@rokura/protocol";
import { LocalSandbox } from "@rokura/sandbox";
import { describeProposalDetails, describeServer, formatView, MCP_HELP, runMcpCommand } from "./mcp.ts";

const HELP = `rokura - a coding agent (phase 0 CLI harness)

Usage:
  pnpm cli [options]            interactive session
  pnpm cli [options] "prompt"   run one task and exit

Options:
  -C, --cwd <dir>       workspace root (default: current directory)
  -m, --model <spec>    <provider>[:<model>], e.g. anthropic, openai:gpt-5.5 (default: $ROKURA_MODEL, else by available key)
  -e, --effort <level>  reasoning effort for models that support it (default: the lowest that still reasons)
  -p, --policy <mode>   read-only | ask | auto (default: ask)
      --no-sandbox      run commands without OS isolation
      --allow-network   let sandboxed commands use the network
  -h, --help

Environment:
  ANTHROPIC_API_KEY, OPENAI_API_KEY   provider keys (a .env file in the workspace or repo root is loaded)
  ROKURA_MODEL                          default model spec, e.g. anthropic:claude-sonnet-5-5

${MCP_HELP}`;

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    cwd: { type: "string", short: "C" },
    model: { type: "string", short: "m" },
    effort: { type: "string", short: "e" },
    policy: { type: "string", short: "p", default: "ask" },
    "no-sandbox": { type: "boolean", default: false },
    "allow-network": { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
    global: { type: "boolean", short: "g", default: false },
    env: { type: "string", multiple: true },
    header: { type: "string", multiple: true },
    from: { type: "string" },
  },
});

if (flags.help) {
  console.log(HELP);
  process.exit(0);
}

// `pnpm cli` runs from apps/cli; INIT_CWD is where the user actually invoked it.
const root = path.resolve(flags.cwd ?? process.env.INIT_CWD ?? process.cwd());
for (const dir of [root, path.resolve(import.meta.dirname, "../../..")]) {
  const envFile = path.join(dir, ".env");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
}

const mcp = new McpService({
  openUrl: (url) => {
    const opener = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open";
    spawn(opener, [url], { stdio: "ignore", detached: true })
      .on("error", () => {})
      .unref();
    console.log(styleText("dim", `If your browser didn't open, visit:\n${url}`));
  },
  registry: new McpRegistry(),
});
const project = { id: root, dirs: [root] };

if (positionals[0] === "mcp") {
  try {
    await runMcpCommand(mcp, project, positionals.slice(1), flags);
  } catch (err) {
    console.error(styleText("red", (err as Error).message));
    process.exitCode = 1;
  }
  await mcp.close();
  process.exit();
}

const policy = ApprovalPolicy.parse(flags.policy);
const sandbox = new LocalSandbox({
  root,
  isolation: flags["no-sandbox"] ? "none" : "auto",
  allowNetwork: flags["allow-network"],
});

let resolved: ResolvedModel;
let resolvedEffort: string | null = null;
let modelName: string | undefined;
try {
  const catalog = await loadCatalog({ cacheFile: path.join(homedir(), ".cache", "rokura", "models.json") });
  const config = modelFromSpec(catalog, flags.model ?? process.env.ROKURA_MODEL);
  if (flags.effort) {
    if (!config.reasoning) throw new Error(`${config.name} has no reasoning effort to set.`);
    if (validEffort(config.reasoning, flags.effort) !== flags.effort) {
      throw new Error(`${config.name} supports effort: ${config.reasoning.levels.join(", ")}.`);
    }
    config.effort = flags.effort;
  }
  resolved = resolveModel(config);
  modelName = config.name;
  resolvedEffort = validEffort(config.reasoning, config.effort);
} catch (err) {
  console.error(styleText("red", (err as Error).message));
  process.exit(1);
}

const effortNote = resolvedEffort ? ` (${resolvedEffort} effort)` : "";

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const dim = (s: string) => styleText("dim", s);

async function exit(code = 0): Promise<never> {
  rl.close();
  await mcp.close();
  process.exit(code);
}

// A repository's .rokura/mcp.json runs commands, so its servers wait until the user trusts it.
const mcpView = mcp.view(project);
if (mcpView.untrustedFiles.length > 0 && process.stdin.isTTY) {
  const servers = mcpView.servers.filter((s) => s.state === "untrusted");
  console.log(styleText(["bold", "magentaBright"], "This folder configures MCP servers:"));
  for (const s of servers) console.log(`  ${s.name}: ${dim(describeServer(s))}`);
  console.log(dim("  They run as your user, outside the sandbox."));
  const answer = await rl.question(styleText("magentaBright", "Trust and start them? [y/N] "));
  if (/^y(es)?$/i.test(answer.trim())) await mcp.handle({ type: "mcp.trust", projectId: project.id }, project);
}
// Start servers now so they're ready by the first message.
let mcpTools: Promise<ExtraTools> | undefined = mcp.forSession(project).then((extra) => {
  for (const s of mcp.view(project).servers) {
    if (s.state === "error") line(styleText("red", `MCP server ${s.name}: ${s.error}`));
  }
  return extra;
});
const rokuraTools = appTools({ mcp: { service: mcp, project, onChanged: () => session.reloadTools() } });
// Subagent records last as long as the CLI runs, so an interrupted one can be resumed within the session.
const subagents = agentTools({
  model: resolved.model,
  modelName,
  providerOptions: resolved.providerOptions,
  sandbox,
  store: new MemoryAgentStore(),
  parentId: "cli",
});

const session: Session = new Session({
  model: resolved.model,
  providerOptions: resolved.providerOptions,
  sandbox,
  policy,
  loadTools: async () => {
    const [extra, skills] = await Promise.all([mcpTools ?? mcp.forSession(project), skillsForSession(project.dirs)]);
    mcpTools = undefined;
    return mergeExtraTools(subagents, skills, extra, rokuraTools);
  },
  onEvent: render,
});

let atLineStart = true;
function write(s: string) {
  if (!s) return;
  process.stdout.write(s);
  atLineStart = s.endsWith("\n");
}
function line(s: string) {
  if (!atLineStart) write("\n");
  write(`${s}\n`);
}

function render(e: CoreEvent) {
  switch (e.type) {
    case "turn.started":
      break;
    case "assistant.delta":
      write(e.text);
      break;
    case "tool.started":
      line(styleText("cyan", `● ${e.tool}`) + dim(` ${describeInput(e.input)}`));
      break;
    case "tool.output":
      write(dim(e.chunk));
      break;
    case "tool.finished":
      line(e.ok ? styleText("green", `  ✓ ${e.summary}`) : styleText("magentaBright", `  ✗ ${e.summary}`));
      break;
    case "approval.request":
      void askApproval(e);
      break;
    case "turn.finished": {
      const tokens = dim(
        `[${e.usage.inputTokens.toLocaleString()} in / ${e.usage.outputTokens.toLocaleString()} out tokens]`,
      );
      if (e.status === "completed") line(tokens);
      else if (e.status === "failed") line(`${styleText("red", `Turn failed: ${e.error}`)} ${tokens}`);
      else line(`${styleText("magentaBright", STOPPED[e.status])} ${tokens}`);
      break;
    }
    case "agent.started":
      line(
        styleText("cyan", `◆ subagent ${e.agent}`) +
          dim(` ${e.description}${e.model ? ` · ${e.model}` : ""}${e.resumed ? " (resumed)" : ""}`),
      );
      break;
    case "agent.tool":
      // Calls show as they start; only failures are worth a second line.
      if (e.status === "running") line(dim(`  │ ${e.tool}${e.subject ? ` ${truncate(e.subject, 100)}` : ""}`));
      else if (e.status === "error") line(styleText("magentaBright", `  │ ✗ ${e.summary ?? e.tool}`));
      break;
    case "agent.finished": {
      const tokens = (e.usage.inputTokens + e.usage.outputTokens).toLocaleString();
      const done = e.status === "completed";
      line(
        (done ? styleText("green", "  └ done") : styleText("magentaBright", `  └ ${e.status}`)) +
          dim(` · ${tokens} tokens · ${Math.round(e.durationMs / 1000)}s`),
      );
      break;
    }
  }
}

async function askApproval(e: Extract<CoreEvent, { type: "approval.request" }>) {
  const { action } = e;
  if (action.kind === "exec") {
    line(`${styleText(["bold", "magentaBright"], "Run command?")} ${action.command}`);
  } else if (action.kind === "mcp") {
    line(`${styleText(["bold", "magentaBright"], `Call ${action.tool} on MCP server ${action.server}?`)}`);
    line(dim(JSON.stringify(action.input, null, 2)));
  } else if (action.kind === "app") {
    line(styleText(["bold", "magentaBright"], `${describeProposal(action.proposal)}?`));
    line(dim(describeProposalDetails(action.proposal)));
  } else {
    line(styleText(["bold", "magentaBright"], `Write ${action.path}?`));
    line(action.preview.split("\n").map(colorDiffLine).join("\n"));
  }
  const answer = (await rl.question(styleText("magentaBright", "[y]es / [n]o / or type feedback: "))).trim();
  atLineStart = true;
  const approved = /^y(es)?$/i.test(answer);
  const note = approved || answer === "" || /^no?$/i.test(answer) ? undefined : answer;
  await session.handle({
    type: "approval.respond",
    requestId: e.requestId,
    decision: approved ? "approve" : "reject",
    note,
  });
}

function colorDiffLine(l: string): string {
  if (l.startsWith("+ ")) return styleText("green", l);
  if (l.startsWith("- ")) return styleText("red", l);
  return dim(l);
}

const STOPPED: Record<Exclude<TurnStatus, "completed" | "failed">, string> = {
  cancelled: "Cancelled.",
  "step-limit": "Stopped: step limit reached.",
  interrupted: "Interrupted.",
};

function describeInput(input: unknown): string {
  if (!input || typeof input !== "object") return "";
  return truncate(toolCallSubject(input) ?? JSON.stringify(input), 120);
}

function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 3)}...` : s;
}

// Ctrl+C cancels a running turn; a second Ctrl+C (or one while idle) exits.
rl.on("SIGINT", () => {
  if (session.running) {
    session.cancel();
  } else {
    void exit();
  }
});

console.log(
  `${styleText("bold", "rokura")} ${dim(`· ${resolved.label}${effortNote} · policy: ${policy} · ${root}`)}\n${dim(sandbox.description)}`,
);

const oneShot = positionals.join(" ").trim();
if (oneShot) {
  await session.handle({ type: "session.message", text: oneShot });
  await exit();
} else {
  console.log(
    dim("Type a task. /mcp shows MCP servers. Ctrl+C cancels a running turn, Ctrl+C again (or Ctrl+D) exits.\n"),
  );
  rl.on("close", () => void exit());
  while (true) {
    const text = (await rl.question(styleText(["bold", "magenta"], "› "))).trim();
    atLineStart = true;
    if (!text) continue;
    if (text === "/exit" || text === "/quit") break;
    if (text === "/mcp") {
      line(formatView(mcp.view(project)));
      continue;
    }
    await session.handle({ type: "session.message", text });
    line("");
  }
  await exit();
}
