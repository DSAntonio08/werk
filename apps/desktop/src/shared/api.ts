import type { ApprovalPolicy, ClientMsg, CoreEvent } from "@roku/protocol";

export interface AppSettings {
  /** Model spec such as "anthropic:claude-sonnet-5-5"; empty picks a default from the available keys. */
  model: string;
  policy: ApprovalPolicy;
  hasAnthropicKey: boolean;
  hasOpenaiKey: boolean;
}

export interface SettingsUpdate {
  model?: string;
  policy?: ApprovalPolicy;
  /** A string sets the key, an empty string clears it, undefined leaves it unchanged. */
  anthropicKey?: string;
  openaiKey?: string;
}

export interface ProjectFolder {
  /** How the agent addresses this folder when the project has several, e.g. "api" in "api/src/index.ts". */
  name: string;
  path: string;
  missing: boolean;
}

export interface Project {
  id: string;
  name: string;
  folders: ProjectFolder[];
  createdAt: number;
}

export type ThreadStatus = "idle" | "running" | "waiting";

export interface ThreadSummary {
  id: string;
  projectId: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  status: ThreadStatus;
}

export interface Workspace {
  projects: Project[];
  threads: ThreadSummary[];
  activeProjectId: string | null;
  /** Null while a project is selected but its next thread hasn't started yet. */
  activeThreadId: string | null;
}

export interface ProjectInput {
  name: string;
  /** Absolute folder paths, in order; the first is where shell commands run by default. */
  folders: string[];
}

/** The agent context for the active project and thread. */
export interface SessionInfo {
  projectId: string | null;
  threadId: string | null;
  modelLabel: string | null;
  /** The model's context window in tokens. */
  contextWindow: number | null;
  sandbox: string | null;
  /** Why the agent can't run, e.g. a missing API key or folder. */
  error: string | null;
  /** Where the fix for `error` lives. */
  errorSource: "project" | "settings" | null;
  /** The thread's events so far, for rebuilding its transcript. */
  events: CoreEvent[];
}

/** The API the preload script exposes to the renderer as `window.roku`. */
export interface RokuApi {
  platform: string;
  getSettings(): Promise<AppSettings>;
  updateSettings(update: SettingsUpdate): Promise<AppSettings>;
  getWorkspace(): Promise<Workspace>;
  pickFolders(): Promise<string[]>;
  createProject(input: ProjectInput): Promise<void>;
  updateProject(id: string, input: ProjectInput): Promise<void>;
  deleteProject(id: string): Promise<void>;
  /** Selects the project with a blank thread; the thread is created when its first message is sent. */
  newThread(projectId: string): Promise<void>;
  openThread(id: string): Promise<void>;
  renameThread(id: string, title: string): Promise<void>;
  deleteThread(id: string): Promise<void>;
  getSession(): Promise<SessionInfo>;
  send(msg: ClientMsg): Promise<void>;
  onEvent(listener: (event: CoreEvent) => void): () => void;
  onSessionChanged(listener: (info: SessionInfo) => void): () => void;
  onWorkspaceChanged(listener: (workspace: Workspace) => void): () => void;
}

export const IPC = {
  getSettings: "settings:get",
  updateSettings: "settings:update",
  getWorkspace: "workspace:get",
  workspaceChanged: "workspace:changed",
  pickFolders: "folders:pick",
  createProject: "project:create",
  updateProject: "project:update",
  deleteProject: "project:delete",
  newThread: "thread:new",
  openThread: "thread:open",
  renameThread: "thread:rename",
  deleteThread: "thread:delete",
  getSession: "session:get",
  send: "session:send",
  event: "session:event",
  sessionChanged: "session:changed",
} as const;
