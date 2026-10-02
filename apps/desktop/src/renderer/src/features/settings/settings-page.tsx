import type { ApprovalPolicy } from "@rokura/protocol";
import type {
  AddModelInput,
  AppSettings,
  CredentialInput,
  CredentialSummary,
  CredentialUpdate,
  ModelSummary,
  ModelUpdate,
  SettingsUpdate,
} from "@shared/api";
import { CircleAlertIcon } from "lucide-react";
import { useState } from "react";
import { ChipSelect } from "@/components/chip-select";
import { Field, FieldLabel } from "@/components/field";
import { EffortIcon, KeyIcon, PencilIcon, PlusIcon, ShieldIcon, SparkIcon, XIcon } from "@/components/icons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { capitalize, effortBars, formatTokens } from "@/lib/model-format";
import { AddCredentialDialog } from "./add-credential-dialog";
import { AddModelDialog } from "./add-model-dialog";
import { ProviderAvatar } from "./provider-avatar";

export const SETTINGS_TABS = [
  {
    id: "models",
    label: "Models",
    icon: SparkIcon,
    blurb: "Choose which models you can chat with, and how they connect.",
  },
  { id: "agent", label: "Agent", icon: ShieldIcon, blurb: "Control how Rokura works on your behalf." },
] as const;
export type SettingsTabId = (typeof SETTINGS_TABS)[number]["id"];

const NO_CREDENTIAL = "__none__";

export const POLICIES: { value: ApprovalPolicy; label: string; detail: string }[] = [
  { value: "read-only", label: "Read only", detail: "Can look at your files, never change them." },
  { value: "ask", label: "Ask before changes", detail: "Every edit and command waits for your approval." },
  { value: "auto", label: "Auto", detail: "Works on its own and only asks for risky commands." },
];

type Save = (update: SettingsUpdate) => Promise<void>;

export interface CredentialActions {
  add: (input: CredentialInput) => Promise<void>;
  update: (id: string, update: CredentialUpdate) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

export interface ModelActions {
  add: (inputs: AddModelInput[]) => Promise<void>;
  update: (id: string, update: ModelUpdate) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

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

function ModelsTab({
  settings,
  onModels,
  onCredentials,
}: {
  settings: AppSettings;
  onModels: ModelActions;
  onCredentials: CredentialActions;
}) {
  const [adding, setAdding] = useState(false);
  const [addingCredential, setAddingCredential] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
      setError(null);
    } catch (err) {
      setError(cleanError(err));
    }
  };

