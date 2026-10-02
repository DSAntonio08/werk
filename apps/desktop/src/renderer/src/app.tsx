import type { ApprovalPolicy } from "@rokura/protocol";
import type { AppSettings, Project, SessionInfo, Workspace } from "@shared/api";
import { CircleAlertIcon } from "lucide-react";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { ChipSelect } from "@/components/chip-select";
import { CodeBlock, languageFor } from "@/components/code-block";
import { FileTree } from "@/components/file-tree";
import {
  ArrowUpIcon,
  CheckIcon,
  ChevronRightIcon,
  ComposeIcon,
  EffortIcon,
  FolderIcon,
  SettingsIcon,
  ShieldIcon,
  SidebarIcon,
  SpinnerIcon,
  StopIcon,
  TerminalIcon,
  XIcon,
} from "@/components/icons";
import { Markdown } from "@/components/markdown";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ContextPanel, ContextToggle } from "@/features/context-meter";
import { NewThread, StartError, Welcome } from "@/features/home";
import { artifactDetail, ProjectPage } from "@/features/projects";
import { POLICIES, SETTINGS_TABS, SettingsPage, type SettingsTabId } from "@/features/settings";
import { Sidebar } from "@/features/sidebar";
import { emptyTranscript, type Item, reduce } from "@/features/transcript";
import { capitalize, effortBars } from "@/lib/model-format";
import { cn } from "@/lib/utils";

const SIDEBAR_KEY = "rokura.sidebar";

const ADD_MODEL = "__add-model";

