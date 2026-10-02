import type { AppSettings } from "@shared/types";
import { AgentTab, type Save } from "./agent-tab";
import { type CredentialActions, type ModelActions, ModelsTab } from "./models-tab";
import { SETTINGS_TABS, type SettingsTabId } from "./settings-tabs";

export function SettingsPage({
  settings,
  tab,
  onClose,
  onSave,
  onModels,
  onCredentials,
}: {
  settings: AppSettings;
  tab: SettingsTabId;
  onClose: () => void;
  onSave: Save;
  onModels: ModelActions;
  onCredentials: CredentialActions;
}) {
  const current = SETTINGS_TABS.find((t) => t.id === tab)!;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: catches Escape bubbling from any control on the page
    <div className="project-page project-page-wide" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="settings-form" key={tab}>
        <div className="project-page-header">
          <h1 className="project-page-title">{current.label}</h1>
          <p className="muted">{current.blurb}</p>
        </div>

        {tab === "models" && <ModelsTab settings={settings} onModels={onModels} onCredentials={onCredentials} />}
        {tab === "agent" && <AgentTab settings={settings} onSave={onSave} />}
      </div>
    </div>
  );
}
