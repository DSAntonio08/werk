import { listProviders } from "@rokura/core";
import type { AppContext } from "../app-context";
import { PRESET_PROVIDERS } from "../stores/settings-store";
import type { Handlers } from "./register";

type SettingsHandlers = Pick<
  Handlers,
  | "getSettings"
  | "updateSettings"
  | "getCatalog"
  | "getProviders"
  | "addCredential"
  | "updateCredential"
  | "removeCredential"
  | "addModels"
  | "updateModel"
  | "removeModel"
  | "selectModel"
>;

export function settingsHandlers(ctx: AppContext): SettingsHandlers {
  const { settings, store } = ctx;
  const publicSettings = () => settings.toPublic(ctx.catalog);
  const settingsChanged = () => {
    ctx.threads.invalidateAll();
    ctx.broadcastSession();
    return publicSettings();
  };

  return {
    getSettings: publicSettings,

    updateSettings(update) {
      settings.update(update);
      return settingsChanged();
    },

    // Preset providers, plus any provider the user has a credential for, can have models added from the catalog.
    getCatalog() {
      const ids = new Set<string>(PRESET_PROVIDERS);
      for (const c of settings.credentials) ids.add(c.providerId);
      return [...ids].flatMap((id) => {
        const p = ctx.catalog[id];
        if (!p) return [];
        const models = p.models.map(({ id, name, contextWindow, reasoning, cost, releaseDate }) => ({
          id,
          name,
          contextWindow,
          reasoning,
          cost,
          releaseDate,
        }));
        return [{ id: p.id, name: p.name, models }];
      });
    },

    getProviders: () =>
      listProviders(ctx.catalog).map(({ id, name, adapter, baseURL, env }) => ({
        id,
        name,
        adapter,
        baseURL,
        envKey: env[0],
      })),

    addCredential(input) {
      settings.addCredential(input, listProviders(ctx.catalog));
      return settingsChanged();
    },

    updateCredential(id, update) {
      settings.updateCredential(id, update);
      return settingsChanged();
    },

    removeCredential(id) {
      settings.removeCredential(id);
      return settingsChanged();
    },

    addModels(inputs) {
      settings.addModels(inputs, ctx.catalog);
      return settingsChanged();
    },

    updateModel(id, update) {
      settings.updateModel(id, update);
      return settingsChanged();
    },

    removeModel(id) {
      settings.removeModel(id);
      return settingsChanged();
    },

    selectModel(id) {
      if (!settings.model(id)) throw new Error("Model not found.");
      settings.update({ defaultModelId: id });
      const threadId = store.activeThreadId;
      if (threadId) {
        store.updateThread(threadId, { modelId: id });
        ctx.threads.invalidate(threadId);
      }
      ctx.broadcastSession();
      return publicSettings();
    },
  };
}
