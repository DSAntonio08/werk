import { useState } from "react";
import type { AppSettings, SettingsUpdate } from "../../shared/api";
import { applyTheme, loadTheme, THEMES, type Theme } from "./theme";
import { Alert, Badge, Button, Dialog, Field, Input, Select } from "./ui";

export function SettingsDialog({
  settings,
  onClose,
  onSave,
}: {
  settings: AppSettings;
  onClose: () => void;
  onSave: (update: SettingsUpdate) => Promise<void>;
}) {
  const [anthropicKey, setAnthropicKey] = useState("");
  const [openaiKey, setOpenaiKey] = useState("");
  const [model, setModel] = useState(settings.model);
  const [error, setError] = useState<string | null>(null);
  const [theme, setTheme] = useState<Theme>(loadTheme);

  const save = async () => {
    const update: SettingsUpdate = { model };
    if (anthropicKey) update.anthropicKey = anthropicKey;
    if (openaiKey) update.openaiKey = openaiKey;
    try {
      await onSave(update);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Dialog onClose={onClose}>
      <form
        className="settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="dialog-header">
          <h2>Settings</h2>
          <p className="muted">Keys are encrypted with your OS keychain and stay on this computer. Add at least one.</p>
        </div>

        <KeyField
          label="Anthropic API key"
          hasKey={settings.hasAnthropicKey}
          value={anthropicKey}
          onChange={setAnthropicKey}
          onClear={() => void onSave({ anthropicKey: "" })}
        />
        <KeyField
          label="OpenAI API key"
          hasKey={settings.hasOpenaiKey}
          value={openaiKey}
          onChange={setOpenaiKey}
          onClear={() => void onSave({ openaiKey: "" })}
        />

        <Field label="Model" hint="Leave empty to pick a default from the keys you've added.">
          <Input
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="anthropic:claude-sonnet-5-5 or openai:gpt-5.5"
            spellCheck={false}
          />
        </Field>

        <Field label="Theme" hint="Applies immediately.">
          <Select
            value={theme}
            onChange={(e) => {
              const next = e.target.value as Theme;
              setTheme(next);
              applyTheme(next);
            }}
          >
            {THEMES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>

        {error && <Alert tone="error">{error}</Alert>}

        <div className="dialog-actions">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary">
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function KeyField({
  label,
  hasKey,
  value,
  onChange,
  onClear,
}: {
  label: string;
  hasKey: boolean;
  value: string;
  onChange: (v: string) => void;
  onClear: () => void;
}) {
  return (
    <Field
      label={
        <span className="key-label">
          {label}
          {hasKey && (
            <Badge tone="success" dot>
              Saved
            </Badge>
          )}
        </span>
      }
    >
      <div className="key-row">
        <Input
          type="password"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={hasKey ? "Enter a new key to replace it" : "Not set"}
          autoComplete="off"
          spellCheck={false}
        />
        {hasKey && <Button onClick={onClear}>Remove</Button>}
      </div>
    </Field>
  );
}
