import { type ExtraTools, estimateContextBreakdown, requestPreamble, Session } from "@rokura/core";
import type { CoreEvent } from "@rokura/protocol";
import type { ThreadContext, ThreadStatus } from "../shared/types";
import { attachmentReader } from "./attachments";
import type { Runtime } from "./runtime";
import type { SettingsStore } from "./stores/settings-store";
import type { History, ThreadData, WorkspaceStore } from "./stores/workspace-store";

/** A thread that has been opened since launch. Its session is created lazily and dropped when settings change. */
interface LiveThread {
  session: Session | null;
  history: History;
  events: CoreEvent[];
  status: ThreadStatus;
  /** Rebuild the session after the current turn, because its artifacts or settings changed. */
  stale: boolean;
  /** The version of the thread's file this copy last read or wrote. */
  version: number;
}

export interface ThreadRegistryDeps {
  settings: SettingsStore;
  store: WorkspaceStore;
  runtime(projectId: string, threadId: string | null): Runtime;
  /** Tools beyond the built-in ones: the project's skills, its MCP tools once its servers have started, and those that manage Rokura. */
  extraTools(projectId: string, threadId: string): Promise<ExtraTools>;
  onEvent(event: CoreEvent): void;
  /** A thread's turn finished, just before the status change is reported. */
  onTurnFinished(threadId: string): void;
  /** A thread's status changed, or it started a turn. */
  onStatusChanged(): void;
  /** A thread's transcript changed outside a turn, e.g. a backfilled context breakdown. */
  onThreadChanged(threadId: string): void;
}

/** Owns the sessions of threads opened since launch, and keeps their history and events saved. */
export class ThreadRegistry {
  private readonly live = new Map<string, LiveThread>();
  private quitting = false;

  constructor(private readonly deps: ThreadRegistryDeps) {}

  status(id: string): ThreadStatus {
    return this.live.get(id)?.status ?? "idle";
  }

  events(id: string): CoreEvent[] {
    return this.get(id).events;
  }

  /** The events of a thread whose turn is running, which are ahead of its saved file; null otherwise. */
  runningEvents(id: string): readonly CoreEvent[] | null {
    const t = this.live.get(id);
    return t?.session?.running ? t.events : null;
  }

  /** The thread's conversation as it stands, including a running turn that hasn't been saved yet. */
  data(id: string): ThreadData {
    const t = this.get(id);
    return { history: t.session ? [...t.session.history] : t.history, events: t.events };
  }

  /** The thread's session, created with current settings if it has none. */
  session(threadId: string): Session {
    const t = this.get(threadId);
    if (t.session) return t.session;
    const meta = this.deps.store.thread(threadId);
    if (!meta) throw new Error("Thread not found.");
    const { model, providerOptions, sandbox, inputs } = this.deps.runtime(meta.projectId, threadId);
    t.session = new Session({
      id: threadId,
      model,
      providerOptions,
      sandbox,
      readAttachment: attachmentReader(this.deps.store.attachmentsDir(threadId)),
      modelInputs: inputs,
      policy: this.deps.settings.policy,
      history: [...t.history],
      firstSeq: (t.events.at(-1)?.seq ?? -1) + 1,
      loadTools: () => this.deps.extraTools(meta.projectId, threadId),
      onEvent: (event) => this.onSessionEvent(threadId, event),
    });
    return t.session;
  }

  /** What the model is sent in this thread: the current system prompt and tools, and the conversation so far. */
  async context(threadId: string): Promise<Omit<ThreadContext, "pricing">> {
    const t = this.get(threadId);
    const meta = this.deps.store.thread(threadId);
    if (!meta) throw new Error("Thread not found.");
    const { sandbox } = this.deps.runtime(meta.projectId, threadId);
    const extra = await this.deps.extraTools(meta.projectId, threadId);
    const preamble = await requestPreamble(sandbox, this.deps.settings.policy, extra);
    const messages = t.session ? t.session.history : t.history;
    const usage: ThreadContext["usage"] = [];
    for (const e of t.events) {
      if (e.type === "turn.started") usage.push([]);
      else if (e.type === "context.updated") usage.at(-1)?.push(e.step ?? null);
    }
    return { ...preamble, messages: structuredClone([...messages]) as ThreadContext["messages"], usage };
  }

