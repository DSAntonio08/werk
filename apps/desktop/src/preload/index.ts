import { contextBridge, type IpcRendererEvent, ipcRenderer } from "electron";
import { IPC, type RokuraApi } from "../shared/api";

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_e: IpcRendererEvent, payload: T) => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: RokuraApi = {
  platform: process.platform,
  getSettings: () => ipcRenderer.invoke(IPC.getSettings),
  updateSettings: (update) => ipcRenderer.invoke(IPC.updateSettings, update),
  getProviders: () => ipcRenderer.invoke(IPC.getProviders),
  addCredential: (input) => ipcRenderer.invoke(IPC.addCredential, input),
  updateCredential: (id, update) => ipcRenderer.invoke(IPC.updateCredential, id, update),
  removeCredential: (id) => ipcRenderer.invoke(IPC.removeCredential, id),
  getCatalog: () => ipcRenderer.invoke(IPC.getCatalog),
  addModels: (inputs) => ipcRenderer.invoke(IPC.addModels, inputs),
  updateModel: (id, update) => ipcRenderer.invoke(IPC.updateModel, id, update),
  removeModel: (id) => ipcRenderer.invoke(IPC.removeModel, id),
  selectModel: (id) => ipcRenderer.invoke(IPC.selectModel, id),
  getWorkspace: () => ipcRenderer.invoke(IPC.getWorkspace),
  pickFolders: () => ipcRenderer.invoke(IPC.pickFolders),
  createProject: (input) => ipcRenderer.invoke(IPC.createProject, input),
  updateProject: (id, input) => ipcRenderer.invoke(IPC.updateProject, id, input),
  deleteProject: (id) => ipcRenderer.invoke(IPC.deleteProject, id),
  newThread: (projectId) => ipcRenderer.invoke(IPC.newThread, projectId),
  openThread: (id) => ipcRenderer.invoke(IPC.openThread, id),
  renameThread: (id, title) => ipcRenderer.invoke(IPC.renameThread, id, title),
  deleteThread: (id) => ipcRenderer.invoke(IPC.deleteThread, id),
  getSession: () => ipcRenderer.invoke(IPC.getSession),
  send: (msg) => ipcRenderer.invoke(IPC.send, msg),
  onEvent: (listener) => subscribe(IPC.event, listener),
  onSessionChanged: (listener) => subscribe(IPC.sessionChanged, listener),
  onWorkspaceChanged: (listener) => subscribe(IPC.workspaceChanged, listener),
};

contextBridge.exposeInMainWorld("rokura", api);
