import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { basename, isAbsolute, resolve } from "node:path";
import type { Artifact, ArtifactInput } from "../shared/api";

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** An artifact as saved; `problem` is worked out when it's read. */
export type StoredArtifact = DistributiveOmit<Artifact, "problem">;

/** Validates artifact inputs from the renderer. */
export function parseArtifactInputs(raw: unknown): ArtifactInput[] {
  if (!Array.isArray(raw)) throw new Error("Invalid artifacts.");
  return raw.map((a: unknown): ArtifactInput => {
    const input = a as Partial<ArtifactInput>;
    if (input?.id !== undefined && typeof input.id !== "string") throw new Error("Invalid artifact.");
    switch (input?.kind) {
      case "folder":
        if (typeof input.path !== "string" || !isAbsolute(input.path))
          throw new Error("A folder needs an absolute path.");
        return { id: input.id, kind: "folder", path: input.path };
      default:
        throw new Error(`Unknown artifact kind: ${String(input?.kind)}`);
    }
  });
}

/**
 * Turns inputs into stored artifacts. Duplicates are dropped, existing artifacts keep their id
 * and name, and new ones get a name that's unique across every kind in the project.
 */
export function normalizeArtifacts(inputs: ArtifactInput[], existing: readonly StoredArtifact[]): StoredArtifact[] {
  const keyOf = (a: ArtifactInput | StoredArtifact) => `${a.kind}:${resolve(a.path)}`;
  const byId = new Map(existing.map((a) => [a.id, a]));
  const byKey = new Map(existing.map((a) => [keyOf(a), a]));

  const seen = new Set<string>();
  const kept: (StoredArtifact | null)[] = [];
  const fresh: { index: number; input: ArtifactInput }[] = [];
  for (const input of inputs) {
    const key = keyOf(input);
    if (seen.has(key)) continue;
    seen.add(key);
    const match =
      (input.id && byId.get(input.id)?.kind === input.kind ? byId.get(input.id) : undefined) ?? byKey.get(key);
    if (match) {
      kept.push({ ...match, path: resolve(input.path) });
    } else {
      fresh.push({ index: kept.length, input });
      kept.push(null);
    }
  }

  const used = new Set(kept.flatMap((a) => (a ? [a.name] : [])));
  for (const { index, input } of fresh) {
    const base = defaultName(input);
    let name = base;
    for (let i = 2; used.has(name); i++) name = `${base}-${i}`;
    used.add(name);
    kept[index] = { id: randomUUID(), kind: input.kind, name, path: resolve(input.path) };
  }
  return kept as StoredArtifact[];
}

function defaultName(input: ArtifactInput): string {
  switch (input.kind) {
    case "folder":
      return basename(resolve(input.path)).replace(/[\\/]/g, "") || "folder";
  }
}

export function artifactProblem(a: StoredArtifact): string | null {
  switch (a.kind) {
    case "folder":
      return existsSync(a.path) ? null : `Folder not found: ${a.path}`;
  }
}

export function toPublicArtifact(a: StoredArtifact): Artifact {
  return { ...a, problem: artifactProblem(a) };
}

/** The sandbox folders a project's artifacts provide. */
export function sandboxMounts(artifacts: readonly StoredArtifact[]): { name: string; path: string }[] {
  return artifacts.flatMap((a) => {
    switch (a.kind) {
      case "folder":
        return [{ name: a.name, path: a.path }];
      default:
        return [];
    }
  });
}

/** Projects saved before artifacts listed `folders`; returns their artifacts, or null if already migrated. */
export function migrateLegacyFolders(project: {
  folders?: { name: string; path: string }[];
  artifacts?: StoredArtifact[];
}): StoredArtifact[] | null {
  if (project.artifacts) return null;
  return (project.folders ?? []).map((f) => ({ id: randomUUID(), kind: "folder", name: f.name, path: f.path }));
}
