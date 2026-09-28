import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { ApprovalPolicy } from "@roku/protocol";
import type { AppSettings, SessionInfo } from "../../shared/api";
import { emptyTranscript, reduce, type Item } from "./transcript";
import { SettingsDialog } from "./SettingsDialog";

const POLICIES: { value: ApprovalPolicy; label: string }[] = [
  { value: "read-only", label: "Read only" },
  { value: "ask", label: "Ask before changes" },
  { value: "auto", label: "Auto (ask for risky commands)" },
];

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

  return (
    <div className="app">
      <header className="titlebar">
        <button className="workspace" onClick={async () => setSettings(await window.roku.chooseWorkspace())} title={settings.workspace ?? ""}>
          <span className="folder-icon">▸</span>
          {workspaceName ?? "Open folder…"}
        </button>
        <div className="spacer" />
        {session.modelLabel && <span className="pill">{session.modelLabel}</span>}
        <select
          value={settings.policy}
          onChange={async (e) => setSettings(await window.roku.updateSettings({ policy: e.target.value as ApprovalPolicy }))}
          title="Approval policy"
        >
          {POLICIES.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
        <button onClick={() => void window.roku.newSession()} disabled={!settings.workspace} title="Start a new chat">
          New chat
        </button>
        <button onClick={() => setShowSettings(true)} title="Settings">
          Settings
        </button>
      </header>

      <main className="transcript">
        {!settings.workspace ? (
          <Empty title="Open a project folder" body="Roku reads and edits code inside the folder you choose.">
            <button className="primary" onClick={async () => setSettings(await window.roku.chooseWorkspace())}>
              Open folder
            </button>
          </Empty>
        ) : session.error ? (
          <Empty title="Can't start the agent" body={session.error}>
            <button className="primary" onClick={() => setShowSettings(true)}>
              Open settings
            </button>
          </Empty>
        ) : transcript.items.length === 0 ? (
          <Empty title={`What should we do in ${workspaceName}?`} body={session.sandbox ?? ""} />
        ) : (
          <TranscriptView items={transcript.items} running={transcript.running} onAnswer={answer} />
        )}
      </main>

      <Composer
        disabled={!ready}
        running={transcript.running}
        onSend={send}
        onStop={() => void window.roku.send({ type: "session.cancel" })}
      />
      {transcript.usage.inputTokens > 0 && (
        <div className="usage">
          {transcript.usage.inputTokens.toLocaleString()} in · {transcript.usage.outputTokens.toLocaleString()} out tokens
        </div>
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

function Empty({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      <p>{body}</p>
      {children}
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
              <div key={item.id} className="msg user">
                {item.text}
              </div>
            );
          case "assistant":
            return (
              <div key={item.id} className="msg assistant">
                {item.text}
              </div>
            );
          case "tool":
            return <ToolRow key={item.id} item={item} />;
          case "approval":
            return <ApprovalCard key={item.id} item={item} onAnswer={onAnswer} />;
          case "notice":
            return (
              <div key={item.id} className={`notice ${item.tone}`}>
                {item.text}
              </div>
            );
        }
      })}
      {running && <div className="thinking">Working…</div>}
      <div ref={end} />
    </div>
  );
}

function ToolRow({ item }: { item: Extract<Item, { kind: "tool" }> }) {
  const icon = item.status === "running" ? "◌" : item.status === "ok" ? "✓" : "✗";
  return (
    <details className={`tool ${item.status}`}>
      <summary>
        <span className="tool-icon">{icon}</span>
        <span className="tool-name">{item.tool}</span>
        <span className="tool-detail">{item.summary ?? describeInput(item.input)}</span>
      </summary>
      <pre>{item.output || JSON.stringify(item.input, null, 2)}</pre>
    </details>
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
    <div className={`approval ${item.status}`}>
      <div className="approval-title">
        {action.kind === "exec" ? "Run this command?" : `${pending ? "Apply" : "Change to"} ${action.path}`}
        {!pending && <span className="approval-status">{item.status}</span>}
      </div>
      {action.kind === "exec" ? (
        <pre className="command">{action.command}</pre>
      ) : (
        <pre className="diff">
          {action.preview.split("\n").map((line, i) => (
            <div key={i} className={line.startsWith("+ ") ? "add" : line.startsWith("- ") ? "del" : ""}>
              {line}
            </div>
          ))}
        </pre>
      )}
      {pending && (
        <div className="approval-actions">
          <input
            placeholder="Optional feedback if rejecting…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onAnswer(item.id, false, note || undefined)}
          />
          <button onClick={() => onAnswer(item.id, false, note || undefined)}>Reject</button>
          <button className="primary" onClick={() => onAnswer(item.id, true)} autoFocus>
            Approve
          </button>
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
}: {
  disabled: boolean;
  running: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}) {
  const [text, setText] = useState("");
  const submit = () => {
    const t = text.trim();
    if (!t || running || disabled) return;
    onSend(t);
    setText("");
  };

  return (
    <div className="composer">
      <textarea
        value={text}
        disabled={disabled}
        placeholder={disabled ? "" : "Describe a task… (Enter to send, Shift+Enter for a new line)"}
        rows={3}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
      />
      {running ? (
        <button className="stop" onClick={onStop}>
          Stop
        </button>
      ) : (
        <button className="primary" onClick={submit} disabled={disabled || !text.trim()}>
          Send
        </button>
      )}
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
