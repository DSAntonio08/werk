import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { ApprovalPolicy } from "@roku/protocol";
import type { AppSettings, Project, SessionInfo, Workspace } from "../../shared/api";
import { emptyTranscript, reduce, type Item } from "./transcript";
import { SettingsDialog } from "./SettingsDialog";
import { NewThread, StartError, Welcome } from "./Home";
import { CodeBlock, languageFor } from "./CodeBlock";
import { ContextMeter } from "./ContextMeter";
import { FileTree } from "./FileTree";
import { Markdown } from "./Markdown";
import { ProjectDialog } from "./ProjectDialog";
import { Sidebar } from "./Sidebar";
import {
  Alert,
  ArrowUpIcon,
  Badge,
  Button,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ComposeIcon,
  FolderIcon,
  Input,
  SettingsIcon,
  ShieldIcon,
  SidebarIcon,
  SpinnerIcon,
  StopIcon,
  TerminalIcon,
  XIcon,
  cx,
} from "./ui";

const POLICIES: { value: ApprovalPolicy; label: string }[] = [
  { value: "read-only", label: "Read only" },
  { value: "ask", label: "Ask before changes" },
  { value: "auto", label: "Auto (ask for risky commands)" },
];

const SIDEBAR_KEY = "roku.sidebar";

/** "anthropic:claude-sonnet-5-5" -> "claude-sonnet-5-5" */
const modelName = (label: string) => label.slice(label.indexOf(":") + 1);

