import { styleText } from "node:util";
import type { McpProject, McpService } from "@rokura/core";
import {
  type AppProposal,
  type McpCatalog,
  type McpCatalogEntry,
  type McpScope,
  McpServerConfig,
  type McpServerStatus,
  type McpView,
} from "@rokura/protocol";

export const MCP_HELP = `MCP servers:
  pnpm cli mcp list                                 connect to this folder's servers (global ones and its own) and show them
  pnpm cli mcp catalog [query]                      known servers: Rokura's verified ones, plus the MCP registry's for a query
  pnpm cli mcp add --from <id> [name]               add a server from the catalog, e.g. --from github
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
  /** A catalog entry's id, for `mcp add`. */
  from?: string;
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
    case "catalog": {
      const query = [name, ...rest].filter(Boolean).join(" ");
      console.log(formatCatalog(await service.searchCatalog(query), query));
      return;
    }
    case "add": {
      if (flags.from) {
        const entry = await findEntry(service, flags.from);
        const added = { ...target, name: name ?? entry.server };
        if (service.server(added, project)) {
          throw new Error(
            `There's already a server named "${added.name}". Give it another name: mcp add --from ${flags.from} <name>`,
          );
        }
        await service.handle({ type: "mcp.save", ...added, config: entry.config }, project);
        if (entry.source === "registry")
          console.log(styleText("yellow", "From the MCP registry; Rokura hasn't checked it."));
        for (const s of entry.secrets.filter((s) => service.missingSecrets(entry.config).includes(s.name))) {
          console.log(
            `Set ${styleText("bold", s.name)} (${s.label}) in your environment or .env.${s.help ? dim(` Get it at ${s.help}`) : ""}`,
          );
        }
        break;
      }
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

/** A catalog entry by id; a registry entry is looked up there, as this process hasn't searched before. */
async function findEntry(service: McpService, id: string): Promise<McpCatalogEntry> {
  const registryName = id.startsWith("registry:") ? id.slice("registry:".length) : undefined;
  if (registryName && !service.catalogEntry(id)) {
    const { registry } = await service.searchCatalog(registryName);
    if (registry !== "done") throw new Error("Couldn't reach the MCP registry to look that server up; try again.");
  }
  const entry = service.catalogEntry(id);
  if (!entry) throw new Error(`There's no catalog entry "${id}". See "pnpm cli mcp catalog".`);
  return entry;
}

function formatCatalog(catalog: McpCatalog, query: string): string {
  const lines: string[] = [];
  let registryHeading = false;
  for (const e of catalog.entries) {
    if (e.source === "registry" && !registryHeading) {
      registryHeading = true;
      lines.push("", styleText("yellow", "From the MCP registry (not checked by Rokura):"));
    }
    const setup =
      e.auth === "oauth"
        ? "sign in after adding"
        : e.auth === "secret"
          ? `needs ${e.secrets.map((s) => s.name).join(", ")}`
          : "no setup";
    lines.push(`${styleText("bold", e.name)}${e.description ? dim(` — ${e.description}`) : ""}`);
    lines.push(`  --from ${styleText("cyan", e.id)} ${dim(`· ${setup} · ${describeServer(e)}`)}`);
  }
  if (catalog.entries.length === 0) lines.push(dim(`No known server matches "${query}".`));
  if (catalog.registry === "unavailable") lines.push(dim("The MCP registry couldn't be reached."));
  if (catalog.registry === "searching") lines.push(dim("The MCP registry didn't answer in time."));
  lines.push("", dim(`Add one with "pnpm cli mcp add --from <id>".`));
  return lines.join("\n");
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

export function describeServer(s: Pick<McpServerStatus, "config">): string {
  const { command, args, url } = s.config;
  return url ?? [command, ...(args ?? [])].join(" ");
}

/** What a proposal would run, and the secrets it needs; this CLI reads those from the environment. */
export function describeProposalDetails(p: AppProposal): string {
  if (p.domain !== "mcp" || p.request.type !== "mcp.save") return "";
  const lines = [`  ${describeServer(p.request)}`];
  if (p.catalog) lines.push(`  ${p.catalog.name}: ${p.catalog.description}`);
  if (p.catalog?.source === "registry") lines.push("  From the MCP registry; Rokura hasn't checked it.");
  if (p.request.config.command) lines.push("  Runs as your user, outside the sandbox.");
  for (const name of p.missingSecrets ?? []) {
    const known = p.catalog?.secrets.find((s) => s.name === name);
    lines.push(
      `  Needs ${name}${known ? ` (${known.label})` : ""}: set it in your environment or .env before approving; it isn't saved here.${known?.help ? ` Get it at ${known.help}` : ""}`,
    );
  }
  return lines.join("\n");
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
