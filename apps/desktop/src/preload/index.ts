import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import { IPC, type RokuApi } from "../shared/api";

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_e: IpcRendererEvent, payload: T) => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: RokuApi = {
  platform: process.platform,
  getSettings: () => ipcRenderer.invoke(IPC.getSettings),
  updateSettings: (update) => ipcRenderer.invoke(IPC.updateSettings, update),
  chooseWorkspace: () => ipcRenderer.invoke(IPC.chooseWorkspace),
  getSession: () => ipcRenderer.invoke(IPC.getSession),
  newSession: () => ipcRenderer.invoke(IPC.newSession),
  send: (msg) => ipcRenderer.invoke(IPC.send, msg),
  onEvent: (listener) => subscribe(IPC.event, listener),
  onSessionChanged: (listener) => subscribe(IPC.sessionChanged, listener),
};

contextBridge.exposeInMainWorld("roku", api);
