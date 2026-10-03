import { z } from "zod";

/** Where a server is configured: for every project, or for one. */
export const McpScope = z.enum(["global", "project"]);
export type McpScope = z.infer<typeof McpScope>;

export const McpServerName = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,40}$/, "Server names use letters, digits, - and _ (at most 40).");

const vars = z.record(z.string(), z.string());

/**
 * One entry of `mcpServers`, in the format other MCP clients use. A server is started with `command`
 * or reached at `url`. Values may contain `${NAME}`, filled from saved secrets or the environment.
 * A project entry with only `disabled: true` turns off the global server of the same name there.
 */
export const McpServerConfig = z
  .looseObject({
    command: z.string().min(1).optional(),
    args: z.array(z.string()).optional(),
    env: vars.optional(),
    url: z.string().min(1).optional(),
    headers: vars.optional(),
    disabled: z.boolean().optional(),
  })
  .refine((c) => !(c.command && c.url), "A server has either a command or a url, not both.")
  .refine((c) => c.command || c.url || c.disabled, "A server needs a command or a url.");
export type McpServerConfig = z.infer<typeof McpServerConfig>;

/** The contents of an `mcp.json` file. Unknown top-level keys are kept when Rokura rewrites it. */
export const McpConfigFile = z.looseObject({
  mcpServers: z.record(z.string(), z.unknown()).default({}),
});

/**
 * `idle`: starts with the next message. `untrusted`: a project server waiting for the user to trust the project's config.
 * `needs-auth`: the server wants the user to sign in; `authorizing`: waiting for them to finish in the browser.
 * `starting`, `connected` and `error` describe the running connection.
 */
export const McpServerState = z.enum([
  "disabled",
  "untrusted",
  "idle",
  "starting",
  "connected",
  "needs-auth",
  "authorizing",
  "error",
]);
export type McpServerState = z.infer<typeof McpServerState>;

export const McpServerStatus = z.object({
  name: McpServerName,
  scope: McpScope,
  /** The config as written, before `${NAME}` values are filled in. */
  config: McpServerConfig,
  /** A project server that replaces the global one of the same name. */
  overridesGlobal: z.boolean(),
  /** A global server this project turned off. */
  disabledInProject: z.boolean(),
  state: McpServerState,
  /** The logo of the site behind a URL server, as a data URL, once the host has found it. */
  icon: z.string().optional(),
  /** Signed in to the server with OAuth; the tokens stay on the host. */
  signedIn: z.boolean(),
  /** While `authorizing`: the page to finish signing in, for clients that open it themselves. */
  authorizationUrl: z.string().optional(),
  error: z.string().optional(),
  tools: z.array(z.object({ name: z.string(), description: z.string().optional() })),
});
export type McpServerStatus = z.infer<typeof McpServerStatus>;

/** Everything a client shows about MCP for one project, or for no project (global settings). */
export const McpView = z.object({
  projectId: z.string().nullable(),
  servers: z.array(McpServerStatus),
  /** Names of saved secrets; their values never leave the host. */
  secrets: z.array(z.string()),
  /** The project's config files that changed since they were trusted, or were never trusted. */
  untrustedFiles: z.array(z.string()),
  /** Config files that couldn't be read, with the reason. */
  problems: z.array(z.object({ file: z.string(), error: z.string() })),
  globalFile: z.string(),
  /** Where new project servers are written, or null without a project. */
  projectFile: z.string().nullable(),
  /** Whether secrets can be saved on this host; otherwise they come from environment variables. */
  canSaveSecrets: z.boolean(),
});
export type McpView = z.infer<typeof McpView>;

const target = { scope: McpScope, projectId: z.string().optional(), name: McpServerName };

/** Requests any client (desktop, CLI, mobile) sends to the host that runs the agent. */
export const McpRequest = z.discriminatedUnion("type", [
  z.object({ type: z.literal("mcp.list"), projectId: z.string().optional() }),
  /** Adds the server, or replaces it if one with this name exists in the scope. */
  z.object({ type: z.literal("mcp.save"), ...target, config: McpServerConfig }),
  z.object({ type: z.literal("mcp.remove"), ...target }),
  /** Turns a server off (or back on) in its own scope, or turns a global server off for one project. */
  z.object({
    type: z.literal("mcp.setDisabled"),
    ...target,
    disabled: z.boolean(),
  }),
  /** Reconnects a server, e.g. after fixing its config or to retry an error. */
  z.object({ type: z.literal("mcp.restart"), ...target }),
  /** Starts signing in to a server that uses OAuth; the host opens (or hands out) the sign-in page. */
  z.object({ type: z.literal("mcp.signIn"), ...target }),
  z.object({ type: z.literal("mcp.signOut"), ...target }),
  /** Trusts the project's config files as they are now, so their servers may start. */
  z.object({ type: z.literal("mcp.trust"), projectId: z.string() }),
  /** Saves a secret for `${NAME}` values, or deletes it when `value` is null. */
  z.object({
    type: z.literal("mcp.setSecret"),
    name: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,99}$/, "Secret names look like environment variables."),
    value: z.string().max(10_000).nullable(),
  }),
]);
export type McpRequest = z.infer<typeof McpRequest>;

/** The model-facing tool name for an MCP tool: `mcp__<server>__<tool>`, within providers' 64-character limit. */
export function mcpToolName(server: string, tool: string): string {
  return `mcp__${server}__${tool.replace(/[^A-Za-z0-9_-]/g, "_")}`.slice(0, 64);
}

/** The server and tool behind an `mcp__<server>__<tool>` name, for display. */
export function parseMcpToolName(name: string): { server: string; tool: string } | undefined {
  const match = /^mcp__(.+?)__(.+)$/.exec(name);
  return match ? { server: match[1]!, tool: match[2]! } : undefined;
}
