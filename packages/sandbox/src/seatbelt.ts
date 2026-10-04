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
  network: NetworkMode,
): string[] {
  return ["-p", seatbeltProfile(mounts, network), shell, "-c", command];
}

export type NetworkMode = "off" | "git" | "full";

/** Seatbelt can't filter by hostname, so "git" limits outbound connections by port instead. */
const GIT_PORTS = [22, 80, 443, 9418];

function networkRules(network: NetworkMode): string[] {
  if (network === "full") return [];
  const rules = ["(deny network*)", "(allow network* (local unix-socket))", "(allow network* (remote unix-socket))"];
  if (network === "git") {
    rules.push('(allow network-outbound (remote udp "*:53"))');
    for (const port of GIT_PORTS) rules.push(`(allow network-outbound (remote tcp "*:${port}"))`);
  }
  return rules;
}

function seatbeltProfile(mounts: readonly Mount[], network: NetworkMode): string {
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
    ...networkRules(network),
  ].join("\n");
}
