import type { AdapterId } from "@rokura/protocol";
import type { Adapter } from "./adapter.ts";
import { anthropic } from "./anthropic.ts";
import { openai } from "./openai.ts";
import { openaiCompatible } from "./openai-compatible.ts";

export const adapters: Record<AdapterId, Adapter> = {
  anthropic,
  openai,
  "openai-compatible": openaiCompatible,
};
