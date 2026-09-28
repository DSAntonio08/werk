import { useState } from "react";
import type { AppSettings, SettingsUpdate } from "../../shared/api";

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
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h2>Settings</h2>
        <p className="hint">Keys are encrypted with your OS keychain and stay on this computer. Add at least one.</p>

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

        <label>
          Model
          <input
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="Default: anthropic:claude-sonnet-5-5 or openai:gpt-5.5"
            spellCheck={false}
          />
        </label>

        {error && <div className="notice error">{error}</div>}

        <div className="dialog-actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary">
            Save
          </button>
        </div>
      </form>
    </div>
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
    <label>
      {label}
      <div className="key-row">
        <input
          type="password"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={hasKey ? "Saved (enter a new key to replace it)" : "Not set"}
          autoComplete="off"
          spellCheck={false}
        />
        {hasKey && (
          <button type="button" onClick={onClear}>
            Remove
          </button>
        )}
      </div>
    </label>
  );
}