  return (
    <>
      <section className="settings-group">
        <div className="settings-group-head">
          <h2 className="settings-group-title">Credentials</h2>
          <span className="settings-count">{settings.credentials.length}</span>
          <span className="spacer" />
          <Button size="sm" variant="ghost" onClick={() => setAddingCredential(true)}>
            <PlusIcon size={13} />
            Add credential
          </Button>
        </div>
        <Card className="settings-card">
          {settings.credentials.length === 0 ? (
            <button type="button" className="settings-empty" onClick={() => setAddingCredential(true)}>
              <span className="settings-empty-icon">
                <PlusIcon size={16} />
              </span>
              <span className="settings-empty-text">
                <span className="settings-empty-title">Add your first credential</span>
                <span className="settings-empty-detail">A key for Anthropic, OpenAI, Baseten or any endpoint.</span>
              </span>
            </button>
          ) : (
            settings.credentials.map((c) => (
              <CredentialRow key={c.id} credential={c} actions={onCredentials} run={run} />
            ))
          )}
        </Card>
        <p className="settings-group-hint">
          Models point to a credential. Keys are encrypted with your OS keychain and never leave this computer.
        </p>
      </section>

      <section className="settings-group">
        <div className="settings-group-head">
          <h2 className="settings-group-title">Models</h2>
          <span className="settings-count">{settings.models.length}</span>
          <span className="spacer" />
          <Button size="sm" variant="ghost" onClick={() => setAdding(true)}>
            <PlusIcon size={13} />
            Add model
          </Button>
        </div>
        <Card className="settings-card">
          {settings.models.length === 0 ? (
            <button type="button" className="settings-empty" onClick={() => setAdding(true)}>
              <span className="settings-empty-icon">
                <SparkIcon size={16} />
              </span>
              <span className="settings-empty-text">
                <span className="settings-empty-title">Add your first model</span>
                <span className="settings-empty-detail">
                  Pick from Anthropic and OpenAI, or connect any model by hand.
                </span>
              </span>
            </button>
          ) : (
            settings.models.map((m) => (
              <ModelRow key={m.id} model={m} credentials={settings.credentials} actions={onModels} run={run} />
            ))
          )}
        </Card>
        <p className="settings-group-hint">Enabled models appear in the model picker in the chat window.</p>
      </section>

      {error && (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {adding && <AddModelDialog settings={settings} onClose={() => setAdding(false)} onAdd={onModels.add} />}
      {addingCredential && <AddCredentialDialog onClose={() => setAddingCredential(false)} onAdd={onCredentials.add} />}
    </>
  );
}

function CredentialRow({
  credential,
  actions,
  run,
}: {
  credential: CredentialSummary;
  actions: CredentialActions;
  run: (action: () => Promise<unknown>) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(credential.name);
  const [baseURL, setBaseURL] = useState(credential.baseURL ?? "");
  const [key, setKey] = useState("");
  const host = credential.baseURL ? new URL(credential.baseURL).host : null;
  const detail = [
    credential.providerName,
    host,
    `${credential.modelCount} ${credential.modelCount === 1 ? "model" : "models"}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const problem = credential.hasKey ? null : "No key saved";

  return (
    <div className="item-row">
      <div className="item-main">
        <ProviderAvatar providerId={credential.providerId} name={credential.name} />
        <span className="item-text">
          <span className="item-name">{credential.name}</span>
          <span className="item-detail" title={detail}>
            {detail}
            {problem && <span className="item-warning"> · {problem}</span>}
          </span>
        </span>
        <Button
          size="icon-sm"
          variant="ghost"
          title="Edit"
          onClick={() => setEditing((v) => !v)}
          aria-expanded={editing}
        >
          <PencilIcon size={13} />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          title={`Remove ${credential.name}`}
          onClick={() => {
            if (
              credential.modelCount === 0 ||
              confirm(
                `Remove "${credential.name}"? ${credential.modelCount} model(s) will have no credential until you pick another.`,
              )
            ) {
              void run(() => actions.remove(credential.id));
            }
          }}
        >
          <XIcon size={13} />
        </Button>
      </div>
      {editing && (
        <form
          className="item-edit"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const update: CredentialUpdate = {};
              if (name.trim() && name !== credential.name) update.name = name;
              if (baseURL !== (credential.baseURL ?? "")) update.baseURL = baseURL;
              if (key) update.apiKey = key;
              if (Object.keys(update).length > 0) await actions.update(credential.id, update);
              setKey("");
              setEditing(false);
            });
          }}
        >
          <Field className="item-edit-field">
            <FieldLabel htmlFor={`${credential.id}-name`}>Name</FieldLabel>
            <Input
              id={`${credential.id}-name`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-label="Name"
            />
          </Field>
          {(credential.adapter === "openai-compatible" || credential.baseURL) && (
            <Field className="item-edit-field">
              <FieldLabel htmlFor={`${credential.id}-url`}>Base URL</FieldLabel>
              <Input
                id={`${credential.id}-url`}
                value={baseURL}
                onChange={(e) => setBaseURL(e.target.value)}
                spellCheck={false}
                aria-label="Base URL"
              />
            </Field>
          )}
          <Field className="item-edit-field">
            <FieldLabel htmlFor={`${credential.id}-key`}>API key</FieldLabel>
            <Input
              id={`${credential.id}-key`}
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="Leave empty to keep the current key"
              autoComplete="off"
              spellCheck={false}
              autoFocus
              aria-label="New API key"
            />
          </Field>
          <div className="item-edit-actions">
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm">
              Save
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

function ModelRow({
  model,
  credentials,
  actions,
  run,
}: {
  model: ModelSummary;
  credentials: CredentialSummary[];
  actions: ModelActions;
  run: (action: () => Promise<unknown>) => Promise<void>;
}) {
  const detail = [model.providerName, `${formatTokens(model.contextWindow)} context`].join(" · ");
  const usable = credentials.filter((c) => c.adapter === model.adapter || c.id === model.credentialId);
  const credentialName = credentials.find((c) => c.id === model.credentialId)?.name;

  return (
    <div className="item-row">
      <div className="item-main">
        <ProviderAvatar providerId={model.providerId} name={model.providerName} />
        <span className="item-text">
          <span className="item-name">{model.name}</span>
          <span className="item-detail" title={model.baseURL ?? detail}>
            {detail}
            {model.keySource === "missing" && <span className="item-warning"> · No credential</span>}
          </span>
        </span>
        <ChipSelect
          small
          icon={<KeyIcon size={12} />}
          title="Credential"
          label={credentialName ?? (model.keySource === "env" ? "Environment variable" : "No credential")}
          value={model.credentialId ?? NO_CREDENTIAL}
          aria-label={`${model.name} credential`}
          onValueChange={(value) =>
            void run(() => actions.update(model.id, { credentialId: value === NO_CREDENTIAL ? null : value }))
          }
          options={[
            { value: NO_CREDENTIAL, label: model.keySource === "env" ? "Environment variable" : "No credential" },
            ...usable.map((c) => ({ value: c.id, label: c.name })),
          ]}
        />
        {model.reasoning && model.effort && (
          <ChipSelect
            small
            icon={<EffortIcon bars={effortBars(model.reasoning, model.effort)} size={12} />}
            title="Reasoning effort"
            label={capitalize(model.effort)}
            value={model.effort}
            aria-label={`${model.name} reasoning effort`}
            onValueChange={(value) => void run(() => actions.update(model.id, { effort: value }))}
            options={model.reasoning.levels.map((l) => ({ value: l, label: capitalize(l) }))}
          />
        )}
        <Button
          size="icon-sm"
          variant="ghost"
          title={`Remove ${model.name}`}
          onClick={() => void run(() => actions.remove(model.id))}
        >
          <XIcon size={13} />
        </Button>
      </div>
    </div>
  );
}

function AgentTab({ settings, onSave }: { settings: AppSettings; onSave: Save }) {
  const current = POLICIES.find((p) => p.value === settings.policy);
  return (
    <section className="settings-group">
      <div className="settings-group-head">
        <h2 className="settings-group-title">Permissions</h2>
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
      <p className="settings-group-hint">Applies to every project and takes effect immediately.</p>
    </section>
  );
}

function cleanError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}
