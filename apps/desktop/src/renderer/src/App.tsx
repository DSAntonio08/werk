import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { ApprovalPolicy } from "@roku/protocol";
import type { AppSettings, SessionInfo } from "../../shared/api";
import { emptyTranscript, reduce, type Item } from "./transcript";
import { SettingsDialog } from "./SettingsDialog";
import { StartError, Suggestions, Welcome } from "./Home";
import { CodeBlock, languageFor } from "./CodeBlock";
import { ContextMeter } from "./ContextMeter";
import { FileTree } from "./FileTree";
import { Markdown } from "./Markdown";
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

/** "anthropic:claude-sonnet-5-5" -> "claude-sonnet-5-5" */
const modelName = (label: string) => label.slice(label.indexOf(":") + 1);

export function App() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [transcript, dispatch] = useReducer(reduce, emptyTranscript);
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    void window.roku.getSettings().then((s) => {
      setSettings(s);
      if (!s.hasAnthropicKey && !s.hasOpenaiKey) setShowSettings(true);
    });
    void window.roku.getSession().then(setSession);
    const offEvent = window.roku.onEvent((event) => dispatch({ type: "event", event }));
    const offSession = window.roku.onSessionChanged((info) => {
      setSession(info);
      dispatch({ type: "reset" });
    });
    return () => {
      offEvent();
      offSession();
    };
  }, []);

  const send = useCallback(async (text: string) => {
    dispatch({ type: "user", text });
    try {
      await window.roku.send({ type: "session.message", text });
    } catch (err) {
      dispatch({ type: "error", text: cleanIpcError(err) });
    }
  }, []);

  const answer = useCallback(async (requestId: string, approved: boolean, note?: string) => {
    dispatch({ type: "answered", requestId, approved });
    await window.roku.send({ type: "approval.respond", requestId, decision: approved ? "approve" : "reject", note });
  }, []);

  if (!settings || !session) return null;

  const workspaceName = settings.workspace?.split(/[\\/]/).filter(Boolean).at(-1);
  const ready = Boolean(session.sessionId);
  const chooseWorkspace = async () => setSettings(await window.roku.chooseWorkspace());
  const newChat = () => void window.roku.newSession();

  return (
    <div className="app">
      <header className="titlebar">
        <button className="workspace-switcher" onClick={chooseWorkspace} title={settings.workspace ?? "Open a folder"}>
          <FolderIcon size={14} />
          <span className="workspace-name">{workspaceName ?? "Open folder…"}</span>
          <ChevronDownIcon size={12} />
        </button>
        <div className="spacer" />
        <Button variant="ghost" size="sm" icon onClick={newChat} disabled={!settings.workspace} title="New chat">
          <ComposeIcon size={15} />
        </Button>
        <Button variant="ghost" size="sm" icon onClick={() => setShowSettings(true)} title="Settings">
          <SettingsIcon size={15} />
        </Button>
      </header>

      <main className="transcript">
        {!settings.workspace ? (
          <Welcome onOpenFolder={chooseWorkspace} />
        ) : session.error ? (
          <StartError error={session.error} onOpenSettings={() => setShowSettings(true)} />
        ) : transcript.items.length === 0 ? (
          <Suggestions workspaceName={workspaceName ?? ""} sandbox={session.sandbox} disabled={!ready} onPick={send} />
        ) : (
          <TranscriptView items={transcript.items} running={transcript.running} onAnswer={answer} />
        )}
      </main>

      {settings.workspace && !session.error && (
        <Composer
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
                  onChange={async (e) =>
                    setSettings(await window.roku.updateSettings({ policy: e.target.value as ApprovalPolicy }))
                  }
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
                onNewChat={newChat}
              />
            )
          }
        />
      )}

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
}: {
  disabled: boolean;
  running: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  /** Controls in the bottom-left of the composer, e.g. model and policy. */
  left?: React.ReactNode;
  /** Status shown just before the send button, e.g. context usage. */
  right?: React.ReactNode;
}) {
  const [text, setText] = useState("");
  const submit = () => {
    const t = text.trim();
    if (!t || running || disabled) return;
    onSend(t);
    setText("");
  };

  return (
    <div className="composer-dock">
      <div className={cx("composer", disabled && "composer-disabled")}>
        <textarea
          value={text}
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
