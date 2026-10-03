import type { McpRequest } from "@rokura/protocol";
import type { AppContext } from "../app-context";
import type { Handlers } from "./register";

/** Whether a request only changes what one project sees, rather than every project. */
function onlyThisProject(req: McpRequest): boolean {
  switch (req.type) {
    case "mcp.trust":
    case "mcp.setDisabled":
      return true;
    case "mcp.save":
    case "mcp.remove":
    case "mcp.restart":
    case "mcp.signIn":
    case "mcp.signOut":
      return req.scope === "project";
    default:
      return false;
  }
}

export function mcpHandlers(ctx: AppContext): Pick<Handlers, "mcp"> {
  return {
    async mcp(req) {
      const projectId = "projectId" in req ? req.projectId : undefined;
      const project = projectId ? ctx.mcpProject(projectId) : undefined;
      if (projectId && !project) throw new Error("Project not found.");
      // Sessions pick up the changed tools with their next message.
      const invalidate = () => ctx.threads.invalidateAll(project && onlyThisProject(req) ? project.id : undefined);
      if (req.type === "mcp.signIn") {
        // The user finishes in the browser; the view shows progress meanwhile.
        ctx.mcp.signIn(req, project ?? null).then(invalidate, () => {});
      } else {
        await ctx.mcp.handle(req, project ?? null);
        if (req.type !== "mcp.list") invalidate();
      }
      return ctx.mcp.view(project ?? null);
    },
  };
}
