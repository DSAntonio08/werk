import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import readline from "node:readline/promises";
import { parseArgs, styleText } from "node:util";
import { loadCatalog, modelFromSpec, type ResolvedModel, resolveModel, Session, validEffort } from "@rokura/core";
import { ApprovalPolicy, type CoreEvent } from "@rokura/protocol";
import { LocalSandbox } from "@rokura/sandbox";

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
  ROKURA_MODEL                          default model spec, e.g. anthropic:claude-sonnet-5-5`;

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

const policy = ApprovalPolicy.parse(flags.policy);
const sandbox = new LocalSandbox({
  root,
  isolation: flags["no-sandbox"] ? "none" : "auto",
  allowNetwork: flags["allow-network"],
});

let resolved: ResolvedModel;
let resolvedEffort: string | null = null;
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
  resolvedEffort = validEffort(config.reasoning, config.effort);
} catch (err) {
  console.error(styleText("red", (err as Error).message));
  process.exit(1);
}

const effortNote = resolvedEffort ? ` (${resolvedEffort} effort)` : "";

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const dim = (s: string) => styleText("dim", s);

const session = new Session({
  model: resolved.model,
  providerOptions: resolved.providerOptions,
  sandbox,
  policy,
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
      line(e.ok ? styleText("green", `  ✓ ${e.summary}`) : styleText("yellow", `  ✗ ${e.summary}`));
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
      else
        line(
          `${styleText("yellow", e.status === "cancelled" ? "Cancelled." : "Stopped: step limit reached.")} ${tokens}`,
        );
      break;
    }
  }
}

async function askApproval(e: Extract<CoreEvent, { type: "approval.request" }>) {
  const { action } = e;
  if (action.kind === "exec") {
    line(`${styleText(["bold", "yellow"], "Run command?")} ${action.command}`);
  } else {
    line(styleText(["bold", "yellow"], `Write ${action.path}?`));
    line(action.preview.split("\n").map(colorDiffLine).join("\n"));
  }
  const answer = (await rl.question(styleText("yellow", "[y]es / [n]o / or type feedback: "))).trim();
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

function describeInput(input: unknown): string {
  if (!input || typeof input !== "object") return "";
  const o = input as Record<string, unknown>;
  const main = o.command ?? o.path ?? o.pattern ?? o.glob;
  const s = typeof main === "string" ? main : JSON.stringify(o);
  return s.length > 120 ? `${s.slice(0, 117)}...` : s;
}

// Ctrl+C cancels a running turn; a second Ctrl+C (or one while idle) exits.
rl.on("SIGINT", () => {
  if (session.running) {
    session.cancel();
  } else {
    rl.close();
    process.exit(0);
  }
});

console.log(
  `${styleText("bold", "rokura")} ${dim(`· ${resolved.label}${effortNote} · policy: ${policy} · ${root}`)}\n${dim(sandbox.description)}`,
);

const oneShot = positionals.join(" ").trim();
if (oneShot) {
  await session.handle({ type: "session.message", text: oneShot });
  rl.close();
} else {
  console.log(dim("Type a task. Ctrl+C cancels a running turn, Ctrl+C again (or Ctrl+D) exits.\n"));
  rl.on("close", () => process.exit(0));
  while (true) {
    const text = (await rl.question(styleText(["bold", "magenta"], "› "))).trim();
    atLineStart = true;
    if (!text) continue;
    if (text === "/exit" || text === "/quit") break;
    await session.handle({ type: "session.message", text });
    line("");
  }
  rl.close();
}
