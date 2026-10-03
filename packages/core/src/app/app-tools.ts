import { APP_TOOLS } from "@rokura/protocol";
import type { ExtraTools } from "../session/session.ts";
import type { Tools } from "../tools/registry.ts";
import { type McpAppToolOptions, mcpAppTool } from "./mcp-tool.ts";
import { type SettingsAppToolOptions, settingsAppTool } from "./settings-tool.ts";

/** The domains of Rokura's setup a host lets the agent manage, each with what its tool needs. */
export interface AppToolsOptions {
  mcp?: McpAppToolOptions;
  /** Only for hosts that keep settings, such as the desktop app. */
  settings?: SettingsAppToolOptions;
}

/** The tools that let the agent manage Rokura itself, and what the system prompt says about them. */
export function appTools(opts: AppToolsOptions): ExtraTools {
  const tools: Tools = {};
  if (opts.mcp) tools[APP_TOOLS.mcp] = mcpAppTool(opts.mcp);
  if (opts.settings) tools[APP_TOOLS.settings] = settingsAppTool(opts.settings);
  const names = Object.keys(tools);
  if (names.length === 0) return { tools };
  const body = [
    `You run inside Rokura. To check or change its setup, use ${names.join(", ")}: changes are shown to the user as a card they approve. Don't edit Rokura's config files (such as .rokura/mcp.json or ~/.rokura/mcp.json) by hand, and never ask the user to paste API keys or tokens into the chat; the card asks for them and keeps them on this computer.`,
    ...(opts.mcp
      ? [
          `When the user asks to connect a service, search ${APP_TOOLS.mcp}'s catalog first and add the entry from it; only research a server's config yourself when the catalog doesn't have it.`,
        ]
      : []),
  ].join("\n");
  return { tools, sections: [{ slot: "app", title: "Rokura's own setup", body }] };
}
