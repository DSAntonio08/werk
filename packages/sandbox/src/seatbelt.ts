import { existsSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Mount } from "./types.ts";

export const SEATBELT_BIN = "/usr/bin/sandbox-exec";

export function seatbeltAvailable(): boolean {
  return process.platform === "darwin" && existsSync(SEATBELT_BIN);
}

/** Arguments for `sandbox-exec` that run `shell -c command` under a write-limited profile. */
export function seatbeltArgs(
  shell: string,
  command: string,
  mounts: readonly Mount[],
  allowNetwork: boolean,
): string[] {
  return ["-p", seatbeltProfile(mounts, allowNetwork), shell, "-c", command];
}

function seatbeltProfile(mounts: readonly Mount[], allowNetwork: boolean): string {
  const writable = [...mounts.map((m) => m.path), realpathSync(tmpdir()), "/private/tmp", "/private/var/folders"];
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
    ...(allowNetwork
      ? []
      : ["(deny network*)", "(allow network* (local unix-socket))", "(allow network* (remote unix-socket))"]),
  ].join("\n");
}
