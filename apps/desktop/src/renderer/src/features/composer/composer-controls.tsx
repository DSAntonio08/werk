import type { ApprovalPolicy } from "@rokura/protocol";
import type { AppSettings, SessionInfo } from "@shared/types";
import { ChipSelect } from "@/components/chip-select";
import { EffortIcon, ShieldIcon } from "@/components/icons";
import { POLICIES } from "@/features/settings";
import { capitalize, effortBars } from "@/lib/model-format";

const ADD_MODEL = "__add-model";

/** The model, reasoning effort and approval policy pickers in the composer's footer. */
export function ComposerControls({
  settings,
  session,
  onSettings,
  onAddModel,
}: {
  settings: AppSettings;
  session: SessionInfo;
  onSettings: (settings: AppSettings) => void;
  onAddModel: () => void;
}) {
  const currentModel = settings.models.find((m) => m.id === session.modelId);
  const reasoning = currentModel?.reasoning;
  const effortLabel = (level: string) => (reasoning?.via === "toggle" ? `Reasoning ${level}` : capitalize(level));

  return (
    <>
      {settings.models.length > 0 && (
        <ChipSelect
          title={session.modelLabel ?? "Model"}
          label={currentModel?.name ?? "Choose a model"}
          value={session.modelId ?? ""}
          aria-label="Model"
          onValueChange={async (value) => {
            if (value === ADD_MODEL) return onAddModel();
            onSettings(await window.rokura.selectModel(value));
          }}
          groups={[...new Set(settings.models.map((m) => m.providerName))].map((provider) => ({
            label: provider,
            options: settings.models
              .filter((m) => m.providerName === provider)
              .map((m) => ({ value: m.id, label: m.name })),
          }))}
          options={[{ value: ADD_MODEL, label: "Add model…" }]}
        />
      )}
      {currentModel && reasoning && currentModel.effort && (
        <ChipSelect
          icon={<EffortIcon bars={effortBars(reasoning, currentModel.effort)} size={12} />}
          title="Reasoning effort"
          label={effortLabel(currentModel.effort)}
          value={currentModel.effort}
          aria-label="Reasoning effort"
          onValueChange={async (value) =>
            onSettings(await window.rokura.updateModel(currentModel.id, { effort: value }))
          }
          options={reasoning.levels.map((l) => ({ value: l, label: effortLabel(l) }))}
        />
      )}
      <ChipSelect
        icon={<ShieldIcon size={12} />}
        title="Approval policy"
        label={POLICIES.find((p) => p.value === settings.policy)?.label}
        value={settings.policy}
        aria-label="Approval policy"
        onValueChange={async (value) =>
          onSettings(await window.rokura.updateSettings({ policy: value as ApprovalPolicy }))
        }
        options={POLICIES.map((p) => ({ value: p.value, label: p.label }))}
      />
    </>
  );
}