  /** Rebuilds sessions with current settings, after their turn if one is running. */
  invalidateAll(projectId?: string): void {
    for (const [id, t] of this.live) {
      if (projectId && this.deps.store.thread(id)?.projectId !== projectId) continue;
      this.invalidateLive(t);
    }
  }

  /** Rebuilds one thread's session with current settings, after its turn if one is running. */
  invalidate(id: string): void {
    const t = this.live.get(id);
    if (t) this.invalidateLive(t);
  }

  discard(id: string): void {
    this.live.get(id)?.session?.cancel();
    this.live.delete(id);
  }

  /** Saves and cancels running turns; later events are ignored. */
  shutdown(): void {
    for (const [id, t] of this.live) {
      if (!t.session?.running) continue;
      this.persist(id);
      t.session.cancel();
    }
    this.quitting = true;
  }

  /** The thread, reloaded if it is idle and another running copy of the app has saved it since. */
  private get(id: string): LiveThread {
    let t = this.live.get(id);
    if (t && !t.session?.running && t.version !== this.deps.store.threadVersion(id)) t = undefined;
    if (!t) {
      const version = this.deps.store.threadVersion(id);
      const data = this.deps.store.loadThread(id);
      t = { session: null, history: data.history, events: data.events, status: "idle", stale: false, version };
      this.live.set(id, t);
      void this.backfillContextBreakdown(id, t);
    }
    return t;
  }

  private onSessionEvent(threadId: string, event: CoreEvent): void {
    if (this.quitting) return;
    const t = this.live.get(threadId) ?? this.get(threadId);
    t.events.push(event);
    this.deps.onEvent(event);

    const status: ThreadStatus =
      event.type === "turn.finished" ? "idle" : event.type === "approval.request" ? "waiting" : "running";
    if (event.type === "turn.started") this.deps.store.updateThread(threadId, { updatedAt: Date.now() });
    if (event.type === "turn.finished") {
      this.persist(threadId);
      if (t.stale) this.retire(t);
      // A cancelled turn was stopped by the user, so there's nothing new to tell them about.
      if (event.status !== "cancelled") this.deps.onTurnFinished(threadId);
    }
    if (status !== t.status || event.type === "turn.started") {
      t.status = status;
      this.deps.onStatusChanged();
    }
  }

  private persist(threadId: string): void {
    const t = this.live.get(threadId);
    if (!t) return;
    if (t.session) t.history = [...t.session.history];
    this.deps.store.saveThread(threadId, { history: t.history, events: t.events });
    t.version = this.deps.store.threadVersion(threadId);
  }

  private invalidateLive(t: LiveThread): void {
    if (!t.session) return;
    if (t.session.running) t.stale = true;
    else this.retire(t);
  }

  /** Drops a thread's session, keeping its history, so the next message starts one with current settings. */
  private retire(t: LiveThread): void {
    if (t.session) t.history = [...t.session.history];
    t.session = null;
    t.stale = false;
  }

  /** Threads saved before breakdowns existed only know their context total; estimate the split so the panel can show it. */
  private async backfillContextBreakdown(threadId: string, t: LiveThread): Promise<void> {
    const last = t.events.findLast((e) => e.type === "context.updated");
    if (last?.type !== "context.updated" || last.breakdown) return;
    const meta = this.deps.store.thread(threadId);
    if (!meta) return;
    try {
      const { sandbox } = this.deps.runtime(meta.projectId, threadId);
      last.breakdown = await estimateContextBreakdown(
        sandbox,
        this.deps.settings.policy,
        t.history,
        last.contextTokens,
      );
    } catch {
      return;
    }
    this.deps.onThreadChanged(threadId);
  }
}
