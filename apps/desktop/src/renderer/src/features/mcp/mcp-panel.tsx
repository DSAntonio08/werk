import type { McpRequest, McpScope, McpServerStatus, McpView } from "@rokura/protocol";
import { CircleAlertIcon, EllipsisIcon, GlobeIcon, LogOutIcon, PowerIcon, RotateCwIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { KeyIcon, PencilIcon, PlusIcon, TerminalIcon, XIcon } from "@/components/icons";
import { InfoHint } from "@/components/info-hint";
import { ItemDetail, ItemIcon, ItemMain, ItemName, ItemRow, ItemText } from "@/components/item-row";
import { SettingsCard, SettingsGroup, SettingsGroupHead, SettingsGroupTitle } from "@/components/settings-group";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ipcErrorMessage } from "@/lib/ipc-error";
import { cn } from "@/lib/utils";
import { ServerDialog, type ServerEntry } from "./server-dialog";

/** MCP servers for a project, or the global ones and secrets when `projectId` is null. */
export function McpPanel({ projectId }: { projectId: string | null }) {
  const [view, setView] = useState<McpView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ scope: McpScope; server?: McpServerStatus } | null>(null);
  const target = projectId ? { projectId } : {};

  const send = useCallback(async (req: McpRequest) => setView(await window.rokura.mcp(req)), []);
  const run = async (req: McpRequest) => {
    try {
      await send(req);
      setError(null);
      return true;
    } catch (err) {
      setError(ipcErrorMessage(err));
      return false;
    }
  };

  useEffect(() => {
    const refresh = () => void send({ type: "mcp.list", ...(projectId ? { projectId } : {}) }).catch(() => {});
    refresh();
    return window.rokura.onMcpChanged(refresh);
  }, [send, projectId]);

  if (!view) return null;

  const save = async (scope: McpScope, entries: ServerEntry[], previous?: string) => {
    for (const { name, config } of entries) await send({ type: "mcp.save", scope, ...target, name, config });
    if (previous && !entries.some((e) => e.name === previous)) {
      await send({ type: "mcp.remove", scope, ...target, name: previous });
    }
  };

  const rowActions = (s: McpServerStatus): ServerRowActions => {
    const ref = { scope: s.scope, ...target, name: s.name };
    const own = projectId === null || s.scope === "project";
    return {
      restart: () => void run({ type: "mcp.restart", ...ref }),
      signIn: () => void run({ type: "mcp.signIn", ...ref }),
      signOut: () => void run({ type: "mcp.signOut", ...ref }),
      toggle:
        own || s.disabledInProject || s.state !== "disabled"
          ? () => void run({ type: "mcp.setDisabled", ...ref, disabled: s.state !== "disabled" })
          : undefined,
      edit: own ? () => setDialog({ scope: s.scope, server: s }) : undefined,
      remove: own
        ? () => confirm(`Remove the MCP server "${s.name}"?`) && void run({ type: "mcp.remove", ...ref })
        : undefined,
    };
  };

  const projectServers = view.servers.filter((s) => s.scope === "project");
  const globalServers = view.servers.filter((s) => s.scope === "global");
  const mine = projectId ? projectServers : globalServers;
  const addHere = () => setDialog({ scope: projectId ? "project" : "global" });

  return (
    <>
      {projectId && view.untrustedFiles.length > 0 && (
        <Alert>
          <CircleAlertIcon />
          <AlertTitle>This project's MCP servers are waiting for you</AlertTitle>
          <AlertDescription>
            {view.untrustedFiles.join(", ")} starts{" "}
            {projectServers
              .filter((s) => s.state === "untrusted")
              .map((s) => s.name)
              .join(", ")}{" "}
            on this computer. Review the servers below, then trust the file to start them. Changes to it need trusting
            again.
          </AlertDescription>
          <AlertAction>
            <Button size="sm" onClick={() => void run({ type: "mcp.trust", projectId })}>
              Trust and start
            </Button>
          </AlertAction>
        </Alert>
      )}

      <SettingsGroup>
        <SettingsGroupHead>
          <SettingsGroupTitle>{projectId ? "MCP servers" : "Servers"}</SettingsGroupTitle>
          <span className="settings-count">{mine.length}</span>
          <InfoHint>
            {projectId
              ? `Only this project's threads can use these. Saved in ${view.projectFile}; commit it to share them, with tokens kept out as \${NAME}.`
              : `Every project can use these. Saved in ${view.globalFile}.`}
          </InfoHint>
          <span className="flex-1" />
          <Button size="sm" variant="ghost" onClick={addHere}>
            <PlusIcon size={13} />
            Add server
          </Button>
        </SettingsGroupHead>
        <SettingsCard>
          {mine.length === 0 ? (
            <button type="button" className="settings-empty" onClick={addHere}>
              <span className="settings-empty-icon">
                <PlusIcon size={16} />
              </span>
              <span className="settings-empty-text">
                <span className="settings-empty-title">Add an MCP server</span>
                <span className="settings-empty-detail">
                  {projectId
                    ? "Give this project's threads tools from GitHub, a database, your docs, and more."
                    : "Give every project tools from GitHub, Linear, a browser, and more."}
                </span>
              </span>
            </button>
          ) : (
            mine.map((s) => <ServerRow key={s.name} server={s} actions={rowActions(s)} />)
          )}
        </SettingsCard>
      </SettingsGroup>

      {projectId && globalServers.length > 0 && (
        <SettingsGroup>
          <SettingsGroupHead>
            <SettingsGroupTitle>From settings</SettingsGroupTitle>
            <span className="settings-count">{globalServers.length}</span>
            <InfoHint>Servers every project gets. Turning one off here only affects this project.</InfoHint>
          </SettingsGroupHead>
          <SettingsCard>
            {globalServers.map((s) => (
              <ServerRow key={s.name} server={s} actions={rowActions(s)} />
            ))}
          </SettingsCard>
        </SettingsGroup>
      )}

      {!projectId && <Secrets view={view} run={run} />}

      {[...view.problems.map((p) => `${p.file}: ${p.error}`), ...(error ? [error] : [])].map((message) => (
        <Alert key={message} variant="destructive">
          <CircleAlertIcon />
          <AlertDescription className="whitespace-pre-wrap">{message}</AlertDescription>
        </Alert>
      ))}

      {dialog && (
        <ServerDialog
          server={dialog.server}
          where={dialog.scope === "global" ? "in every project" : "in this project"}
          onClose={() => setDialog(null)}
          onSave={(entries) => save(dialog.scope, entries, dialog.server?.name)}
        />
      )}
    </>
  );
}

