import type { AdapterId, ApprovalPolicy, CoreEvent } from "@rokura/protocol";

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
  adapter: AdapterId;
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
export interface ProviderSummary {
  id: string;
  name: string;
  adapter: AdapterId;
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
  adapter: AdapterId;
  baseURL?: string;
  hasKey: boolean;
  /** How many models use it. */
  modelCount: number;
}

export interface AppSettings {
  policy: ApprovalPolicy;
  credentials: CredentialSummary[];
  models: ModelSummary[];
  /** The model new threads start with: whichever was picked last. */
  defaultModelId: string | null;
}

/** A model in the catalog that can be enabled. */
export interface CatalogModelSummary {
  id: string;
  name: string;
  contextWindow: number;
  reasoning: ModelReasoning | null;
  /** USD per million tokens. */
  cost?: { input: number; output: number };
  releaseDate: string;
}

export interface CatalogProviderSummary {
  id: string;
  name: string;
  models: CatalogModelSummary[];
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
