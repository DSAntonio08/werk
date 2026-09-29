import { join } from "node:path";
import { resolveModel, Session } from "@roku/core";
import { ApprovalPolicy, ClientMsg, type CoreEvent } from "@roku/protocol";
import { LocalSandbox } from "@roku/sandbox";
import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { IPC, type SessionInfo, type SettingsUpdate } from "../shared/api";
import { SettingsStore } from "./settings";

let win: BrowserWindow | null = null;
let settings: SettingsStore;
let session: Session | null = null;
let sessionInfo: SessionInfo = { sessionId: null, modelLabel: null, contextWindow: null, sandbox: null, error: null };

function createWindow(): void {
  win = new BrowserWindow({
    width: 1100,
    height: 800,
    minWidth: 640,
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

/** Replaces the current session with a fresh one for the current workspace and settings. */
function restartSession(): SessionInfo {
  session?.cancel();
  session = null;

  const workspace = settings.workspace;
  if (!workspace) {
    sessionInfo = { sessionId: null, modelLabel: null, contextWindow: null, sandbox: null, error: null };
  } else {
    try {
      const { model, label, contextWindow } = resolveModel(settings.model || undefined, settings.apiKeys());
      const sandbox = new LocalSandbox({ root: workspace });
      session = new Session({
        model,
        sandbox,
        policy: settings.policy,
        onEvent: (event: CoreEvent) => sendToRenderer(IPC.event, event),
      });
      sessionInfo = { sessionId: session.id, modelLabel: label, contextWindow, sandbox: sandbox.description, error: null };
    } catch (err) {
      sessionInfo = { sessionId: null, modelLabel: null, contextWindow: null, sandbox: null, error: (err as Error).message };
    }
  }
  sendToRenderer(IPC.sessionChanged, sessionInfo);
  return sessionInfo;
}

function registerIpc(): void {
  ipcMain.handle(IPC.getSettings, () => settings.toPublic());

  ipcMain.handle(IPC.updateSettings, (_e, update: SettingsUpdate) => {
    if (update.policy !== undefined) update.policy = ApprovalPolicy.parse(update.policy);
    settings.update(update);
    restartSession();
    return settings.toPublic();
  });

  ipcMain.handle(IPC.chooseWorkspace, async () => {
    const result = await dialog.showOpenDialog(win!, {
      title: "Open workspace",
      properties: ["openDirectory", "createDirectory"],
      defaultPath: settings.workspace ?? app.getPath("home"),
    });
    const dir = result.filePaths[0];
    if (!result.canceled && dir) {
      settings.setWorkspace(dir);
      restartSession();
    }
    return settings.toPublic();
  });

  ipcMain.handle(IPC.getSession, () => sessionInfo);
  ipcMain.handle(IPC.newSession, () => restartSession());

  ipcMain.handle(IPC.send, (_e, raw: unknown) => {
    if (!session) throw new Error(sessionInfo.error ?? "Open a folder to start.");
    const msg = ClientMsg.parse(raw);
    if (msg.type === "session.message" && session.running) throw new Error("The agent is still working.");
    // Turns can run for minutes, so don't hold the IPC call open; progress arrives as events.
    session.handle(msg).catch((err: Error) => console.error("Session error:", err));
  });
}

app.whenReady().then(() => {
  settings = new SettingsStore();
  registerIpc();
  createWindow();
  restartSession();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  session?.cancel();
  if (process.platform !== "darwin") app.quit();
});
