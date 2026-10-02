import { spawn } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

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
  allowNetwork?: boolean;
  maxOutputBytes?: number;
}

const DEFAULT_TIMEOUT_MS = 120_000;
const DEFAULT_MAX_OUTPUT = 64 * 1024;
const SEATBELT_BIN = "/usr/bin/sandbox-exec";

export class LocalSandbox implements Sandbox {
  readonly mounts: readonly Mount[];
  readonly description: string;
  private readonly useSeatbelt: boolean;
  private readonly allowNetwork: boolean;
  private readonly maxOutputBytes: number;

  constructor(opts: LocalSandboxOptions) {
    const mounts =
      opts.mounts ?? (opts.root ? [{ name: path.basename(path.resolve(opts.root)), path: opts.root }] : []);
    if (mounts.length === 0) throw new Error("A sandbox needs at least one folder");
    const names = new Set<string>();
    this.mounts = mounts.map(({ name, path: dir }) => {
      if (!name || name === "." || name === ".." || /[\\/]/.test(name))
        throw new Error(`Invalid folder name: "${name}"`);
      if (names.has(name)) throw new Error(`Duplicate folder name: "${name}"`);
      names.add(name);
      return { name, path: realpathSync(path.resolve(dir)) };
    });
    this.allowNetwork = opts.allowNetwork ?? false;
    this.maxOutputBytes = opts.maxOutputBytes ?? DEFAULT_MAX_OUTPUT;

    const isolation = opts.isolation ?? "auto";
    const seatbeltAvailable = process.platform === "darwin" && existsSync(SEATBELT_BIN);
    if (isolation === "seatbelt" && !seatbeltAvailable) {
      throw new Error("Seatbelt isolation requested but sandbox-exec is not available");
    }
    this.useSeatbelt = isolation !== "none" && seatbeltAvailable;
    this.description = this.useSeatbelt
      ? `macOS seatbelt: writes limited to workspace and temp dirs, network ${this.allowNetwork ? "allowed" : "blocked"}`
      : "no OS isolation: commands run with your user's full permissions";
  }

  resolve(workspacePath: string): string {
    if (this.mounts.length > 1 && isRootPath(workspacePath)) {
      throw new Error(`The workspace root only holds folders. Start the path with one of: ${this.folderList()}`);
    }
    return this.locateOne(workspacePath).abs;
  }

  locate(workspacePath: string): Location[] {
    if (this.mounts.length > 1 && isRootPath(workspacePath))
      return this.mounts.map((mount) => ({ mount, abs: mount.path }));
    return [this.locateOne(workspacePath)];
  }

  async readFile(workspacePath: string): Promise<string> {
    return readFile(this.resolve(workspacePath), "utf8");
  }

