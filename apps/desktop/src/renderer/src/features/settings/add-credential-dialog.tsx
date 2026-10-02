import type { AdapterKind, CredentialInput, ProviderInfo } from "@shared/api";
import { CircleAlertIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Field, FieldDescription, FieldLabel } from "@/components/field";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const CUSTOM = "custom";
const PINNED = ["anthropic", "openai"];

const ADAPTERS: { value: AdapterKind; label: string }[] = [
  { value: "openai-compatible", label: "OpenAI-compatible" },
  { value: "openai", label: "OpenAI" },
  { value: "anthropic", label: "Anthropic" },
];

/** Saves a key and endpoint that models can then point to. */
export function AddCredentialDialog({
  onClose,
  onAdd,
}: {
  onClose: () => void;
  onAdd: (input: CredentialInput) => Promise<void>;
}) {
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [providerId, setProviderId] = useState("anthropic");
  const [adapter, setAdapter] = useState<AdapterKind>("openai-compatible");
  const [name, setName] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [baseURL, setBaseURL] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void window.rokura.getProviders().then(setProviders);
  }, []);

  const provider = providers.find((p) => p.id === providerId);
  const custom = providerId === CUSTOM;
  const effectiveAdapter = custom ? adapter : (provider?.adapter ?? "openai");
  const needsURL = effectiveAdapter === "openai-compatible";

  // Presets first, then a generic endpoint, then everything else alphabetically.
  const { pinned, others } = useMemo(
    () => ({
      pinned: PINNED.flatMap((id) => providers.filter((p) => p.id === id)),
      others: providers.filter((p) => !PINNED.includes(p.id)),
    }),
    [providers],
  );

  const choose = (id: string | null) => {
    if (!id) return;
    setProviderId(id);
    setBaseURL("");
  };

  const valid = apiKey.trim() && (!custom || !needsURL || baseURL.trim()) && (custom || provider);

  const submit = async () => {
    if (!valid) return;
    try {
      await onAdd({ name, providerId, adapter: custom ? adapter : undefined, baseURL: baseURL || undefined, apiKey });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "")
          : String(err),
      );
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>Add a credential</DialogTitle>
            <DialogDescription>
              A key and endpoint that any of your models can use. Encrypted with your OS keychain.
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="credential-provider">Provider</FieldLabel>
            <Select value={providerId} onValueChange={choose}>
              <SelectTrigger id="credential-provider" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pinned.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
                <SelectItem value={CUSTOM}>Custom endpoint</SelectItem>
                {others.length > 0 && (
                  <SelectGroup>
                    <SelectLabel>More providers</SelectLabel>
                    {others.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
              </SelectContent>
            </Select>
          </Field>
          {custom && (
            <Field>
              <FieldLabel htmlFor="credential-adapter">API type</FieldLabel>
              <Select value={adapter} onValueChange={(value) => value && setAdapter(value as AdapterKind)}>
                <SelectTrigger id="credential-adapter" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ADAPTERS.map((a) => (
                    <SelectItem key={a.value} value={a.value}>
                      {a.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <Field>
            <FieldLabel htmlFor="credential-name">Name</FieldLabel>
            <Input
              id="credential-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={custom ? "My endpoint" : (provider?.name ?? "")}
            />
            <FieldDescription>How you'll recognize it in the list.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="credential-key">API key</FieldLabel>
            <Input
              id="credential-key"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
          {(custom || needsURL || provider?.baseURL) && (
            <Field>
              <FieldLabel htmlFor="credential-url">Base URL</FieldLabel>
              <Input
                id="credential-url"
                value={baseURL}
                onChange={(e) => setBaseURL(e.target.value)}
                placeholder={provider?.baseURL ?? "https://api.example.com/v1"}
                spellCheck={false}
              />
              <FieldDescription>
                {custom || !provider?.baseURL
                  ? "Must use https://, except for a server on this computer (http://localhost)."
                  : "Filled in for this provider. Change it only for a proxy or regional endpoint you trust: the key is sent there."}
              </FieldDescription>
            </Field>
          )}
          {error && (
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!valid}>
              Add credential
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
