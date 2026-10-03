import { styleText } from "node:util";
import type { McpProject, McpService } from "@rokura/core";
import { type McpScope, McpServerConfig, type McpServerStatus, type McpView } from "@rokura/protocol";

export const MCP_HELP = `MCP servers:
  pnpm cli mcp list                                 connect to this folder's servers (global ones and its own) and show them
  pnpm cli mcp add <name> -- <command> [args...]    add a server started with a command
  pnpm cli mcp add <name> <url>                     add a server reached over HTTP
  pnpm cli mcp add-json <name> '<json>'             add a server from an mcpServers entry
  pnpm cli mcp remove <name>
  pnpm cli mcp enable|disable <name>                disabling a global server here only affects this folder
  pnpm cli mcp trust                                let this folder's .rokura/mcp.json start its servers
  pnpm cli mcp login|logout <name>                  sign in to (or out of) a server that uses OAuth, in your browser

  Servers are added to this folder's .rokura/mcp.json; -g/--global adds them to ~/.rokura/mcp.json for every folder.
  --env KEY=VALUE and --header "Name: value" may repeat. Values can use \${NAME} for environment variables.`;

const dim = (s: string) => styleText("dim", s);

const STATE_COLOR = {
  connected: "green",
  starting: "cyan",
  idle: "dim",
  disabled: "dim",
  untrusted: "magentaBright",
  "needs-auth": "magentaBright",
  authorizing: "cyan",
  error: "red",
} as const;

export interface McpCommandFlags {
  global: boolean;
  env?: string[];
  header?: string[];
}

export async function runMcpCommand(
  service: McpService,
  project: McpProject,
  args: string[],
  flags: McpCommandFlags,
): Promise<void> {
  const [command, name, ...rest] = args;
  const scope: McpScope = flags.global ? "global" : "project";
  const target = { scope, projectId: project.id, name: name ?? "" };
  const scopeOf = (n: string): McpScope => service.view(project).servers.find((s) => s.name === n)?.scope ?? scope;

  switch (command) {
    case undefined:
    case "list":
      break;
    case "add": {
      if (!name) throw new Error("Usage: mcp add <name> -- <command> [args...] | mcp add <name> <url>");
      const [first, ...more] = rest;
      if (!first) throw new Error("Give a command (after --) or a url.");
      const isUrl = /^https?:\/\//.test(first) && more.length === 0;
      const config = isUrl
        ? { url: first, headers: pairs(flags.header, ":") }
        : { command: first, args: more, env: pairs(flags.env, "=") };
      await service.handle({ type: "mcp.save", ...target, config: McpServerConfig.parse(config) }, project);
      break;
    }
    case "add-json": {
      if (!name || !rest[0]) throw new Error("Usage: mcp add-json <name> '<json>'");
      const config = McpServerConfig.parse(JSON.parse(rest[0]));
      await service.handle({ type: "mcp.save", ...target, config }, project);
      break;
    }
    case "remove":
      if (!name) throw new Error("Usage: mcp remove <name>");
      await service.handle({ type: "mcp.remove", ...target, scope: flags.global ? "global" : scopeOf(name) }, project);
      break;
    case "enable":
    case "disable":
      if (!name) throw new Error(`Usage: mcp ${command} <name>`);
      // With a project, a global server is only switched for that project; --global switches it everywhere.
      await service.handle(
        {
          type: "mcp.setDisabled",
          name,
          scope: flags.global ? "global" : scopeOf(name),
          disabled: command === "disable",
        },
        flags.global ? null : project,
      );
      break;
    case "trust":
      await service.handle({ type: "mcp.trust", projectId: project.id }, project);
      break;
    case "login":
      if (!name) throw new Error("Usage: mcp login <name>");
      console.log(dim("Opening your browser to sign in…"));
      await service.signIn({ scope: scopeOf(name), name }, project);
      break;
    case "logout":
      if (!name) throw new Error("Usage: mcp logout <name>");
      await service.handle({ type: "mcp.signOut", ...target, scope: scopeOf(name) }, project);
      break;
    default:
      throw new Error(`Unknown mcp command "${command}".\n\n${MCP_HELP}`);
  }
  // Connecting shows whether each server actually starts and what it offers.
  await service.tools(project);
  console.log(formatView(service.view(project)));
}

/** "KEY=VALUE" or "Name: value" flags as a record. */
function pairs(values: string[] | undefined, sep: string): Record<string, string> | undefined {
  if (!values?.length) return undefined;
  return Object.fromEntries(
    values.map((v) => {
      const i = v.indexOf(sep);
      if (i <= 0) throw new Error(`Expected "name${sep}value", got "${v}".`);
      return [v.slice(0, i).trim(), v.slice(i + 1).trim()];
    }),
  );
}

export function describeServer(s: McpServerStatus): string {
  const { command, args, url } = s.config;
  return url ?? [command, ...(args ?? [])].join(" ");
}

export function formatView(view: McpView): string {
  const lines: string[] = [];
  for (const p of view.problems) lines.push(styleText("red", `${p.file}: ${p.error}`));
  if (view.servers.length === 0) lines.push(dim(`No MCP servers. Add one with "pnpm cli mcp add".`));
  for (const s of view.servers) {
    const scope = s.scope === "global" ? "global" : s.overridesGlobal ? "project, replaces global" : "project";
    const state =
      s.state === "connected" ? `connected, ${s.tools.length} tool${s.tools.length === 1 ? "" : "s"}` : s.state;
    lines.push(
      `${styleText("bold", s.name)} ${dim(`(${scope})`)} ${styleText(STATE_COLOR[s.state], state)}${s.disabledInProject ? dim(" here") : ""}`,
    );
    lines.push(dim(`  ${describeServer(s)}`));
    if (s.error) lines.push(styleText("red", `  ${s.error.split("\n").join("\n  ")}`));
    if (s.state === "needs-auth") lines.push(dim(`  Sign in with "pnpm cli mcp login ${s.name}".`));
  }
  if (view.untrustedFiles.length > 0) {
    lines.push(
      styleText("magentaBright", `Not trusted yet: ${view.untrustedFiles.join(", ")}. Run "pnpm cli mcp trust".`),
    );
  }
  return lines.join("\n");
}