interface ServerRowActions {
  restart: () => void;
  signIn: () => void;
  signOut: () => void;
  toggle?: () => void;
  edit?: () => void;
  remove?: () => void;
}

const LINK = "cursor-pointer underline decoration-dotted underline-offset-2 hover:text-ink";

type Tone = "good" | "attention" | "bad" | "quiet";

const TONE_DOT: Record<Tone, string> = {
  good: "bg-success-ink",
  attention: "bg-warning-ink",
  bad: "bg-error-ink",
  quiet: "bg-muted-ink/50",
};

/** What a server is doing, in words for someone who doesn't know what MCP is. */
function describe(s: McpServerStatus): { tone: Tone; label: string; hint?: string } {
  switch (s.state) {
    case "connected":
      return { tone: "good", label: "Connected" };
    case "starting":
      return { tone: "quiet", label: "Connecting…" };
    case "idle":
      return { tone: "quiet", label: "Ready", hint: "Connects when you send a message" };
    case "disabled":
      return { tone: "quiet", label: s.disabledInProject ? "Off in this project" : "Off" };
    case "untrusted":
      return { tone: "attention", label: "Waiting for your approval" };
    case "needs-auth":
      return {
        tone: s.error ? "bad" : "attention",
        label: s.error ? "Sign-in didn't finish" : "Sign in to connect",
        hint: s.error ?? `Rokura needs your permission to use ${s.name}`,
      };
    case "authorizing":
      return { tone: "attention", label: "Finish signing in in your browser" };
    case "error":
      return { tone: "bad", label: "Couldn't connect", hint: "Check the address or command is right, then try again." };
  }
}

/** The server's logo when the host found one, else what kind of server it is. */
function ServerIcon({ server: s }: { server: McpServerStatus }) {
  const [broken, setBroken] = useState(false);
  if (s.icon && !broken) {
    return (
      <img src={s.icon} alt="" className="size-full rounded-[inherit] object-cover" onError={() => setBroken(true)} />
    );
  }
  return s.config.url ? <GlobeIcon size={16} /> : <TerminalIcon size={16} />;
}