export function App() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [transcript, dispatch] = useReducer(reduce, emptyTranscript);
  const [showSettings, setShowSettings] = useState(false);
  /** undefined: closed; null: creating a new project. */
  const [editingProject, setEditingProject] = useState<Project | null | undefined>(undefined);
  const [draft, setDraft] = useState<{ text: string }>();
  const [sidebarOpen, setSidebarOpen] = useState(() => localStorage.getItem(SIDEBAR_KEY) !== "hidden");
  const toggleSidebar = () => {
    localStorage.setItem(SIDEBAR_KEY, sidebarOpen ? "hidden" : "shown");
    setSidebarOpen(!sidebarOpen);
  };
  // Background threads keep streaming events; only the open thread's belong in the transcript.
  const openThread = useRef<string | null>(null);

  useEffect(() => {
    const showSession = (info: SessionInfo) => {
      openThread.current = info.threadId;
      setSession(info);
      setDraft(undefined);
      dispatch({ type: "load", events: info.events });
    };
    void window.roku.getSettings().then((s) => {
      setSettings(s);
      if (!s.hasAnthropicKey && !s.hasOpenaiKey) setShowSettings(true);
    });
    void window.roku.getWorkspace().then(setWorkspace);
    void window.roku.getSession().then(showSession);
    const offEvent = window.roku.onEvent((event) => {
      if (event.sessionId === openThread.current) dispatch({ type: "event", event });
    });
    const offSession = window.roku.onSessionChanged(showSession);
    const offWorkspace = window.roku.onWorkspaceChanged(setWorkspace);
    return () => {
      offEvent();
      offSession();
      offWorkspace();
    };
  }, []);

  const send = useCallback(async (text: string) => {
    setDraft(undefined);
    try {
      await window.roku.send({ type: "session.message", text });
    } catch (err) {
      dispatch({ type: "error", text: cleanIpcError(err) });
    }
  }, []);

  const answer = useCallback(async (requestId: string, approved: boolean, note?: string) => {
    await window.roku.send({ type: "approval.respond", requestId, decision: approved ? "approve" : "reject", note });
  }, []);

  if (!settings || !workspace || !session) return null;

  const project = workspace.projects.find((p) => p.id === session.projectId);
  const thread = workspace.threads.find((t) => t.id === session.threadId);
  const ready = Boolean(project && !session.error);
  const newThread = () => project && void window.roku.newThread(project.id);
  const editProject = () => project && setEditingProject(project);

  const composer = (docked: boolean) => (
    <Composer
      docked={docked}
      draft={draft}
      disabled={!ready}
      running={transcript.running}
      onSend={send}
      onStop={() => void window.roku.send({ type: "session.cancel" })}
      left={
        <>
          {session.modelLabel && (
            <button className="composer-chip" onClick={() => setShowSettings(true)} title={`${session.modelLabel} (change in Settings)`}>
              {modelName(session.modelLabel)}
              <ChevronDownIcon size={11} />
            </button>
          )}
          <label className="composer-chip" title="Approval policy">
            <ShieldIcon size={12} />
            <select
              value={settings.policy}
              onChange={async (e) => setSettings(await window.roku.updateSettings({ policy: e.target.value as ApprovalPolicy }))}
            >
              {POLICIES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
            <ChevronDownIcon size={11} />
          </label>
        </>
      }
      right={
        session.contextWindow && (
          <ContextMeter
            contextTokens={transcript.contextTokens}
            contextWindow={session.contextWindow}
            usage={transcript.usage}
            lastTurn={transcript.lastTurn}
            onNewChat={newThread}
          />
        )
      }
    />
  );

  return (
    <div className={cx("app", !sidebarOpen && "app-sidebar-hidden")}>
      {/* Stays mounted so it can slide; inert keeps the hidden sidebar out of tab order. */}
      <div className="sidebar-shell" inert={!sidebarOpen}>
        <Sidebar
          workspace={workspace}
          onNewProject={() => setEditingProject(null)}
          onEditProject={setEditingProject}
          onCollapse={toggleSidebar}
        />
      </div>

      <div className="main">
        <header className="titlebar">
          <span className="sidebar-reveal" inert={sidebarOpen}>
            <Button variant="ghost" size="sm" icon onClick={toggleSidebar} title="Show sidebar">
              <SidebarIcon size={15} />
            </Button>
          </span>
          {project && (
            <div className="breadcrumb">
              <button className="breadcrumb-project" onClick={editProject} title={project.folders.map((f) => f.path).join("\n")}>
                <FolderIcon size={14} />
                <span className="breadcrumb-text">{project.name}</span>
              </button>
              <ChevronRightIcon size={12} className="breadcrumb-sep" />
              <span className="breadcrumb-text breadcrumb-thread">{thread?.title ?? "New thread"}</span>
            </div>
          )}
          <div className="spacer" />
          <Button variant="ghost" size="sm" icon onClick={newThread} disabled={!project} title="New thread">
            <ComposeIcon size={15} />
          </Button>
          <Button variant="ghost" size="sm" icon onClick={() => setShowSettings(true)} title="Settings">
            <SettingsIcon size={15} />
          </Button>
        </header>

        <main className="transcript">
          {!project ? (
            <Welcome onCreateProject={() => setEditingProject(null)} />
          ) : session.error && transcript.items.length === 0 ? (
            <StartError
              error={session.error}
              source={session.errorSource}
              onOpenSettings={() => setShowSettings(true)}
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

        {project && session.error && transcript.items.length > 0 && (
          <div className="composer-dock">
            <Alert tone="error">{session.error}</Alert>
          </div>
        )}

        {project && !session.error && transcript.items.length > 0 && composer(true)}
      </div>

      {showSettings && (
        <SettingsDialog
          settings={settings}
          onClose={() => setShowSettings(false)}
          onSave={async (update) => {
            setSettings(await window.roku.updateSettings(update));
            setShowSettings(false);
          }}
        />
      )}

      {editingProject !== undefined && (
        <ProjectDialog project={editingProject ?? undefined} onClose={() => setEditingProject(undefined)} />
      )}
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
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [items]);

  return (
    <div className="items">
      {items.map((item) => {
        switch (item.kind) {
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
          case "tool":
            return <ToolRow key={item.id} item={item} />;
          case "approval":
            return <ApprovalCard key={item.id} item={item} onAnswer={onAnswer} />;
          case "notice":
            return (
              <Alert key={item.id} tone={item.tone}>
                {item.text}
              </Alert>
            );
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

function ToolRow({ item }: { item: Extract<Item, { kind: "tool" }> }) {
  const icon =
    item.status === "running" ? <SpinnerIcon size={12} /> : item.status === "ok" ? <CheckIcon size={12} /> : <XIcon size={12} />;
  return (
    <details className={cx("tool", `tool-${item.status}`)}>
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
  const code = matches.slice(first, end).map((m) => m![2]).join("\n");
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
    <div className={cx("approval", `approval-${item.status}`)}>
      <div className="approval-header">
        <span className="approval-icon">{action.kind === "exec" ? <TerminalIcon size={14} /> : <ShieldIcon size={14} />}</span>
        <h3 className="approval-title">
          {action.kind === "exec" ? "Run this command?" : `${pending ? "Apply" : "Change to"} ${action.path}`}
        </h3>
        {pending ? (
          <Badge tone="warning">Needs approval</Badge>
        ) : (
          <Badge tone={item.status === "approved" ? "success" : "neutral"}>
            {item.status === "approved" ? "Approved" : "Rejected"}
          </Badge>
        )}
      </div>
      {action.kind === "exec" ? (
        <pre className="code">{action.command}</pre>
      ) : (
        <pre className="code diff">
          {action.preview.split("\n").map((line, i) => (
            <div key={i} className={line.startsWith("+ ") ? "add" : line.startsWith("- ") ? "del" : ""}>
              {line}
            </div>
          ))}
        </pre>
      )}
      {pending && (
        <div className="approval-actions">
          <Input
            placeholder="Optional feedback if rejecting…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onAnswer(item.id, false, note || undefined)}
          />
          <Button onClick={() => onAnswer(item.id, false, note || undefined)}>Reject</Button>
          <Button variant="primary" onClick={() => onAnswer(item.id, true)} autoFocus>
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
  /** Status shown just before the send button, e.g. context usage. */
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
    <div className={docked ? "composer-dock" : undefined}>
      <div className={cx("composer", disabled && "composer-disabled")}>
        <textarea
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
              <Button variant="primary" size="sm" icon className="composer-stop" onClick={onStop} title="Stop">
                <StopIcon size={18} />
              </Button>
            ) : (
              <Button variant="primary" size="sm" icon onClick={submit} disabled={disabled || !text.trim()} title="Send (Enter)">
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
