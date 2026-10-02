import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  type Catalog,
  estimateContextBreakdown,
  listProviders,
  loadCatalog,
  resolveModel,
  Session,
  snapshotCatalog,
} from "@rokura/core";
import type { CoreEvent } from "@rokura/protocol";
import { LocalSandbox } from "@rokura/sandbox";
import { app, BrowserWindow, dialog, type IpcMainInvokeEvent, shell } from "electron";
import type { ProjectInput } from "../shared/inputs";
import type { Pushes } from "../shared/ipc";
import { pushChannels } from "../shared/ipc-channels";
import type { SessionInfo, ThreadStatus, Workspace } from "../shared/types";
import { artifactProblem, sandboxMounts } from "./artifacts";
import { type Handlers, registerHandlers } from "./ipc/register";
import { PRESET_PROVIDERS, SettingsStore } from "./stores/settings-store";
import { type History, WorkspaceStore } from "./stores/workspace-store";

/** A thread that has been opened since launch. Its session is created lazily and dropped when settings change. */
interface LiveThread {
  session: Session | null;
  history: History;
  events: CoreEvent[];
  status: ThreadStatus;
  /** Rebuild the session after the current turn, because its artifacts or settings changed. */
  stale: boolean;
}

let win: BrowserWindow | null = null;
let settings: SettingsStore;
let store: WorkspaceStore;
/** The bundled catalog until models.dev has been fetched or read from cache. */
let catalog: Catalog = snapshotCatalog();
const live = new Map<string, LiveThread>();
let quitting = false;

function createWindow(): void {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 800,
    minHeight: 480,
    title: "Rokura",
    backgroundColor: "#ece9e2",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Links in agent output open in the system browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());

  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void win.loadFile(join(__dirname, "../renderer/index.html"));

  win.on("closed", () => {
    win = null;
  });
}

function push<K extends keyof Pushes>(name: K, payload: Pushes[K]): void {
  if (win && !win.isDestroyed()) win.webContents.send(pushChannels[name], payload);
}

function workspace(): Workspace {
  return {
    projects: store.projects.map((p) => store.toPublicProject(p)),
    threads: store.threads
      .map((t) => ({ ...t, status: live.get(t.id)?.status ?? "idle" }))
      .sort((a, b) => b.updatedAt - a.updatedAt),
    activeProjectId: store.activeProjectId,
    activeThreadId: store.activeThreadId,
  };
}

class ProjectError extends Error {}

/** The model and sandbox for a thread (or a blank one) in a project, or why the agent can't run there. */
function runtime(projectId: string, threadId: string | null) {
  const project = store.project(projectId);
  if (!project) throw new ProjectError("Project not found.");
  const problem = project.artifacts.map(artifactProblem).find(Boolean);
  if (problem) throw new ProjectError(`${problem}. Edit the project to remove or replace it.`);
  const mounts = sandboxMounts(project.artifacts);
  if (mounts.length === 0) throw new ProjectError("This project has no folders. Edit it to add one.");
  const config = settings.modelFor(threadId ? store.thread(threadId)?.modelId : undefined);
  if (!config) throw new Error("No models are enabled. Add one in Settings.");
  const { config: connected, keys, env } = settings.connection(config.id)!;
  const resolved = resolveModel(connected, keys, env);
  return { ...resolved, modelId: config.id, sandbox: new LocalSandbox({ mounts }) };
}

function sessionInfo(): SessionInfo {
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
    events: threadId ? liveThread(threadId).events : [],
  };
  if (!projectId) return info;
  try {
    const { label, contextWindow, sandbox } = runtime(projectId, threadId);
    return { ...info, modelLabel: label, contextWindow, sandbox: sandbox.description };
  } catch (err) {
    return {
      ...info,
      error: (err as Error).message,
      errorSource: err instanceof ProjectError ? "project" : "settings",
    };
  }
}

function broadcastWorkspace(): void {
  push("workspaceChanged", workspace());
}

function broadcastSession(): void {
  push("sessionChanged", sessionInfo());
}

function activate(projectId: string | null, threadId: string | null): void {
  store.setActive(projectId, threadId);
  broadcastWorkspace();
  broadcastSession();
}

function liveThread(id: string): LiveThread {
  let t = live.get(id);
  if (!t) {
    const data = store.loadThread(id);
    t = { session: null, history: data.history, events: data.events, status: "idle", stale: false };
    live.set(id, t);
    void backfillContextBreakdown(id, t);
  }
  return t;
}

