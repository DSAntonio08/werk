import { ApprovalPolicy } from "@rokura/protocol";
import { z } from "zod";
import type { AddModelInput, CredentialInput, CredentialUpdate, ModelUpdate, SettingsUpdate } from "../shared/api";

/**
 * Schemas for what the renderer sends. The renderer shows untrusted content (agent output),
 * so settings changes are checked for shape and size here rather than trusted.
 */
const id = z.string().min(1).max(200);
const text = (max: number) => z.string().max(max);
const adapter = z.enum(["anthropic", "openai", "openai-compatible"]);
const apiKey = text(4096);
const url = text(2048);

const AddModelInputSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("catalog"), providerId: id, modelId: id, credentialId: id.optional() }),
  z.strictObject({
    kind: z.literal("custom"),
    name: text(200),
    modelId: text(200),
    credentialId: id.optional(),
    contextWindow: z.number().int().min(1000).max(100_000_000),
    reasoning: z.union([z.literal("toggle"), z.array(text(40)).max(20)]),
  }),
]);

export const parseAddModels = (raw: unknown): AddModelInput[] => z.array(AddModelInputSchema).max(200).parse(raw);

export const parseModelUpdate = (raw: unknown): ModelUpdate =>
  z.strictObject({ effort: text(40).optional(), credentialId: id.nullable().optional() }).parse(raw);

export const parseCredentialInput = (raw: unknown): CredentialInput =>
  z
    .strictObject({ name: text(200), providerId: id, adapter: adapter.optional(), baseURL: url.optional(), apiKey })
    .parse(raw);

export const parseCredentialUpdate = (raw: unknown): CredentialUpdate =>
  z.strictObject({ name: text(200).optional(), baseURL: url.optional(), apiKey: apiKey.optional() }).parse(raw);

export const parseSettingsUpdate = (raw: unknown): SettingsUpdate =>
  z.strictObject({ policy: ApprovalPolicy.optional(), defaultModelId: id.optional() }).parse(raw);

export const parseId = (raw: unknown): string => id.parse(raw);