function ServerRow({ server: s, actions }: { server: McpServerStatus; actions: ServerRowActions }) {
  const [open, setOpen] = useState<"tools" | "details" | null>(null);
  const toggleOpen = (what: "tools" | "details") => setOpen((o) => (o === what ? null : what));
  const { tone, label, hint } = describe(s);
  const off = s.state === "disabled";
  const where = s.config.url ?? [s.config.command, ...(s.config.args ?? [])].join(" ");
  const toolCount = `${s.tools.length} ${s.tools.length === 1 ? "tool" : "tools"}`;

  const primary =
    s.state === "needs-auth"
      ? { label: "Sign in", run: actions.signIn }
      : s.state === "error"
        ? { label: "Try again", run: actions.restart }
        : off && actions.toggle
          ? { label: "Turn on", run: actions.toggle }
          : null;

  return (
    <ItemRow>
      <ItemMain>
        <ItemIcon
          className={cn(s.icon && "overflow-hidden border border-hairline-soft", off && "opacity-60 grayscale")}
        >
          <ServerIcon server={s} />
        </ItemIcon>
        <ItemText>
          <ItemName className={off ? "text-muted-ink" : undefined}>{s.name}</ItemName>
          <span className="flex min-w-0 items-center gap-1.5 type-caption text-muted-ink [--text-caption-size:11px]">
            <span className={`size-1.5 shrink-0 rounded-full ${TONE_DOT[tone]}`} />
            <span className={cn("truncate", tone === "bad" && "text-error-ink")}>{label}</span>
            {(hint || s.overridesGlobal) && (
              <InfoHint size={12}>
                {hint}
                {hint && s.overridesGlobal && " "}
                {s.overridesGlobal && `Replaces the ${s.name} server from settings in this project.`}
              </InfoHint>
            )}
            {s.state === "error" && s.error && (
              <>
                <span aria-hidden>·</span>
                <button
                  type="button"
                  className={LINK}
                  aria-expanded={open === "details"}
                  onClick={() => toggleOpen("details")}
                >
                  {open === "details" ? "Hide details" : "Details"}
                </button>
              </>
            )}
            {s.state === "connected" && s.tools.length > 0 && (
              <>
                <span aria-hidden>·</span>
                <button
                  type="button"
                  className={LINK}
                  aria-expanded={open === "tools"}
                  onClick={() => toggleOpen("tools")}
                >
                  {open === "tools" ? "Hide tools" : toolCount}
                </button>
              </>
            )}
            {s.state === "authorizing" && (
              <>
                <span aria-hidden>·</span>
                <button type="button" className={LINK} onClick={actions.signIn}>
                  Open it again
                </button>
              </>
            )}
          </span>
        </ItemText>
        {primary && (
          <Button size="sm" variant={off ? "outline" : "default"} onClick={primary.run}>
            {primary.label}
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button size="icon-sm" variant="ghost" title="More" aria-label={`More for ${s.name}`} />}
          >
            <EllipsisIcon size={15} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-44">
            {s.state === "connected" && (
              <DropdownMenuItem onClick={actions.restart}>
                <RotateCwIcon />
                Reconnect
              </DropdownMenuItem>
            )}
            {s.signedIn && s.state !== "authorizing" && (
              <DropdownMenuItem onClick={actions.signOut}>
                <LogOutIcon />
                Sign out
              </DropdownMenuItem>
            )}
            {actions.toggle && !off && (
              <DropdownMenuItem onClick={actions.toggle}>
                <PowerIcon />
                Turn off
              </DropdownMenuItem>
            )}
            {actions.edit && (
              <DropdownMenuItem onClick={actions.edit}>
                <PencilIcon size={13} />
                Edit
              </DropdownMenuItem>
            )}
            {actions.remove && (
              <DropdownMenuItem variant="destructive" onClick={actions.remove}>
                <XIcon size={13} />
                Remove
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </ItemMain>

      {open === "details" && s.error && (
        <pre className="ml-12 max-h-40 overflow-auto rounded-(--radius-control) bg-surface-card px-3 py-2 whitespace-pre-wrap font-mono text-[11px] text-error-ink">
          {where ? `${where}\n\n` : ""}
          {s.error}
        </pre>
      )}

      {open === "tools" && (
        <ul className="ml-12 flex flex-col gap-2 rounded-(--radius-control) bg-surface-card px-3 py-2.5">
          {s.tools.map((t) => (
            <li key={t.name} className="flex flex-col gap-0.5">
              <span className="type-small font-medium text-ink">{t.name}</span>
              {t.description && (
                <span className="line-clamp-2 type-caption text-muted-ink [--text-caption-size:11px]">
                  {t.description}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </ItemRow>
  );
}

function Secrets({ view, run }: { view: McpView; run: (req: McpRequest) => Promise<boolean> }) {
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  if (!view.canSaveSecrets) return null;
  return (
    <SettingsGroup>
      <SettingsGroupHead>
        <SettingsGroupTitle>Secrets</SettingsGroupTitle>
        <span className="settings-count">{view.secrets.length}</span>
        <InfoHint>
          Tokens for server configs: write {"${NAME}"} in a command, environment value or header. Encrypted with your OS
          keychain; environment variables of the same name work too.
        </InfoHint>
      </SettingsGroupHead>
      <SettingsCard>
        {view.secrets.map((secret) => (
          <ItemRow key={secret}>
            <ItemMain>
              <ItemIcon>
                <KeyIcon size={16} />
              </ItemIcon>
              <ItemText>
                <ItemName className="font-mono">{secret}</ItemName>
                <ItemDetail>Saved</ItemDetail>
              </ItemText>
              <Button
                size="icon-sm"
                variant="ghost"
                title={`Delete ${secret}`}
                onClick={() =>
                  confirm(`Delete the secret ${secret}?`) &&
                  void run({ type: "mcp.setSecret", name: secret, value: null })
                }
              >
                <XIcon size={13} />
              </Button>
            </ItemMain>
          </ItemRow>
        ))}
        <ItemRow>
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run({ type: "mcp.setSecret", name: name.trim(), value }).then((saved) => {
                if (!saved) return;
                setName("");
                setValue("");
              });
            }}
          >
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="GITHUB_TOKEN"
              aria-label="Secret name"
              className="font-mono"
              spellCheck={false}
            />
            <Input
              type="password"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="Value"
              aria-label="Secret value"
              autoComplete="off"
            />
            <Button type="submit" size="sm" disabled={!name.trim() || !value}>
              Save
            </Button>
          </form>
        </ItemRow>
      </SettingsCard>
    </SettingsGroup>
  );
}
