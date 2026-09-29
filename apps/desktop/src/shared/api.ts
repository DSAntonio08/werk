import type { ApprovalPolicy, ClientMsg, CoreEvent } from "@roku/protocol";

export interface AppSettings {
  workspace: string | null;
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

export interface SessionInfo {
  sessionId: string | null;
  modelLabel: string | null;
  /** The model's context window in tokens. */
  contextWindow: number | null;
  sandbox: string | null;
  /** Why no session could be started, e.g. a missing API key. */
  error: string | null;
}

/** The API the preload script exposes to the renderer as `window.roku`. */
export interface RokuApi {
  platform: string;
  getSettings(): Promise<AppSettings>;
  updateSettings(update: SettingsUpdate): Promise<AppSettings>;
  chooseWorkspace(): Promise<AppSettings>;
  getSession(): Promise<SessionInfo>;
  newSession(): Promise<SessionInfo>;
  send(msg: ClientMsg): Promise<void>;
  onEvent(listener: (event: CoreEvent) => void): () => void;
  onSessionChanged(listener: (info: SessionInfo) => void): () => void;
}

export const IPC = {
  getSettings: "settings:get",
  updateSettings: "settings:update",
  chooseWorkspace: "workspace:choose",
  getSession: "session:get",
  newSession: "session:new",
  send: "session:send",
  event: "session:event",
  sessionChanged: "session:changed",
} as const;
