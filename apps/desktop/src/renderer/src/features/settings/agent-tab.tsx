import type { ApprovalPolicy } from "@rokura/protocol";
import type { SettingsUpdate } from "@shared/inputs";
import type { AppSettings } from "@shared/types";
import { ChipSelect } from "@/components/chip-select";
import { ShieldIcon } from "@/components/icons";
import { InfoHint } from "@/components/info-hint";
import { Card } from "@/components/ui/card";
import { POLICIES } from "./policies";

export type Save = (update: SettingsUpdate) => Promise<void>;

export function AgentTab({ settings, onSave }: { settings: AppSettings; onSave: Save }) {
  const current = POLICIES.find((p) => p.value === settings.policy);
  return (
    <section className="settings-group">
      <div className="settings-group-head">
        <h2 className="settings-group-title">Permissions</h2>
        <InfoHint>Applies to every project and takes effect immediately.</InfoHint>
      </div>
      <Card className="settings-card">
        <div className="item-row">
          <div className="item-main">
            <span className="provider-avatar provider-avatar-neutral item-icon" aria-hidden>
              <ShieldIcon size={16} />
            </span>
            <span className="item-text">
              <span className="item-name">Approval policy</span>
              <span className="item-detail" title={current?.detail}>
                {current?.detail ?? "Decide how much Rokura can do without asking."}
              </span>
            </span>
            <ChipSelect
              small
              title="Approval policy"
              label={current?.label ?? settings.policy}
              value={settings.policy}
              aria-label="Approval policy"
              onValueChange={(value) => void onSave({ policy: value as ApprovalPolicy })}
              options={POLICIES.map((p) => ({ value: p.value, label: p.label }))}
            />
          </div>
        </div>
      </Card>
    </section>
  );
}
