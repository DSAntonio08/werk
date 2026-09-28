import { spawn } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

export interface ExecOptions {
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

export interface Sandbox {
  /** Absolute, symlink-resolved workspace root. */
  readonly root: string;
  /** Human-readable description of the isolation in effect. */
  readonly description: string;
  /** Resolves a workspace-relative path, throwing if it escapes the root. */
  resolve(relPath: string): string;
  readFile(relPath: string): Promise<string>;
  writeFile(relPath: string, data: string): Promise<void>;
  exec(command: string, opts?: ExecOptions): Promise<ExecResult>;
}

export type IsolationMode = "auto" | "seatbelt" | "none";

export interface LocalSandboxOptions {
  root: string;
  isolation?: IsolationMode;
  allowNetwork?: boolean;
  maxOutputBytes?: number;
}

const DEFAULT_TIMEOUT_MS = 120_000;
const DEFAULT_MAX_OUTPUT = 64 * 1024;
const SEATBELT_BIN = "/usr/bin/sandbox-exec";

export class LocalSandbox implements Sandbox {
  readonly root: string;
  readonly description: string;
  private readonly useSeatbelt: boolean;
  private readonly allowNetwork: boolean;
  private readonly maxOutputBytes: number;

  constructor(opts: LocalSandboxOptions) {
    this.root = realpathSync(path.resolve(opts.root));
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

  resolve(relPath: string): string {
    const abs = path.resolve(this.root, relPath);
    // Resolve symlinks on the deepest existing ancestor so links can't point outside the root.
    let existing = abs;
    while (!existsSync(existing)) existing = path.dirname(existing);
    const real = path.join(realpathSync(existing), path.relative(existing, abs));
    if (real !== this.root && !real.startsWith(this.root + path.sep)) {
      throw new Error(`Path is outside the workspace: ${relPath}`);
    }
    return real;
  }

  async readFile(relPath: string): Promise<string> {
    return readFile(this.resolve(relPath), "utf8");
  }

  async writeFile(relPath: string, data: string): Promise<void> {
    const abs = this.resolve(relPath);
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, data, "utf8");
  }

  exec(command: string, opts: ExecOptions = {}): Promise<ExecResult> {
    const [file, args] = this.buildCommand(command);
    const child = spawn(file, args, {
      cwd: this.root,
      env: process.env,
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
    const writable = [this.root, realpathSync(tmpdir()), "/private/tmp", "/private/var/folders"];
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
        : ["(deny network*)", '(allow network* (local unix-socket))', '(allow network* (remote unix-socket))']),
    ].join("\n");
  }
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