export function App() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [transcript, dispatch] = useReducer(reduce, emptyTranscript);
  const [showSettings, setShowSettings] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>("models");
  /** undefined: not shown; null: creating a new project. */
  const [editingProject, setEditingProject] = useState<Project | null | undefined>(undefined);
  const [draft, setDraft] = useState<{ text: string }>();
  const [sidebarOpen, setSidebarOpen] = useState(() => localStorage.getItem(SIDEBAR_KEY) !== "hidden");
  const toggleSidebar = () => {
    localStorage.setItem(SIDEBAR_KEY, sidebarOpen ? "hidden" : "shown");
    setSidebarOpen(!sidebarOpen);
  };
  // Background threads keep streaming events; only the open thread's belong in the transcript.
  const openThread = useRef<string | null>(null);
  const openProject = useRef<string | null>(null);

  useEffect(() => {
    const showSession = (info: SessionInfo) => {
      openThread.current = info.threadId;
      openProject.current = info.projectId;
      setSession(info);
      setDraft(undefined);
      setEditingProject(undefined);
      dispatch({ type: "load", events: info.events });
    };
    void window.rokura.getSettings().then((s) => {
      setSettings(s);
      if (s.models.every((m) => m.keySource === "missing")) setShowSettings(true);
    });
    void window.rokura.getWorkspace().then(setWorkspace);
    void window.rokura.getSession().then(showSession);
    const offEvent = window.rokura.onEvent((event) => {
      if (event.sessionId === openThread.current) dispatch({ type: "event", event });
    });
    const offSession = window.rokura.onSessionChanged((info) => {
      // Changing settings refreshes the session too; only navigating elsewhere should leave the settings page.
      if (info.threadId !== openThread.current || info.projectId !== openProject.current) setShowSettings(false);
      showSession(info);
    });
    const offWorkspace = window.rokura.onWorkspaceChanged(setWorkspace);
    return () => {
      offEvent();
      offSession();
      offWorkspace();
    };
  }, []);

  const send = useCallback(async (text: string) => {
    setDraft(undefined);
    try {
      await window.rokura.send({ type: "session.message", text });
    } catch (err) {
      dispatch({ type: "error", text: cleanIpcError(err) });
    }
  }, []);

  const answer = useCallback(async (requestId: string, approved: boolean, note?: string) => {
    await window.rokura.send({ type: "approval.respond", requestId, decision: approved ? "approve" : "reject", note });
  }, []);

  if (!settings || !workspace || !session) return null;

  const project = workspace.projects.find((p) => p.id === session.projectId);
  const thread = workspace.threads.find((t) => t.id === session.threadId);
  const currentModel = settings.models.find((m) => m.id === session.modelId);
  const ready = Boolean(project && !session.error);
  const showingProjectPage = editingProject !== undefined || showSettings;
  const closeProjectPage = () => setEditingProject(undefined);
  // Settings overlays the current view, so closing it returns to where the user was.
  const openSettings = () => setShowSettings(true);
  const newThread = () => project && void window.rokura.newThread(project.id);
  const editProject = () => project && setEditingProject(project);

  const composer = (docked: boolean) => (
    <Composer
      docked={docked}
      draft={draft}
      disabled={!ready}
      running={transcript.running}
      onSend={send}
      onStop={() => void window.rokura.send({ type: "session.cancel" })}
      left={
        <>
          {settings.models.length > 0 && (
            <ChipSelect
              title={session.modelLabel ?? "Model"}
              label={currentModel?.name ?? "Choose a model"}
              value={session.modelId ?? ""}
              aria-label="Model"
              onValueChange={async (value) => {
                if (value === ADD_MODEL) {
                  setSettingsTab("models");
                  openSettings();
                  return;
                }
                setSettings(await window.rokura.selectModel(value));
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
          {currentModel?.reasoning && currentModel.effort && (
            <ChipSelect
              icon={<EffortIcon bars={effortBars(currentModel.reasoning, currentModel.effort)} size={12} />}
              title="Reasoning effort"
              label={
                currentModel.reasoning.via === "toggle"
                  ? `Reasoning ${currentModel.effort}`
                  : capitalize(currentModel.effort)
              }
              value={currentModel.effort}
              aria-label="Reasoning effort"
              onValueChange={async (value) =>
                setSettings(await window.rokura.updateModel(currentModel.id, { effort: value }))
              }
              options={currentModel.reasoning.levels.map((l) => ({
                value: l,
                label: currentModel.reasoning!.via === "toggle" ? `Reasoning ${l}` : capitalize(l),
              }))}
            />
          )}
          <ChipSelect
            icon={<ShieldIcon size={12} />}
            title="Approval policy"
            label={POLICIES.find((p) => p.value === settings.policy)?.label}
            value={settings.policy}
            aria-label="Approval policy"
            onValueChange={async (value) =>
              setSettings(await window.rokura.updateSettings({ policy: value as ApprovalPolicy }))
            }
            options={POLICIES.map((p) => ({ value: p.value, label: p.label }))}
          />
        </>
      }
      above={
        contextOpen && session.contextWindow ? (
          <ContextPanel
            contextTokens={transcript.contextTokens}
            contextWindow={session.contextWindow}
            breakdown={transcript.contextBreakdown}
            onNewChat={newThread}
          />
        ) : null
      }
      right={
        session.contextWindow ? (
          <ContextToggle
            contextTokens={transcript.contextTokens}
            contextWindow={session.contextWindow}
            open={contextOpen}
            onToggle={() => setContextOpen((open) => !open)}
          />
        ) : null
      }
    />
  );

  return (
    <div className={cn("app", !sidebarOpen && "app-sidebar-hidden")}>
      {/* Stays mounted so it can slide; inert keeps the hidden sidebar out of tab order. */}
      <div className="sidebar-shell" inert={!sidebarOpen}>
        <Sidebar
          workspace={workspace}
          creatingProject={editingProject === null}
          onNewProject={() => {
            setShowSettings(false);
            setEditingProject(null);
          }}
          onEditProject={(p) => {
            setShowSettings(false);
            setEditingProject(p);
          }}
          onOpenSettings={() => openSettings()}
          onCollapse={toggleSidebar}
          settingsTab={showSettings ? settingsTab : null}
          onSettingsTab={setSettingsTab}
          onCloseSettings={() => setShowSettings(false)}
        />
      </div>

      <div className="main">
        <header className="titlebar">
          <span className="sidebar-reveal" inert={sidebarOpen}>
            <Button variant="ghost" size="icon-sm" onClick={toggleSidebar} title="Show sidebar">
              <SidebarIcon size={15} />
            </Button>
          </span>
          {showSettings ? (
            <div className="breadcrumb">
              <span className="breadcrumb-static">
                <SettingsIcon size={14} />
                <span className="breadcrumb-text">Settings</span>
              </span>
              <ChevronRightIcon size={12} className="breadcrumb-sep" />
              <span className="breadcrumb-text breadcrumb-thread">
                {SETTINGS_TABS.find((t) => t.id === settingsTab)?.label}
              </span>
            </div>
          ) : (
            project && (
              <div className="breadcrumb">
                <button
                  type="button"
                  className="breadcrumb-project"
                  onClick={editProject}
                  title={project.artifacts.map(artifactDetail).join("\n")}
                >
                  <FolderIcon size={14} />
                  <span className="breadcrumb-text">{project.name}</span>
                </button>
                <ChevronRightIcon size={12} className="breadcrumb-sep" />
                <span className="breadcrumb-text breadcrumb-thread">{thread?.title ?? "New thread"}</span>
              </div>
            )
          )}
          <div className="spacer" />
          {project && (
            <Button variant="ghost" size="icon-sm" onClick={newThread} title="New thread">
              <ComposeIcon size={15} />
            </Button>
          )}
          {!sidebarOpen && (
            <Button variant="ghost" size="icon-sm" onClick={() => openSettings()} title="Settings">
              <SettingsIcon size={15} />
            </Button>
          )}
        </header>

        <main className="transcript">
          {showSettings ? (
            <SettingsPage
              settings={settings}
              tab={settingsTab}
              onClose={() => setShowSettings(false)}
              onSave={async (update) => {
                setSettings(await window.rokura.updateSettings(update));
              }}
              onCredentials={{
                add: async (input) => void setSettings(await window.rokura.addCredential(input)),
                update: async (id, update) => void setSettings(await window.rokura.updateCredential(id, update)),
                remove: async (id) => void setSettings(await window.rokura.removeCredential(id)),
              }}
              onModels={{
                add: async (inputs) => void setSettings(await window.rokura.addModels(inputs)),
                update: async (id, update) => void setSettings(await window.rokura.updateModel(id, update)),
                remove: async (id) => void setSettings(await window.rokura.removeModel(id)),
              }}
            />
          ) : showingProjectPage ? (
            <ProjectPage
              key={editingProject?.id ?? "new"}
              project={editingProject ?? undefined}
              onClose={closeProjectPage}
            />
          ) : !project ? (
            <Welcome onCreateProject={() => setEditingProject(null)} />
          ) : session.error && transcript.items.length === 0 ? (
            <StartError
              error={session.error}
              source={session.errorSource}
              onOpenSettings={() => openSettings()}
              onEditProject={editProject}
            />
          ) : transcript.items.length === 0 ? (
            <NewThread
              project={project}
              recent={workspace.threads.filter((t) => t.projectId === project.id).slice(0, 4)}
              sandbox={session.sandbox}
              composer={composer(false)}
              onPick={(text) => setDraft({ text })}
            />
          ) : (
            <TranscriptView items={transcript.items} running={transcript.running} onAnswer={answer} />
          )}
        </main>

        {!showingProjectPage && project && session.error && transcript.items.length > 0 && (
          <div className="composer-dock">
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertDescription>{session.error}</AlertDescription>
            </Alert>
          </div>
        )}

        {!showingProjectPage && project && !session.error && transcript.items.length > 0 && composer(true)}
      </div>
    </div>
  );
}

function TranscriptView({
  items,
  running,
  onAnswer,
}: {
  items: Item[];
  running: boolean;
  onAnswer: (requestId: string, approved: boolean, note?: string) => void;
}) {
  const end = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll whenever new items arrive
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [items]);

  return (
    <div className="items">
      {groupItems(items).map((item) => {
        switch (item.kind) {
          case "activity":
            return <ActivityGroup key={item.id} items={item.items} />;
          case "user":
            return (
              <div key={item.id} className="msg msg-user">
                {item.text}
              </div>
            );
          case "assistant":
            return (
              <div key={item.id} className="msg-assistant">
                <Markdown text={item.text} />
              </div>
            );
          case "approval":
            return <ApprovalCard key={item.id} item={item} onAnswer={onAnswer} />;
          case "notice":
            return (
              <Alert key={item.id} variant={item.tone === "error" ? "destructive" : "default"}>
                {item.tone === "error" && <CircleAlertIcon />}
                <AlertDescription>{item.text}</AlertDescription>
              </Alert>
            );
          default:
            return null;
        }
      })}
      {running && (
        <div className="thinking">
          <SpinnerIcon size={14} />
          Working…
        </div>
      )}
      <div ref={end} />
    </div>
  );
}

type ActivityItem = Extract<Item, { kind: "tool" | "approval" }>;
type Grouped = Exclude<Item, { kind: "tool" }> | { kind: "activity"; id: string; items: ActivityItem[] };

/** Folds runs of tool calls (and already-answered approvals) into one collapsible line; pending approvals stay prominent. */
function groupItems(items: Item[]): Grouped[] {
  const out: Grouped[] = [];
  for (const item of items) {
    const quiet = item.kind === "tool" || (item.kind === "approval" && item.status !== "pending");
    if (!quiet) {
      out.push(item as Grouped);
      continue;
    }
    const last = out.at(-1);
    if (last?.kind === "activity") last.items.push(item as ActivityItem);
    else out.push({ kind: "activity", id: `activity-${item.id}`, items: [item as ActivityItem] });
  }
  return out;
}

const TOOL_VERBS: Record<string, [string, string]> = {
  read_file: ["read", "file"],
  list_files: ["listed", "folder"],
  run_command: ["ran", "command"],
  search: ["searched", "time"],
  grep: ["searched", "time"],
  write_file: ["wrote", "file"],
  edit_file: ["edited", "file"],
};

function activityLabel(items: ActivityItem[]): string {
  const counts = new Map<string, number>();
  for (const i of items) if (i.kind === "tool") counts.set(i.tool, (counts.get(i.tool) ?? 0) + 1);
  const parts = [...counts].map(([tool, n]) => {
    const [verb, noun] = TOOL_VERBS[tool] ?? [tool.replace(/_/g, " "), "time"];
    return `${verb} ${n} ${noun}${n === 1 ? "" : "s"}`;
  });
  const text = parts.join(", ") || "Reviewed changes";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function ActivityGroup({ items }: { items: ActivityItem[] }) {
  const tools = items.filter((i): i is Extract<Item, { kind: "tool" }> => i.kind === "tool");
  const running = tools.some((t) => t.status === "running");
  const failed = tools.filter((t) => t.status === "error").length;
  return (
    <details className="activity">
      <summary>
        <ChevronRightIcon size={12} className="activity-chevron" />
        <span className="activity-label">{activityLabel(items)}</span>
        {running ? (
          <span className="activity-meta">
            <SpinnerIcon size={11} />
          </span>
        ) : failed > 0 ? (
          <span className="activity-meta activity-failed">{failed} failed</span>
        ) : null}
      </summary>
      <div className="activity-body">
        {items.map((item) =>
          item.kind === "tool" ? <ToolRow key={item.id} item={item} /> : <ResolvedApproval key={item.id} item={item} />,
        )}
      </div>
    </details>
  );
}

function ResolvedApproval({ item }: { item: Extract<Item, { kind: "approval" }> }) {
  const { action } = item;
  const verdict = item.status === "approved" ? "Approved" : "Rejected";
  return (
    <div className={cn("tool", "approval-line", item.status === "rejected" && "approval-line-rejected")}>
      <div className="approval-line-row">
        <span className="tool-status">
          {item.status === "approved" ? <CheckIcon size={12} /> : <XIcon size={12} />}
        </span>
        <span className="tool-name">{verdict}</span>
        <span className="tool-detail">{action.kind === "exec" ? action.command : action.path}</span>
      </div>
    </div>
  );
}

function ToolRow({ item }: { item: Extract<Item, { kind: "tool" }> }) {
  const icon =
    item.status === "running" ? (
      <SpinnerIcon size={12} />
    ) : item.status === "ok" ? (
      <CheckIcon size={12} />
    ) : (
      <XIcon size={12} />
    );
  return (
    <details className={cn("tool", `tool-${item.status}`)}>
      <summary>
        <span className="tool-status">{icon}</span>
        <span className="tool-name">{item.tool}</span>
        <span className="tool-detail">{item.summary ?? describeInput(item.input)}</span>
        <ChevronRightIcon size={12} className="tool-chevron" />
      </summary>
      {item.tool === "read_file" && item.status === "ok" ? (
        <FileExcerpt output={item.output} path={describeInput(item.input)} />
      ) : item.tool === "list_files" && item.status === "ok" ? (
        <FileTree output={item.output} />
      ) : (
        <pre className="code">{item.output || JSON.stringify(item.input, null, 2)}</pre>
      )}
    </details>
  );
}

const NUMBERED_LINE = /^\s*(\d+)\|(.*)$/;

/** read_file output is "    12|code" lines, optionally followed by a "[N more lines…]" note. */
function FileExcerpt({ output, path }: { output: string; path: string }) {
  const lines = output.split("\n");
  const matches = lines.map((l) => NUMBERED_LINE.exec(l));
  const first = matches.findIndex(Boolean);
  if (first === -1) return <pre className="code">{output}</pre>;

  let end = first;
  while (end < matches.length && matches[end]) end++;
  const code = matches
    .slice(first, end)
    .map((m) => m![2])
    .join("\n");
  const note = lines.slice(end).join("\n").trim();

  return (
    <div className="file-excerpt">
      <CodeBlock code={code} language={languageFor(path)} startingLineNumber={Number(matches[first]![1])} />
      {note && <p className="code-note">{note}</p>}
    </div>
  );
}

function ApprovalCard({
  item,
  onAnswer,
}: {
  item: Extract<Item, { kind: "approval" }>;
  onAnswer: (requestId: string, approved: boolean, note?: string) => void;
}) {
  const [note, setNote] = useState("");
  const { action } = item;
  const pending = item.status === "pending";

  return (
    <div className={cn("approval", `approval-${item.status}`)}>
      <div className="approval-header">
        <span className="approval-icon">
          {action.kind === "exec" ? <TerminalIcon size={12} /> : <ShieldIcon size={12} />}
        </span>
        <span className="approval-title">
          {action.kind === "exec" ? "Run this command?" : `${pending ? "Apply" : "Change to"} ${action.path}`}
        </span>
        {pending ? (
          <Badge variant="warning">Needs approval</Badge>
        ) : (
          <Badge variant={item.status === "approved" ? "success" : "secondary"}>
            {item.status === "approved" ? "Approved" : "Rejected"}
          </Badge>
        )}
      </div>
      {action.kind === "exec" ? (
        <pre className="code">{action.command}</pre>
      ) : (
        <pre className="code diff">
          {action.preview.split("\n").map((line, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: diff lines repeat and never reorder
            <div key={i} className={line.startsWith("+ ") ? "add" : line.startsWith("- ") ? "del" : ""}>
              {line}
            </div>
          ))}
        </pre>
      )}
      {pending && (
        <div className="approval-actions">
          <Input
            className="min-w-0 flex-1"
            placeholder="Optional feedback if rejecting…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onAnswer(item.id, false, note || undefined)}
          />
          <Button variant="outline" size="sm" onClick={() => onAnswer(item.id, false, note || undefined)}>
            Reject
          </Button>
          <Button size="sm" onClick={() => onAnswer(item.id, true)} autoFocus>
            Approve
          </Button>
        </div>
      )}
    </div>
  );
}

function Composer({
  disabled,
  running,
  onSend,
  onStop,
  left,
  above,
  right,
  draft,
  docked = true,
}: {
  disabled: boolean;
  running: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  /** Controls in the bottom-left of the composer, e.g. model and policy. */
  left?: React.ReactNode;
  /** Shown directly above the text box, e.g. context usage. */
  above?: React.ReactNode;
  /** Status shown just before the send button, e.g. the context ring. */
  right?: React.ReactNode;
  /** Text to place in the composer and focus, e.g. a picked starter prompt. */
  draft?: { text: string };
  /** False when the composer sits in the page instead of the bottom dock. */
  docked?: boolean;
}) {
  const [text, setText] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!draft) return;
    setText(draft.text);
    const el = input.current;
    el?.focus();
    el?.setSelectionRange(draft.text.length, draft.text.length);
  }, [draft]);
  const submit = () => {
    const t = text.trim();
    if (!t || running || disabled) return;
    onSend(t);
    setText("");
  };

  return (
    <div className={docked ? "composer-dock" : "composer-stack"}>
      {above}
      <div className={cn("composer", disabled && "composer-disabled")}>
        <Textarea
          ref={input}
          value={text}
          autoFocus={!docked}
          disabled={disabled}
          placeholder={disabled ? "Starting the agent…" : "Describe a task…"}
          rows={2}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div className="composer-footer">
          <div className="composer-left">{left}</div>
          <div className="composer-right">
            {right}
            {running ? (
              <Button size="icon-sm" className="composer-send rounded-full" onClick={onStop} title="Stop">
                <StopIcon size={18} />
              </Button>
            ) : (
              <Button
                size="icon-sm"
                className="rounded-full"
                onClick={submit}
                disabled={disabled || !text.trim()}
                title="Send (Enter)"
              >
                <ArrowUpIcon />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function describeInput(input: unknown): string {
  if (!input || typeof input !== "object") return "";
  const o = input as Record<string, unknown>;
  const main = o.command ?? o.path ?? o.pattern ?? o.glob;
  return typeof main === "string" ? main : "";
}

function cleanIpcError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}