/** Threads saved before breakdowns existed only know their context total; estimate the split so the panel can show it. */
async function backfillContextBreakdown(threadId: string, t: LiveThread): Promise<void> {
  const last = t.events.findLast((e) => e.type === "context.updated");
  if (!last || last.type !== "context.updated" || last.breakdown) return;
  const meta = store.thread(threadId);
  if (!meta) return;
  try {
    const { sandbox } = runtime(meta.projectId, threadId);
    last.breakdown = await estimateContextBreakdown(sandbox, settings.policy, t.history, last.contextTokens);
  } catch {
    return;
  }
  if (store.activeThreadId === threadId) broadcastSession();
}

function ensureSession(threadId: string): Session {
  const t = liveThread(threadId);
  if (t.session) return t.session;
  const meta = store.thread(threadId);
  if (!meta) throw new Error("Thread not found.");
  const { model, providerOptions, sandbox } = runtime(meta.projectId, threadId);
  t.session = new Session({
    id: threadId,
    model,
    providerOptions,
    sandbox,
    policy: settings.policy,
    history: [...t.history],
    firstSeq: (t.events.at(-1)?.seq ?? -1) + 1,
    onEvent: (event) => onSessionEvent(threadId, event),
  });
  return t.session;
}

function onSessionEvent(threadId: string, event: CoreEvent): void {
  if (quitting) return;
  const t = liveThread(threadId);
  t.events.push(event);
  push("event", event);

  const status: ThreadStatus =
    event.type === "turn.finished" ? "idle" : event.type === "approval.request" ? "waiting" : "running";
  if (event.type === "turn.started") store.updateThread(threadId, { updatedAt: Date.now() });
  if (event.type === "turn.finished") {
    persist(threadId);
    if (t.stale) retire(t);
  }
  if (status !== t.status || event.type === "turn.started") {
    t.status = status;
    broadcastWorkspace();
  }
}

function persist(threadId: string): void {
  const t = live.get(threadId);
  if (!t) return;
  if (t.session) t.history = [...t.session.history];
  store.saveThread(threadId, { history: t.history, events: t.events });
}

/** Drops a thread's session, keeping its history, so the next message starts one with current settings. */
function retire(t: LiveThread): void {
  if (t.session) t.history = [...t.session.history];
  t.session = null;
  t.stale = false;
}

function invalidateSessions(projectId?: string): void {
  for (const [id, t] of live) {
    if (!t.session || (projectId && store.thread(id)?.projectId !== projectId)) continue;
    if (t.session.running) t.stale = true;
    else retire(t);
  }
}

/** Rebuilds one thread's session with current settings, after its turn if one is running. */
function invalidateThread(id: string): void {
  const t = live.get(id);
  if (!t?.session) return;
  if (t.session.running) t.stale = true;
  else retire(t);
}

function discardThread(id: string): void {
  live.get(id)?.session?.cancel();
  live.delete(id);
}

/** Projects need a folder: it is where shell commands run. */
function requireFolder(input: ProjectInput): ProjectInput {
  if (!input.artifacts.some((a) => a.kind === "folder")) throw new Error("Add at least one folder.");
  return input;
}

/** Whether an IPC call comes from the app's own page, not from a frame or page that got loaded some other way. */
function trustedSender(e: IpcMainInvokeEvent): boolean {
  const url = e.senderFrame?.url;
  if (!url || e.senderFrame !== win?.webContents.mainFrame) return false;
  if (process.env.ELECTRON_RENDERER_URL) return url.startsWith(process.env.ELECTRON_RENDERER_URL);
  return url.startsWith(pathToFileURL(join(__dirname, "../renderer/")).href);
}

