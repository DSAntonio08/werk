import { type Catalog, type McpProject, McpService, snapshotCatalog } from "@rokura/core";
import { shell } from "electron";
import type { SessionInfo, Workspace } from "../shared/types";
import { sandboxMounts } from "./artifacts";
import { ProjectError, resolveRuntime } from "./runtime";
import type { SettingsStore } from "./stores/settings-store";
import type { WorkspaceStore } from "./stores/workspace-store";
import { ThreadRegistry } from "./thread-registry";
import type { MainWindow } from "./window";

/** Everything IPC handlers work with: the stores, live threads, and the views pushed to the renderer. */
export class AppContext {
  /** The bundled catalog until models.dev has been fetched or read from cache. */
  catalog: Catalog = snapshotCatalog();
  readonly threads: ThreadRegistry;
  /** One for the app, so a global server runs once for every project. */
  readonly mcp: McpService;

  constructor(
    readonly settings: SettingsStore,
    readonly store: WorkspaceStore,
    readonly window: MainWindow,
  ) {
    this.mcp = new McpService({
      secrets: settings.mcpSecrets,
      auth: settings.mcpAuth,
      openUrl: (url) => void shell.openExternal(url),
      autoStart: true,
      findIcons: true,
      onChange: () => window.push("mcpChanged", null),
    });
    this.threads = new ThreadRegistry({
      settings,
      store,
      runtime: (projectId, threadId) => this.runtime(projectId, threadId),
      mcpTools: (projectId) => this.mcp.forSession(this.mcpProject(projectId) ?? { id: projectId, dirs: [] }),
      onEvent: (event) => window.push("event", event),
      onStatusChanged: () => this.broadcastWorkspace(),
      onThreadChanged: (threadId) => {
        if (store.activeThreadId === threadId) this.broadcastSession();
      },
    });
  }

  runtime(projectId: string, threadId: string | null) {
    return resolveRuntime(this.settings, this.store, projectId, threadId);
  }

  /** The project's folders, where its `.rokura/mcp.json` files live. */
  mcpProject(projectId: string): McpProject | undefined {
    const project = this.store.project(projectId);
    return project && { id: project.id, dirs: sandboxMounts(project.artifacts).map((m) => m.path) };
  }

  workspace(): Workspace {
    const { store } = this;
    return {
      projects: store.projects.map((p) => store.toPublicProject(p)),
      threads: store.threads
        .map((t) => ({ ...t, status: this.threads.status(t.id) }))
        .sort((a, b) => b.updatedAt - a.updatedAt),
      activeProjectId: store.activeProjectId,
      activeThreadId: store.activeThreadId,
    };
  }

  sessionInfo(): SessionInfo {
    const { settings, store } = this;
    const projectId = store.activeProjectId;
    const threadId = store.activeThreadId;
    const info: SessionInfo = {
      projectId,
      threadId,
      modelLabel: null,
      modelId: threadId
        ? (settings.modelFor(store.thread(threadId)?.modelId)?.id ?? null)
        : (settings.modelFor(null)?.id ?? null),
      contextWindow: null,
      sandbox: null,
      error: null,
      errorSource: null,
      events: threadId ? this.threads.events(threadId) : [],
    };
    if (!projectId) return info;
    try {
      const { label, contextWindow, sandbox } = this.runtime(projectId, threadId);
      return { ...info, modelLabel: label, contextWindow, sandbox: sandbox.description };
    } catch (err) {
      return {
        ...info,
        error: (err as Error).message,
        errorSource: err instanceof ProjectError ? "project" : "settings",
      };
    }
  }

  broadcastWorkspace(): void {
    this.window.push("workspaceChanged", this.workspace());
  }

  broadcastSession(): void {
    this.window.push("sessionChanged", this.sessionInfo());
  }

  /** Opens a project, and a thread in it or a blank one. */
  activate(projectId: string | null, threadId: string | null): void {
    this.store.setActive(projectId, threadId);
    this.broadcastWorkspace();
    this.broadcastSession();
  }
}
