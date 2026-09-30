import { existsSync } from "node:fs";
import { join } from "node:path";
import { resolveModel, Session } from "@roku/core";
import { ApprovalPolicy, ClientMsg, type CoreEvent } from "@roku/protocol";
import { LocalSandbox } from "@roku/sandbox";
import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { IPC, type ProjectInput, type SessionInfo, type SettingsUpdate, type ThreadStatus, type Workspace } from "../shared/api";
import { SettingsStore } from "./settings";
import { WorkspaceStore, type History } from "./store";

/** A thread that has been opened since launch. Its session is created lazily and dropped when settings change. */
interface LiveThread {
  session: Session | null;
  history: History;
  events: CoreEvent[];
  status: ThreadStatus;
  /** Rebuild the session after the current turn, because its folders or settings changed. */
  stale: boolean;
}

let win: BrowserWindow | null = null;
let settings: SettingsStore;
let store: WorkspaceStore;
const live = new Map<string, LiveThread>();
let quitting = false;

function createWindow(): void {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 800,
    minHeight: 480,
    title: "Roku",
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

function sendToRenderer(channel: string, payload: unknown): void {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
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

/** The model and sandbox for a project, or why the agent can't run there. */
function runtime(projectId: string) {
  const project = store.project(projectId);
  if (!project) throw new ProjectError("Project not found.");
  if (project.folders.length === 0) throw new ProjectError("This project has no folders. Edit it to add one.");
  const missing = project.folders.find((f) => !existsSync(f.path));
  if (missing) throw new ProjectError(`Folder not found: ${missing.path}. Edit the project to remove or replace it.`);
  const resolved = resolveModel(settings.model || undefined, settings.apiKeys());
  return { ...resolved, sandbox: new LocalSandbox({ mounts: project.folders }) };
}

function sessionInfo(): SessionInfo {
  const projectId = store.activeProjectId;
  const threadId = store.activeThreadId;
  const info: SessionInfo = {
    projectId,
    threadId,
    modelLabel: null,
    contextWindow: null,
    sandbox: null,
    error: null,
    errorSource: null,
    events: threadId ? liveThread(threadId).events : [],
  };
  if (!projectId) return info;
  try {
    const { label, contextWindow, sandbox } = runtime(projectId);
    return { ...info, modelLabel: label, contextWindow, sandbox: sandbox.description };
  } catch (err) {
    return { ...info, error: (err as Error).message, errorSource: err instanceof ProjectError ? "project" : "settings" };
  }
}

function broadcastWorkspace(): void {
  sendToRenderer(IPC.workspaceChanged, workspace());
}

function broadcastSession(): void {
  sendToRenderer(IPC.sessionChanged, sessionInfo());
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
  }
  return t;
}

function ensureSession(threadId: string): Session {
  const t = liveThread(threadId);
  if (t.session) return t.session;
  const meta = store.thread(threadId);
  if (!meta) throw new Error("Thread not found.");
  const { model, sandbox } = runtime(meta.projectId);
  t.session = new Session({
    id: threadId,
    model,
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
  sendToRenderer(IPC.event, event);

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

function discardThread(id: string): void {
  live.get(id)?.session?.cancel();
  live.delete(id);
}

function validProjectInput(raw: unknown): ProjectInput {
  const input = raw as ProjectInput;
  if (typeof input?.name !== "string" || !Array.isArray(input.folders) || !input.folders.every((f) => typeof f === "string")) {
    throw new Error("Invalid project.");
  }
  if (input.folders.length === 0) throw new Error("Add at least one folder.");
  return input;
}

function registerIpc(): void {
  ipcMain.handle(IPC.getSettings, () => settings.toPublic());

  ipcMain.handle(IPC.updateSettings, (_e, update: SettingsUpdate) => {
    if (update.policy !== undefined) update.policy = ApprovalPolicy.parse(update.policy);
    settings.update(update);
    invalidateSessions();
    broadcastSession();
    return settings.toPublic();
  });

  ipcMain.handle(IPC.getWorkspace, () => workspace());

  ipcMain.handle(IPC.pickFolders, async () => {
    const result = await dialog.showOpenDialog(win!, {
      title: "Add folders",
      properties: ["openDirectory", "createDirectory", "multiSelections"],
      defaultPath: app.getPath("home"),
    });
    return result.canceled ? [] : result.filePaths;
  });

  ipcMain.handle(IPC.createProject, (_e, raw: unknown) => {
    const project = store.createProject(validProjectInput(raw));
    activate(project.id, null);
  });

  ipcMain.handle(IPC.updateProject, (_e, id: string, raw: unknown) => {
    if (store.updateProject(id, validProjectInput(raw))) invalidateSessions(id);
    broadcastWorkspace();
    if (store.activeProjectId === id) broadcastSession();
  });

  ipcMain.handle(IPC.deleteProject, (_e, id: string) => {
    const wasActive = store.activeProjectId === id;
    for (const threadId of store.deleteProject(id)) discardThread(threadId);
    if (wasActive) activate(store.activeProjectId, null);
    else broadcastWorkspace();
  });

  ipcMain.handle(IPC.newThread, (_e, projectId: string) => {
    if (!store.project(projectId)) throw new Error("Project not found.");
    activate(projectId, null);
  });

  ipcMain.handle(IPC.openThread, (_e, id: string) => {
    const meta = store.thread(id);
    if (!meta) throw new Error("Thread not found.");
    activate(meta.projectId, id);
  });

  ipcMain.handle(IPC.renameThread, (_e, id: string, title: string) => {
    const trimmed = String(title).trim();
    if (trimmed) store.updateThread(id, { title: trimmed });
    broadcastWorkspace();
  });

  ipcMain.handle(IPC.deleteThread, (_e, id: string) => {
    const meta = store.thread(id);
    if (!meta) return;
    const wasActive = store.activeThreadId === id;
    discardThread(id);
    store.deleteThread(id);
    if (wasActive) activate(meta.projectId, null);
    else broadcastWorkspace();
  });

  ipcMain.handle(IPC.getSession, () => sessionInfo());

  ipcMain.handle(IPC.send, (_e, raw: unknown) => {
    const msg = ClientMsg.parse(raw);
    let threadId = store.activeThreadId;
    if (!threadId) {
      // A blank thread becomes real with its first message.
      const projectId = store.activeProjectId;
      if (msg.type !== "session.message") return;
      if (!projectId) throw new Error("Create a project to start.");
      runtime(projectId);
      threadId = store.createThread(projectId, msg.text).id;
      activate(projectId, threadId);
    }
    const session = ensureSession(threadId);
    if (msg.type === "session.message" && session.running) throw new Error("The agent is still working.");
    // Turns can run for minutes, so don't hold the IPC call open; progress arrives as events.
    session.handle(msg).catch((err: Error) => console.error("Session error:", err));
  });
}

app.whenReady().then(() => {
  settings = new SettingsStore();
  store = new WorkspaceStore(settings.takeLegacyWorkspace());
  registerIpc();
  createWindow();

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
