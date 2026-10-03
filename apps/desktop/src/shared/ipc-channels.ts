/**
 * Channel names for the renderer <-> main contract in `ipc.ts`. Kept apart from the schemas
 * because the sandboxed preload imports this module and must stay small and dependency-free.
 */
export const invokeChannels = {
  getSettings: "settings:get",
  updateSettings: "settings:update",
  getCatalog: "catalog:list",
  getProviders: "provider:list",
  addCredential: "credential:add",
  updateCredential: "credential:update",
  removeCredential: "credential:remove",
  addModels: "model:add",
  updateModel: "model:update",
  removeModel: "model:remove",
  selectModel: "model:select",
  getWorkspace: "workspace:get",
  pickFolders: "dialog:pick-folders",
  createProject: "project:create",
  updateProject: "project:update",
  deleteProject: "project:delete",
  newThread: "thread:new",
  openThread: "thread:open",
  renameThread: "thread:rename",
  deleteThread: "thread:delete",
  getSession: "session:get",
  send: "session:send",
  mcp: "mcp:request",
} as const;

/** Messages main pushes to the renderer; the preload exposes each as `on<Name>`. */
export const pushChannels = {
  event: "session:event",
  sessionChanged: "session:changed",
  workspaceChanged: "workspace:changed",
  mcpChanged: "mcp:changed",
} as const;
