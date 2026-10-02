import type { ApprovalPolicy, ClientMsg, CoreEvent } from "@rokura/protocol";

export type AdapterKind = "anthropic" | "openai" | "openai-compatible";

/** How a model exposes reasoning, reduced to ordered levels (lowest first). */
export interface ModelReasoning {
  via: "effort" | "budget" | "toggle";
  levels: string[];
}

/** `credential`: the model's credential holds a key. `env`: from an environment variable. */
export type ModelKeySource = "credential" | "env" | "missing";

/** A model the user has enabled, as the UI sees it. Never contains a key. */
export interface ModelSummary {
  id: string;
  name: string;
  providerId: string;
  providerName: string;
  modelId: string;
  source: "catalog" | "custom";
  adapter: AdapterKind;
  baseURL?: string;
  contextWindow: number;
  reasoning: ModelReasoning | null;
  /** The chosen level, or null when the model has no reasoning control. */
  effort: string | null;
  /** The credential this model connects with, or null when none is chosen. */
  credentialId: string | null;
  /** Where this model's key comes from right now. */
  keySource: ModelKeySource;
}

/** A provider Rokura can connect to, for creating credentials. */
export interface ProviderInfo {
  id: string;
  name: string;
  adapter: AdapterKind;
  baseURL?: string;
  envKey?: string;
}

/** A saved key and endpoint that any number of models can point to. Never contains the key itself. */
export interface CredentialSummary {
  id: string;
  name: string;
  /** The catalog provider it was created for, or "custom". */
  providerId: string;
  providerName: string;
  adapter: AdapterKind;
  baseURL?: string;
  hasKey: boolean;
  /** How many models use it. */
  modelCount: number;
}

export interface CredentialInput {
  name: string;
  providerId: string;
  /** Only used when `providerId` is "custom". */
  adapter?: AdapterKind;
  baseURL?: string;
  apiKey: string;
}

export interface CredentialUpdate {
  name?: string;
  baseURL?: string;
  /** A non-empty string replaces the key. */
  apiKey?: string;
}

export interface AppSettings {
  policy: ApprovalPolicy;
  credentials: CredentialSummary[];
  models: ModelSummary[];
  /** The model new threads start with: whichever was picked last. */
  defaultModelId: string | null;
}

export interface SettingsUpdate {
  policy?: ApprovalPolicy;
  defaultModelId?: string;
}

/** A model in the catalog that can be enabled. */
export interface CatalogModelInfo {
  id: string;
  name: string;
  contextWindow: number;
  reasoning: ModelReasoning | null;
  /** USD per million tokens. */
  cost?: { input: number; output: number };
  releaseDate: string;
}

export interface CatalogProviderInfo {
  id: string;
  name: string;
  models: CatalogModelInfo[];
}

export type AddModelInput =
  | { kind: "catalog"; providerId: string; modelId: string; credentialId?: string }
  | {
      kind: "custom";
      name: string;
      modelId: string;
      /** Required: the credential supplies the key, endpoint and API type. */
      credentialId?: string;
      contextWindow: number;
      /** Levels the model accepts, lowest first; empty for none. */
      reasoning: string[] | "toggle";
    };

export interface ModelUpdate {
  effort?: string;
  /** The credential to connect with; null disconnects it. */
  credentialId?: string | null;
}

interface ArtifactBase {
  id: string;
  /** Unique within the project; how the agent refers to it, e.g. "api" in "api/src/index.ts". */
  name: string;
  /** Why the agent can't use it right now, e.g. a folder that was moved. */
  problem: string | null;
}

/** A local folder the agent can read and change. */
export interface FolderArtifact extends ArtifactBase {
  kind: "folder";
  path: string;
}

/** Something a project gives the agent to work with. Each kind decides how it reaches the agent. */
export type Artifact = FolderArtifact;
export type ArtifactKind = Artifact["kind"];

/** A new or kept artifact; `id` keeps an existing artifact's identity and name. */
export type ArtifactInput = { id?: string; kind: "folder"; path: string };

export interface Project {
  id: string;
  name: string;
  /** In order; the first folder is where shell commands run by default. */
  artifacts: Artifact[];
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
  artifacts: ArtifactInput[];
}

/** The agent context for the active project and thread. */
export interface SessionInfo {
  projectId: string | null;
  threadId: string | null;
  modelLabel: string | null;
  /** The model this thread runs on, matching `ModelSummary.id`. */
  modelId: string | null;
  /** The model's context window in tokens. */
  contextWindow: number | null;
  sandbox: string | null;
  /** Why the agent can't run, e.g. a missing API key or artifact. */
  error: string | null;
  /** Where the fix for `error` lives. */
  errorSource: "project" | "settings" | null;
  /** The thread's events so far, for rebuilding its transcript. */
  events: CoreEvent[];
}

/** The API the preload script exposes to the renderer as `window.rokura`. */
export interface RokuraApi {
  platform: string;
  getSettings(): Promise<AppSettings>;
  updateSettings(update: SettingsUpdate): Promise<AppSettings>;
  getCatalog(): Promise<CatalogProviderInfo[]>;
  getProviders(): Promise<ProviderInfo[]>;
  addCredential(input: CredentialInput): Promise<AppSettings>;
  updateCredential(id: string, update: CredentialUpdate): Promise<AppSettings>;
  removeCredential(id: string): Promise<AppSettings>;
  addModels(inputs: AddModelInput[]): Promise<AppSettings>;
  updateModel(id: string, update: ModelUpdate): Promise<AppSettings>;
  removeModel(id: string): Promise<AppSettings>;
  /** Runs the open thread on this model, and makes it the default for new threads. */
  selectModel(id: string): Promise<AppSettings>;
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
  getCatalog: "models:catalog",
  getProviders: "credentials:providers",
  addCredential: "credentials:add",
  updateCredential: "credentials:update",
  removeCredential: "credentials:remove",
  addModels: "models:add",
  updateModel: "models:update",
  removeModel: "models:remove",
  selectModel: "models:select",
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
