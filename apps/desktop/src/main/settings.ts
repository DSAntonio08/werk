import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ApprovalPolicy } from "@roku/protocol";
import { app, safeStorage } from "electron";
import type { AppSettings, SettingsUpdate } from "../shared/api";

interface StoredSettings {
  /** The single folder older versions opened; migrated into a project on first launch. */
  workspace?: string | null;
  model: string;
  policy: ApprovalPolicy;
  /** API keys, encrypted with the OS keychain via safeStorage and base64-encoded. */
  keys: { anthropic?: string; openai?: string };
}

const DEFAULTS: StoredSettings = { model: "", policy: "ask", keys: {} };

export class SettingsStore {
  private readonly file = join(app.getPath("userData"), "settings.json");
  private data: StoredSettings;

  constructor() {
    this.data = { ...DEFAULTS };
    if (existsSync(this.file)) {
      try {
        this.data = { ...DEFAULTS, ...JSON.parse(readFileSync(this.file, "utf8")) };
      } catch {}
    }
  }

  get model(): string {
    return this.data.model;
  }

  get policy(): ApprovalPolicy {
    return this.data.policy;
  }

  apiKeys(): { anthropic?: string; openai?: string } {
    return { anthropic: this.decrypt(this.data.keys.anthropic), openai: this.decrypt(this.data.keys.openai) };
  }

  /** Returns the legacy workspace folder, if any, and forgets it. */
  takeLegacyWorkspace(): string | null {
    const dir = this.data.workspace ?? null;
    if (this.data.workspace !== undefined) {
      delete this.data.workspace;
      this.save();
    }
    return dir && existsSync(dir) ? dir : null;
  }

  update(u: SettingsUpdate): void {
    if (u.model !== undefined) this.data.model = u.model.trim();
    if (u.policy !== undefined) this.data.policy = u.policy;
    if (u.anthropicKey !== undefined) this.data.keys.anthropic = this.encrypt(u.anthropicKey.trim());
    if (u.openaiKey !== undefined) this.data.keys.openai = this.encrypt(u.openaiKey.trim());
    this.save();
  }

  toPublic(): AppSettings {
    const keys = this.apiKeys();
    return {
      model: this.data.model,
      policy: this.data.policy,
      hasAnthropicKey: Boolean(keys.anthropic || process.env.ANTHROPIC_API_KEY),
      hasOpenaiKey: Boolean(keys.openai || process.env.OPENAI_API_KEY),
    };
  }

  private save(): void {
    writeFileSync(this.file, JSON.stringify(this.data, null, 2), { mode: 0o600 });
  }

  private encrypt(value: string): string | undefined {
    if (!value) return undefined;
    if (!safeStorage.isEncryptionAvailable()) throw new Error("OS encryption is unavailable; cannot store API keys.");
    return safeStorage.encryptString(value).toString("base64");
  }

  private decrypt(value: string | undefined): string | undefined {
    if (!value) return undefined;
    try {
      return safeStorage.decryptString(Buffer.from(value, "base64"));
    } catch {
      return undefined;
    }
  }
}
