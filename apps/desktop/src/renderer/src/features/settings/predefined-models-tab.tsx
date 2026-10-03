import type { AddModelInput } from "@shared/inputs";
import type { CatalogProviderSummary, CredentialSummary } from "@shared/types";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Field, FieldLabel } from "@/components/field";
import { CheckIcon } from "@/components/icons";
import { SettingsGroupHint } from "@/components/settings-group";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatTokens, reasoningSummary } from "@/lib/model-format";
import { cn } from "@/lib/utils";

export function PredefinedTab({
  enabled,
  credentials,
  error,
  onCancel,
  onSubmit,
}: {
  enabled: Set<string>;
  credentials: CredentialSummary[];
  /** Shown just above the actions. */
  error?: ReactNode;
  onCancel: () => void;
  onSubmit: (inputs: AddModelInput[]) => void;
}) {
  const [catalog, setCatalog] = useState<CatalogProviderSummary[] | null>(null);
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

  if (!catalog) return <p className="text-muted-ink">Loading models…</p>;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-1.5">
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
      </div>

      <div className="flex flex-col gap-2">
        <ul className="catalog-list">
          {models.length === 0 && <li className="catalog-empty text-muted-ink">No models match.</li>}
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
        <SettingsGroupHint>
          Each model starts at the lowest reasoning effort that still reasons. You can change it any time.
        </SettingsGroupHint>
      </div>

      {providerCredentials.length > 0 ? (
        <Field>
          <FieldLabel htmlFor="catalog-credential">Credential</FieldLabel>
          <Select
            value={credentialId || providerCredentials[0]!.id}
            onValueChange={(value) => value && setCredentialId(value)}
            items={providerCredentials.map((c) => ({ value: c.id, label: c.name }))}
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
        <SettingsGroupHint>
          No credential for {provider?.name} yet. Add one afterwards and these models connect to it automatically.
        </SettingsGroupHint>
      )}

      {error}
      <DialogFooter>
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
    </div>
  );
}
