import { McpServerConfig, McpServerName, type McpServerStatus } from "@rokura/protocol";
import { CircleAlertIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Field, FieldLabel } from "@/components/field";
import { PlusIcon, TrashIcon } from "@/components/icons";
import { InfoHint } from "@/components/info-hint";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ipcErrorMessage } from "@/lib/ipc-error";

export interface ServerEntry {
  name: string;
  config: McpServerConfig;
}

type Mode = "command" | "url" | "json";

/** Adds servers, or edits `server` when given. Saving several at once is possible by pasting an `mcpServers` object. */
export function ServerDialog({
  server,
  where,
  onClose,
  onSave,
}: {
  server?: McpServerStatus;
  /** "for every project" or "for this project", for the description. */
  where: string;
  onClose: () => void;
  onSave: (entries: ServerEntry[]) => Promise<void>;
}) {
  const config = server?.config;
  const [mode, setMode] = useState<Mode>(config?.command ? "command" : "url");
  const [name, setName] = useState(server?.name ?? "");
  const [commandLine, setCommandLine] = useState(config?.command ? joinCommand(config.command, config.args) : "");
  const [env, setEnv] = useState(() => toRows(config?.env));
  const [url, setUrl] = useState(config?.url ?? "");
  const [headers, setHeaders] = useState(() => toRows(config?.headers));
  const [json, setJson] = useState("");
  const [error, setError] = useState<string | null>(null);

  const entries = (): ServerEntry[] => {
    if (mode === "json") return parseJson(json, name);
    const keep = config?.disabled ? { disabled: true } : {};
    let draft: unknown;
    if (mode === "command") {
      const [command, ...args] = splitCommand(commandLine);
      draft = { ...keep, command, args, env: fromRows(env, "environment variable") };
    } else {
      draft = { ...keep, url: url.trim(), headers: fromRows(headers, "header") };
    }
    return [{ name: checkName(name), config: checkConfig(draft) }];
  };

  const submit = async () => {
    try {
      await onSave(entries());
      onClose();
    } catch (err) {
      setError(ipcErrorMessage(err));
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg" onKeyDown={(e) => e.stopPropagation()}>
        <form
          className="contents"
          onSubmit={(e) => {
            // The dialog may sit inside another form, e.g. the project page.
            e.preventDefault();
            e.stopPropagation();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{server ? `Edit ${server.name}` : "Add an MCP server"}</DialogTitle>
            <DialogDescription>
              Its tools become available to the agent {where}. Servers started with a command run on this computer as
              you, outside the sandbox.
            </DialogDescription>
          </DialogHeader>
          <Tabs value={mode} onValueChange={(value) => setMode(value as Mode)}>
            <TabsList>
              <TabsTrigger value="url">URL</TabsTrigger>
              <TabsTrigger value="command">Command</TabsTrigger>
              {!server && <TabsTrigger value="json">Paste JSON</TabsTrigger>}
            </TabsList>
          </Tabs>
          <Field>
            <HintedLabel
              htmlFor="mcp-name"
              hint={
                mode === "json"
                  ? "Only needed when the JSON is a single server's entry."
                  : "Letters, digits, - and _. The agent sees its tools as mcp__name__tool."
              }
            >
              Name
            </HintedLabel>
            <Input
              id="mcp-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="github"
              spellCheck={false}
              autoFocus
            />
          </Field>
          {mode === "command" && (
            <>
              <Field>
                <HintedLabel
                  htmlFor="mcp-command"
                  hint="Runs on this computer in your home folder, or the project's first folder for project servers."
                >
                  Command
                </HintedLabel>
                <Input
                  id="mcp-command"
                  value={commandLine}
                  onChange={(e) => setCommandLine(e.target.value)}
                  placeholder="npx -y @modelcontextprotocol/server-github"
                  className="font-mono"
                  spellCheck={false}
                />
              </Field>
              <Field>
                <HintedLabel hint={`Passed to the command. Write \${NAME} in a value to use a saved secret.`}>
                  Environment variables
                </HintedLabel>
                <PairRows rows={env} onChange={setEnv} addLabel="Add environment variable" />
              </Field>
            </>
          )}
          {mode === "url" && (
            <>
              <Field>
                <FieldLabel htmlFor="mcp-url">URL</FieldLabel>
                <Input
                  id="mcp-url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://mcp.example.com/mcp"
                  spellCheck={false}
                />
              </Field>
              <Field>
                <HintedLabel
                  hint={`Optional. Leave empty for servers you sign in to; you'll get a Sign in button. For a token, add Authorization with Bearer \${NAME} to use a saved secret.`}
                >
                  Headers
                </HintedLabel>
                <PairRows rows={headers} onChange={setHeaders} addLabel="Add header" keyPlaceholder="Name" />
              </Field>
            </>
          )}
          {mode === "json" && (
            <Field>
              <HintedLabel
                htmlFor="mcp-json"
                hint="The snippet from a server's README, in the format Claude, Cursor and others use."
              >
                Configuration
              </HintedLabel>
              <Textarea
                id="mcp-json"
                value={json}
                onChange={(e) => setJson(e.target.value)}
                placeholder={'{ "mcpServers": { "github": { "command": "npx", "args": ["-y", "…"] } } }'}
                className="font-mono"
                rows={8}
                spellCheck={false}
              />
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
            <Button type="submit">{server ? "Save" : "Add server"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function checkName(name: string): string {
  const parsed = McpServerName.safeParse(name.trim());
  if (!parsed.success) throw new Error(name.trim() ? parsed.error.issues[0]!.message : "Give the server a name.");
  return parsed.data;
}

function checkConfig(value: unknown, name?: string): McpServerConfig {
  const parsed = McpServerConfig.safeParse(value);
  if (!parsed.success) throw new Error(`${name ? `"${name}": ` : ""}${parsed.error.issues[0]!.message}`);
  return parsed.data;
}

/** Accepts `{ "mcpServers": {…} }`, a map of servers, or one server's entry. */
function parseJson(text: string, name: string): ServerEntry[] {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("That isn't valid JSON.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected a JSON object.");
  const obj = value as Record<string, unknown>;
  if ("command" in obj || "url" in obj) return [{ name: checkName(name), config: checkConfig(obj) }];
  const servers = (obj.mcpServers ?? obj) as Record<string, unknown>;
  const entries = Object.entries(servers).map(([n, c]) => ({ name: checkName(n), config: checkConfig(c, n) }));
  if (entries.length === 0) throw new Error("No servers found in the JSON.");
  return entries;
}

/** Splits a command line on spaces, keeping quoted parts together. */
function splitCommand(line: string): string[] {
  const parts = [...line.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]!);
  if (parts.length === 0) throw new Error("Enter the command that starts the server.");
  return parts;
}

function joinCommand(command: string, args: string[] = []): string {
  return [command, ...args].map((p) => (/[\s"']/.test(p) || p === "" ? JSON.stringify(p) : p)).join(" ");
}

type Row = { id: number; key: string; value: string };

let nextRowId = 0;
const emptyRow = (): Row => ({ id: nextRowId++, key: "", value: "" });

function toRows(vars: Record<string, string> | undefined): Row[] {
  const rows = Object.entries(vars ?? {}).map(([key, value]) => ({ ...emptyRow(), key, value }));
  return rows.length > 0 ? rows : [emptyRow()];
}

function fromRows(rows: Row[], what: string): Record<string, string> | undefined {
  const filled = rows.filter((r) => r.key.trim() || r.value.trim());
  if (filled.length === 0) return undefined;
  return Object.fromEntries(
    filled.map((r) => {
      if (!r.key.trim()) throw new Error(`Give the ${what} with the value "${r.value}" a name.`);
      return [r.key.trim(), r.value.trim()];
    }),
  );
}

function PairRows({
  rows,
  onChange,
  addLabel,
  keyPlaceholder = "Key",
}: {
  rows: Row[];
  onChange: (rows: Row[]) => void;
  addLabel: string;
  keyPlaceholder?: string;
}) {
  const update = (id: number, patch: Partial<Row>) => onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const remove = (id: number) => {
    const rest = rows.filter((r) => r.id !== id);
    onChange(rest.length > 0 ? rest : [emptyRow()]);
  };
  return (
    <div className="grid gap-2">
      {rows.map((r) => (
        <div key={r.id} className="flex items-center gap-2">
          <Input
            value={r.key}
            onChange={(e) => update(r.id, { key: e.target.value })}
            placeholder={keyPlaceholder}
            aria-label={keyPlaceholder}
            spellCheck={false}
          />
          <Input
            value={r.value}
            onChange={(e) => update(r.id, { value: e.target.value })}
            placeholder="Value"
            aria-label="Value"
            autoComplete="off"
            spellCheck={false}
          />
          <Button
            size="icon-sm"
            variant="ghost"
            title="Remove"
            className="shrink-0 text-muted-foreground"
            onClick={() => remove(r.id)}
          >
            <TrashIcon size={14} />
          </Button>
        </div>
      ))}
      <Button
        variant="secondary"
        className="w-full text-muted-foreground"
        onClick={() => onChange([...rows, emptyRow()])}
      >
        <PlusIcon size={13} />
        {addLabel}
      </Button>
    </div>
  );
}

function HintedLabel({ htmlFor, hint, children }: { htmlFor?: string; hint: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-1">
      <FieldLabel htmlFor={htmlFor}>{children}</FieldLabel>
      <InfoHint size={13}>{hint}</InfoHint>
    </div>
  );
}
