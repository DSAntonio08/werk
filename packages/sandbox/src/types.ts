export interface ExecOptions {
  /** Workspace path to run in; defaults to the first mount. */
  cwd?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  onChunk?: (chunk: string) => void;
}

export interface ExecResult {
  exitCode: number | null;
  output: string;
  timedOut: boolean;
  truncated: boolean;
}

/** A folder the agent can work in. */
export interface Mount {
  /** First path segment that addresses this folder when the workspace has several. */
  readonly name: string;
  /** Absolute, symlink-resolved folder path. */
  readonly path: string;
}

export interface Location {
  mount: Mount;
  /** Absolute, symlink-resolved path inside the mount. */
  abs: string;
}

/**
 * The folders an agent may read and write. With one mount, workspace paths are relative to it.
 * With several, they start with a mount name ("api/src/index.ts"), as if the folders sat side by side.
 */
export interface Sandbox {
  readonly mounts: readonly Mount[];
  /** Human-readable description of the isolation in effect. */
  readonly description: string;
  /** Resolves a workspace path to an absolute one, throwing if it falls outside every mount. */
  resolve(workspacePath: string): string;
  /** Like `resolve`, except the root of a multi-folder workspace expands to every mount. */
  locate(workspacePath: string): Location[];
  readFile(workspacePath: string): Promise<string>;
  writeFile(workspacePath: string, data: string): Promise<void>;
  exec(command: string, opts?: ExecOptions): Promise<ExecResult>;
}

export type IsolationMode = "auto" | "seatbelt" | "none";

export interface LocalSandboxOptions {
  /** A single folder. Ignored when `mounts` is given. */
  root?: string;
  mounts?: { name: string; path: string }[];
  isolation?: IsolationMode;
  /** `true` is `"full"`, `false` is `"off"`. `"git"` allows only SSH, HTTP(S) and git ports (and DNS). */
  allowNetwork?: boolean | "off" | "git" | "full";
  maxOutputBytes?: number;
}