  async writeFile(workspacePath: string, data: string): Promise<void> {
    const abs = this.resolve(workspacePath);
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, data, "utf8");
  }

  private locateOne(workspacePath: string): Location {
    let abs: string;
    let candidates: readonly Mount[];
    if (this.mounts.length === 1) {
      candidates = this.mounts;
      abs = path.resolve(this.mounts[0]!.path, workspacePath);
    } else if (path.isAbsolute(workspacePath)) {
      candidates = this.mounts;
      abs = path.resolve(workspacePath);
    } else {
      const norm = path.normalize(workspacePath);
      const cut = norm.indexOf(path.sep);
      const head = cut === -1 ? norm : norm.slice(0, cut);
      const mount = this.mounts.find((m) => m.name === head);
      if (head === "..") throw new Error(`Path is outside the workspace: ${workspacePath}`);
      if (!mount) throw new Error(`Path must start with a workspace folder (${this.folderList()}): ${workspacePath}`);
      candidates = [mount];
      abs = path.resolve(mount.path, cut === -1 ? "." : norm.slice(cut + 1));
    }
    // Resolve symlinks on the deepest existing ancestor so links can't point outside the mount.
    let existing = abs;
    while (!existsSync(existing)) existing = path.dirname(existing);
    const real = path.join(realpathSync(existing), path.relative(existing, abs));
    const mount = candidates.find((m) => real === m.path || real.startsWith(m.path + path.sep));
    if (!mount) throw new Error(`Path is outside the workspace: ${workspacePath}`);
    return { mount, abs: real };
  }

  private folderList(): string {
    return this.mounts.map((m) => `${m.name}/`).join(", ");
  }

  exec(command: string, opts: ExecOptions = {}): Promise<ExecResult> {
    const [file, args] = this.buildCommand(command);
    const child = spawn(file, args, {
      cwd: opts.cwd === undefined ? this.mounts[0]!.path : this.resolve(opts.cwd),
      env: commandEnv(process.env),
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
    });

    const output = new CappedBuffer(this.maxOutputBytes);
    let timedOut = false;

    const kill = () => {
      if (child.exitCode !== null) return;
      if (process.platform !== "win32" && child.pid) {
        try {
          process.kill(-child.pid, "SIGKILL");
          return;
        } catch {}
      }
      child.kill("SIGKILL");
    };
    const timer = setTimeout(() => {
      timedOut = true;
      kill();
    }, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    opts.signal?.addEventListener("abort", kill, { once: true });

    const onData = (buf: Buffer) => {
      const text = buf.toString("utf8");
      output.append(text);
      opts.onChunk?.(text);
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);

    return new Promise((resolve, reject) => {
      child.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        opts.signal?.removeEventListener("abort", kill);
        resolve({ exitCode: code, output: output.toString(), timedOut, truncated: output.truncated });
      });
    });
  }

  private buildCommand(command: string): [string, string[]] {
    if (process.platform === "win32") {
      return [process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", command]];
    }
    const shell = process.env.SHELL && existsSync(process.env.SHELL) ? process.env.SHELL : "/bin/sh";
    if (!this.useSeatbelt) return [shell, ["-c", command]];
    return [SEATBELT_BIN, ["-p", this.seatbeltProfile(), shell, "-c", command]];
  }

  private seatbeltProfile(): string {
    const writable = [
      ...this.mounts.map((m) => m.path),
      realpathSync(tmpdir()),
      "/private/tmp",
      "/private/var/folders",
    ];
    const home = process.env.HOME;
    // Package managers and build tools write to these caches.
    if (home) {
      for (const dir of [".cache", ".npm", "Library/Caches", ".cargo/registry", ".local/share/pnpm"]) {
        const p = path.join(home, dir);
        if (existsSync(p)) writable.push(realpathSync(p));
      }
    }
    const quote = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
    return [
      "(version 1)",
      "(allow default)",
      "(deny file-write*)",
      `(allow file-write* ${writable.map((p) => `(subpath ${quote(p)})`).join(" ")})`,
      '(allow file-write* (regex #"^/dev/"))',
      ...(this.allowNetwork
        ? []
        : ["(deny network*)", "(allow network* (local unix-socket))", "(allow network* (remote unix-socket))"]),
    ].join("\n");
  }
}

/** Model API keys (ANTHROPIC_API_KEY, OPENAI_API_KEY, …) are for Rokura, not for the commands the agent runs. */
const MODEL_KEY = /_API_KEY$/i;

export function commandEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !MODEL_KEY.test(name)));
}

function isRootPath(p: string): boolean {
  const norm = path.normalize(p);
  return norm === "." || norm === "./" || norm === "";
}

/** Keeps the head and tail of a long stream, dropping the middle. */
class CappedBuffer {
  private head = "";
  private tail = "";
  private dropped = 0;

  constructor(private readonly max: number) {}

  get truncated(): boolean {
    return this.dropped > 0;
  }

  append(text: string): void {
    const half = Math.floor(this.max / 2);
    if (this.head.length < half) {
      const take = text.slice(0, half - this.head.length);
      this.head += take;
      text = text.slice(take.length);
    }
    if (!text) return;
    this.tail += text;
    if (this.tail.length > half) {
      this.dropped += this.tail.length - half;
      this.tail = this.tail.slice(-half);
    }
  }

  toString(): string {
    if (!this.dropped) return this.head + this.tail;
    return `${this.head}\n\n[... ${this.dropped} characters omitted ...]\n\n${this.tail}`;
  }
}
