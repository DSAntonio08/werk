import { AdapterId, ApprovalPolicy } from "@rokura/protocol";
import { z } from "zod";

/**
 * What the renderer may send. The renderer shows untrusted content (agent output),
 * so every call is checked for shape and size in the main process rather than trusted.
 * This module is also bundled into the sandboxed preload, so it can't use Node built-ins.
 */

export const Id = z.string().min(1).max(200);
const text = (max: number) => z.string().max(max);
const apiKey = text(4096);
const url = text(2048);

const isAbsolutePath = (p: string) => p.startsWith("/") || /^[A-Za-z]:[\\/]/.test(p) || p.startsWith("\\\\");

export const SettingsUpdate = z.strictObject({ policy: ApprovalPolicy.optional(), defaultModelId: Id.optional() });
export type SettingsUpdate = z.infer<typeof SettingsUpdate>;

export const CredentialInput = z.strictObject({
  name: text(200),
  providerId: Id,
  /** Only used when `providerId` is "custom". */
  adapter: AdapterId.optional(),
  baseURL: url.optional(),
  apiKey,
});
export type CredentialInput = z.infer<typeof CredentialInput>;

export const CredentialUpdate = z.strictObject({
  name: text(200).optional(),
  baseURL: url.optional(),
  /** A non-empty string replaces the key. */
  apiKey: apiKey.optional(),
});
export type CredentialUpdate = z.infer<typeof CredentialUpdate>;

export const AddModelInput = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("catalog"), providerId: Id, modelId: Id, credentialId: Id.optional() }),
  z.strictObject({
    kind: z.literal("custom"),
    name: text(200),
    modelId: text(200),
    /** Required: the credential supplies the key, endpoint and API type. */
    credentialId: Id.optional(),
    contextWindow: z.number().int().min(1000).max(100_000_000),
    /** Levels the model accepts, lowest first; empty for none. */
    reasoning: z.union([z.literal("toggle"), z.array(text(40)).max(20)]),
  }),
]);
export type AddModelInput = z.infer<typeof AddModelInput>;

export const ModelUpdate = z.strictObject({
  effort: text(40).optional(),
  /** The credential to connect with; null disconnects it. */
  credentialId: Id.nullable().optional(),
});
export type ModelUpdate = z.infer<typeof ModelUpdate>;

/** A new or kept artifact; `id` keeps an existing artifact's identity and name. */
export const ArtifactInput = z.discriminatedUnion("kind", [
  z.strictObject({
    id: Id.optional(),
    kind: z.literal("folder"),
    path: text(4096).refine(isAbsolutePath, "A folder needs an absolute path."),
  }),
]);
export type ArtifactInput = z.infer<typeof ArtifactInput>;

export const ProjectInput = z.strictObject({
  name: text(200),
  artifacts: z.array(ArtifactInput).max(100),
});
export type ProjectInput = z.infer<typeof ProjectInput>;