function handlers(): Handlers {
  const publicSettings = () => settings.toPublic(catalog);
  const settingsChanged = () => {
    invalidateSessions();
    broadcastSession();
    return publicSettings();
  };

  return {
    getSettings: publicSettings,

    updateSettings(update) {
      settings.update(update);
      return settingsChanged();
    },

    // Preset providers, plus any provider the user has a credential for, can have models added from the catalog.
    getCatalog() {
      const ids = new Set<string>(PRESET_PROVIDERS);
      for (const c of settings.credentials) ids.add(c.providerId);
      return [...ids].flatMap((id) => {
        const p = catalog[id];
        if (!p) return [];
        const models = p.models.map(({ id, name, contextWindow, reasoning, cost, releaseDate }) => ({
          id,
          name,
          contextWindow,
          reasoning,
          cost,
          releaseDate,
        }));
        return [{ id: p.id, name: p.name, models }];
      });
    },

    getProviders: () =>
      listProviders(catalog).map(({ id, name, adapter, baseURL, env }) => ({
        id,
        name,
        adapter,
        baseURL,
        envKey: env[0],
      })),

    addCredential(input) {
      settings.addCredential(input, listProviders(catalog));
      return settingsChanged();
    },

    updateCredential(id, update) {
      settings.updateCredential(id, update);
      return settingsChanged();
    },

    removeCredential(id) {
      settings.removeCredential(id);
      return settingsChanged();
    },

    addModels(inputs) {
      settings.addModels(inputs, catalog);
      return settingsChanged();
    },

    updateModel(id, update) {
      settings.updateModel(id, update);
      return settingsChanged();
    },

    removeModel(id) {
      settings.removeModel(id);
      return settingsChanged();
    },

    selectModel(id) {
      if (!settings.model(id)) throw new Error("Model not found.");
      settings.update({ defaultModelId: id });
      const threadId = store.activeThreadId;
      if (threadId) {
        store.updateThread(threadId, { modelId: id });
        invalidateThread(threadId);
      }
      broadcastSession();
      return publicSettings();
    },

    getWorkspace: () => workspace(),

    async pickFolders() {
      const result = await dialog.showOpenDialog(win!, {
        title: "Add folders",
        properties: ["openDirectory", "createDirectory", "multiSelections"],
        defaultPath: app.getPath("home"),
      });
      return result.canceled ? [] : result.filePaths;
    },

    createProject(input) {
      const project = store.createProject(requireFolder(input));
      activate(project.id, null);
    },

    updateProject(id, input) {
      if (store.updateProject(id, requireFolder(input))) invalidateSessions(id);
      broadcastWorkspace();
      if (store.activeProjectId === id) broadcastSession();
    },

    deleteProject(id) {
      const wasActive = store.activeProjectId === id;
      for (const threadId of store.deleteProject(id)) discardThread(threadId);
      if (wasActive) activate(store.activeProjectId, null);
      else broadcastWorkspace();
    },

    newThread(projectId) {
      if (!store.project(projectId)) throw new Error("Project not found.");
      activate(projectId, null);
    },

    openThread(id) {
      const meta = store.thread(id);
      if (!meta) throw new Error("Thread not found.");
      activate(meta.projectId, id);
    },

    renameThread(id, title) {
      const trimmed = title.trim();
      if (trimmed) store.updateThread(id, { title: trimmed });
      broadcastWorkspace();
    },

    deleteThread(id) {
      const meta = store.thread(id);
      if (!meta) return;
      const wasActive = store.activeThreadId === id;
      discardThread(id);
      store.deleteThread(id);
      if (wasActive) activate(meta.projectId, null);
      else broadcastWorkspace();
    },

    getSession: () => sessionInfo(),

    send(msg) {
      let threadId = store.activeThreadId;
      if (!threadId) {
        // A blank thread becomes real with its first message.
        const projectId = store.activeProjectId;
        if (msg.type !== "session.message") return;
        if (!projectId) throw new Error("Create a project to start.");
        runtime(projectId, null);
        threadId = store.createThread(projectId, msg.text, settings.modelFor(null)?.id).id;
        activate(projectId, threadId);
      }
      const session = ensureSession(threadId);
      if (msg.type === "session.message" && session.running) throw new Error("The agent is still working.");
      // Turns can run for minutes, so don't hold the IPC call open; progress arrives as events.
      session.handle(msg).catch((err: Error) => console.error("Session error:", err));
    },
  };
}

app.whenReady().then(() => {
  settings = new SettingsStore();
  store = new WorkspaceStore(settings.takeLegacyWorkspace());
  registerHandlers(handlers(), trustedSender);
  createWindow();

  // Fresh model data arrives in the background; the bundled catalog covers the first launch and offline use.
  void loadCatalog({ cacheFile: join(app.getPath("userData"), "models-catalog.json") }).then((c) => {
    catalog = c;
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("before-quit", () => {
  for (const [id, t] of live) {
    if (!t.session?.running) continue;
    persist(id);
    t.session.cancel();
  }
  quitting = true;
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
