import type { AddModelInput, AppSettings, CatalogProviderInfo, CredentialSummary } from "@shared/api";
import { CircleAlertIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Field, FieldDescription, FieldLabel } from "@/components/field";
import { CheckIcon } from "@/components/icons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { capitalize, formatTokens, reasoningSummary } from "@/lib/model-format";
import { cn } from "@/lib/utils";

type Mode = "predefined" | "custom";

const CUSTOM_REASONING: { id: string; label: string; value: string[] | "toggle" }[] = [
  { id: "none", label: "None", value: [] },
  { id: "toggle", label: "On / off", value: "toggle" },
  { id: "basic", label: "Low, medium, high", value: ["low", "medium", "high"] },
  { id: "full", label: "Low to max", value: ["low", "medium", "high", "xhigh", "max"] },
];

/** Adds models from the catalog or describes a custom one. */
export function AddModelDialog({
  settings,
  onClose,
  onAdd,
}: {
  settings: AppSettings;
  onClose: () => void;
  onAdd: (inputs: AddModelInput[]) => Promise<void>;
}) {
  const [mode, setMode] = useState<Mode>("predefined");
  const [error, setError] = useState<string | null>(null);

  const submit = async (inputs: AddModelInput[]) => {
    try {
      await onAdd(inputs);
      onClose();
    } catch (err) {
      setError(cleanError(err));
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[min(720px,calc(100%-2rem))] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add a model</DialogTitle>
          <DialogDescription>Pick from a provider's catalog, or connect any model by hand.</DialogDescription>
        </DialogHeader>

        <Tabs
          value={mode}
          onValueChange={(value) => {
            setMode(value as Mode);
            setError(null);
          }}
        >
          <TabsList className="w-full">
            <TabsTrigger value="predefined">Predefined</TabsTrigger>
            <TabsTrigger value="custom">Custom</TabsTrigger>
          </TabsList>
          <TabsContent value="predefined">
            <PredefinedTab
              enabled={new Set(settings.models.map((m) => m.id))}
              credentials={settings.credentials}
              onCancel={onClose}
              onSubmit={submit}
            />
          </TabsContent>
          <TabsContent value="custom">
            <CustomTab credentials={settings.credentials} onCancel={onClose} onSubmit={submit} />
          </TabsContent>
        </Tabs>
        {error && (
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </DialogContent>
    </Dialog>
  );
}

function PredefinedTab({
  enabled,
  credentials,
  onCancel,
  onSubmit,
}: {
  enabled: Set<string>;
  credentials: CredentialSummary[];
  onCancel: () => void;
  onSubmit: (inputs: AddModelInput[]) => void;
}) {
  const [catalog, setCatalog] = useState<CatalogProviderInfo[] | null>(null);
  const [providerId, setProviderId] = useState("");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  /** "" connects to the provider's first credential, if it has one. */
  const [credentialId, setCredentialId] = useState(credentials[0]?.id ?? "");

  useEffect(() => {
    void window.rokura.getCatalog().then((c) => {
      setCatalog(c);
      setProviderId((current) => current || c[0]?.id || "");
    });
  }, []);

  const provider = catalog?.find((p) => p.id === providerId);
  const providerCredentials = credentials.filter((c) => c.providerId === providerId);
  const models = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (provider?.models ?? []).filter(
      (m) => !q || m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q),
    );
  }, [provider, query]);

  const toggle = (key: string) =>
    setPicked((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  if (!catalog) return <p className="muted">Loading models…</p>;

  return (
    <>
      <div className="flex flex-wrap gap-1">
        {catalog.map((p) => (
          <Button
            key={p.id}
            size="sm"
            variant={p.id === providerId ? "default" : "outline"}
            aria-pressed={p.id === providerId}
            onClick={() => {
              setProviderId(p.id);
              setCredentialId("");
              setPicked(new Set());
            }}
          >
            {p.name}
          </Button>
        ))}
      </div>
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search models"
        spellCheck={false}
        aria-label="Search models"
        autoFocus
      />

      <ul className="catalog-list">
        {models.length === 0 && <li className="catalog-empty muted">No models match.</li>}
        {models.map((m) => {
          const key = `${providerId}/${m.id}`;
          const added = enabled.has(key);
          const checked = added || picked.has(key);
          const reasoning = reasoningSummary(m.reasoning);
          return (
            <li key={m.id}>
              <button
                type="button"
                className={cn("catalog-row", checked && "catalog-row-checked")}
                disabled={added}
                onClick={() => toggle(key)}
              >
                <span className="catalog-check">{checked && <CheckIcon size={11} />}</span>
                <span className="catalog-text">
                  <span className="catalog-name">
                    {m.name}
                    {added && <Badge variant="secondary">Added</Badge>}
                  </span>
                  <span className="catalog-meta">
                    {[
                      `${formatTokens(m.contextWindow)} context`,
                      reasoning,
                      m.cost ? `$${m.cost.input} / $${m.cost.output} per 1M tokens` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {providerCredentials.length > 0 ? (
        <Field>
          <FieldLabel htmlFor="catalog-credential">Credential</FieldLabel>
          <Select
            value={credentialId || providerCredentials[0]!.id}
            onValueChange={(value) => value && setCredentialId(value)}
          >
            <SelectTrigger id="catalog-credential" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {providerCredentials.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      ) : (
        <p className="settings-group-hint">
          No credential for {provider?.name} yet. Add one afterwards and these models connect to it automatically.
        </p>
      )}
      <p className="settings-group-hint">
        Each model starts at the lowest reasoning effort that still reasons. You can change it any time.
      </p>

      <DialogFooter className="mx-0 mb-0 mt-2 flex-row justify-end rounded-none border-0 bg-transparent p-0">
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          disabled={picked.size === 0}
          onClick={() =>
            onSubmit(
              [...picked].map((key) => ({
                kind: "catalog",
                providerId,
                modelId: key.slice(providerId.length + 1),
                credentialId: providerCredentials.length > 0 ? credentialId || providerCredentials[0]!.id : undefined,
              })),
            )
          }
        >
          {picked.size > 1 ? `Add ${picked.size} models` : "Add model"}
        </Button>
      </DialogFooter>
    </>
  );
}

function CustomTab({
  credentials,
  onCancel,
  onSubmit,
}: {
  credentials: CredentialSummary[];
  onCancel: () => void;
  onSubmit: (inputs: AddModelInput[]) => void;
}) {
  const [name, setName] = useState("");
  const [modelId, setModelId] = useState("");
  const [credentialId, setCredentialId] = useState(credentials[0]?.id ?? "");
  const [contextWindow, setContextWindow] = useState("128000");
  const [reasoning, setReasoning] = useState("none");

  const credential = credentials.find((c) => c.id === credentialId);
  const valid = credential && name.trim() && modelId.trim() && Number(contextWindow) >= 1000;

  return (
    <form
      className="settings-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        onSubmit([
          {
            kind: "custom",
            name,
            modelId,
            credentialId,
            contextWindow: Number(contextWindow),
            reasoning: CUSTOM_REASONING.find((r) => r.id === reasoning)!.value,
          },
        ]);
      }}
    >
      <Field>
        <FieldLabel htmlFor="custom-model-name">Name</FieldLabel>
        <Input
          id="custom-model-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Llama 3.3 70B"
          autoFocus
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="custom-model-id">Model ID</FieldLabel>
        <Input
          id="custom-model-id"
          value={modelId}
          onChange={(e) => setModelId(e.target.value)}
          placeholder="llama-3.3-70b-instruct"
          spellCheck={false}
        />
        <FieldDescription>Exactly what the provider's API expects.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="custom-model-credential">Credential</FieldLabel>
        <Select
          value={credentials.length === 0 ? undefined : credentialId}
          onValueChange={(value) => value && setCredentialId(value)}
          disabled={credentials.length === 0}
        >
          <SelectTrigger id="custom-model-credential" className="w-full">
            <SelectValue placeholder="No credentials yet" />
          </SelectTrigger>
          <SelectContent>
            {credentials.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldDescription>
          {credential
            ? `Sends requests to ${credential.baseURL ?? `the official ${credential.providerName} API`}.`
            : "Add a credential first: it holds the key, endpoint and API type this model uses."}
        </FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="custom-model-context">Context window (tokens)</FieldLabel>
        <Input
          id="custom-model-context"
          type="number"
          min={1000}
          value={contextWindow}
          onChange={(e) => setContextWindow(e.target.value)}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="custom-model-reasoning">Reasoning effort</FieldLabel>
        <Select value={reasoning} onValueChange={(value) => value && setReasoning(value)}>
          <SelectTrigger id="custom-model-reasoning" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CUSTOM_REASONING.map((r) => (
              <SelectItem key={r.id} value={r.id}>
                {r.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {reasoning !== "none" && (
          <FieldDescription>Starts at {capitalize(reasoning === "toggle" ? "off" : "low")}.</FieldDescription>
        )}
      </Field>
      <DialogFooter className="mx-0 mb-0 mt-2 flex-row justify-end rounded-none border-0 bg-transparent p-0">
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={!valid}>
          Add model
        </Button>
      </DialogFooter>
    </form>
  );
}

function cleanError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}
