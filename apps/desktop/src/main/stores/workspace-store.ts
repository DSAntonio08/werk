import { randomUUID } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { SessionOptions } from "@rokura/core";
import type { CoreEvent } from "@rokura/protocol";
import { app } from "electron";
import type { ProjectInput } from "../../shared/inputs";
import type { Project } from "../../shared/types";
import { migrateLegacyFolders, normalizeArtifacts, type StoredArtifact, toPublicArtifact } from "../artifacts";
import { fileVersion } from "./file-version";

export type History = NonNullable<SessionOptions["history"]>;

export type StoredProject = Omit<Project, "artifacts"> & { artifacts: StoredArtifact[] };

export interface ThreadMeta {
  id: string;
  projectId: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  /** The model this thread runs on; absent for threads from before models were per-thread. */
  modelId?: string;
  archivedAt?: number;
  /** A turn finished while the user wasn't looking at the thread, and they haven't opened it since. */
  unread?: boolean;
  /** The thread this one was forked from, if it was. */
  forkedFrom?: string;
  /** How many of its first turns were copied from the thread it was forked from; their usage counts there. */
  inheritedTurns?: number;
}

export interface ThreadData {
  history: History;
  events: CoreEvent[];
}

const VERSION = 2;

interface StoredWorkspace {
  /** 1 (absent) stored `folders` on projects; 2 stores `artifacts`. */
  version: number;
  projects: StoredProject[];
  threads: ThreadMeta[];
  activeProjectId: string | null;
  activeThreadId: string | null;
}

const MAX_TITLE = 60;

/** Projects and thread metadata live in one file; each thread's conversation lives in its own. */
export class WorkspaceStore {
  private readonly file = join(app.getPath("userData"), "workspace.json");
  private readonly threadsDir = join(app.getPath("userData"), "threads");
  private data: StoredWorkspace = {
    version: VERSION,
    projects: [],
    threads: [],
    activeProjectId: null,
    activeThreadId: null,
  };

  /** The version of the file this copy last read or wrote. */
  private version = 0;

  constructor(legacyWorkspace: string | null) {
    if (existsSync(this.file)) {
      const parsed = this.read();
      if (parsed) {
        this.data = { ...this.data, version: 1, ...parsed };
        if (this.data.version < VERSION) this.migrate();
      }
    } else if (legacyWorkspace) {
      this.createProject({ name: basename(legacyWorkspace), artifacts: [{ kind: "folder", path: legacyWorkspace }] });
    }
    this.checkActive();
    mkdirSync(this.threadsDir, { recursive: true });
  }

  /**
   * Picks up what another running copy of the app saved, such as a stable build beside the dev server.
   * This copy keeps its own open project and thread while they still exist.
   */
  refresh(): void {
    if (fileVersion(this.file) === this.version) return;
    const parsed = this.read();
    if (!parsed) return;
    const { activeProjectId, activeThreadId } = this.data;
    this.data = { ...this.data, version: 1, ...parsed, activeProjectId, activeThreadId };
    if (this.data.version < VERSION) this.migrate();
    this.checkActive();
  }

  get projects(): readonly StoredProject[] {
    return this.data.projects;
  }

  get threads(): readonly ThreadMeta[] {
    return this.data.threads;
  }

  get activeProjectId(): string | null {
    return this.data.activeProjectId;
  }

  get activeThreadId(): string | null {
    return this.data.activeThreadId;
  }

  project(id: string | null): StoredProject | undefined {
    return this.data.projects.find((p) => p.id === id);
  }

  thread(id: string | null): ThreadMeta | undefined {
    return this.data.threads.find((t) => t.id === id);
  }

  toPublicProject(p: StoredProject): Project {
    return { ...p, artifacts: p.artifacts.map(toPublicArtifact) };
  }

  setActive(projectId: string | null, threadId: string | null): void {
    this.refresh();
    this.data.activeProjectId = projectId;
    this.data.activeThreadId = threadId;
    this.save();
  }

  createProject(input: ProjectInput): StoredProject {
    this.refresh();
    const artifacts = normalizeArtifacts(input.artifacts, []);
    const project: StoredProject = {
      id: randomUUID(),
      name: input.name.trim() || artifacts[0]?.name || "Untitled",
      artifacts,
      createdAt: Date.now(),
    };
    this.data.projects.push(project);
    this.save();
    return project;
  }

  /** Returns whether the artifacts changed. */
  updateProject(id: string, input: ProjectInput): boolean {
    this.refresh();
    const project = this.project(id);
    if (!project) throw new Error("Project not found");
    const artifacts = normalizeArtifacts(input.artifacts, project.artifacts);
    const changed = JSON.stringify(artifacts) !== JSON.stringify(project.artifacts);
    project.name = input.name.trim() || artifacts[0]?.name || project.name;
    project.artifacts = artifacts;
    this.save();
    return changed;
  }

  /** Deletes the project and its threads, returning the deleted thread IDs. */
  deleteProject(id: string): string[] {
    this.refresh();
    const threadIds = this.data.threads.filter((t) => t.projectId === id).map((t) => t.id);
    for (const threadId of threadIds) this.deleteThread(threadId);
    this.data.projects = this.data.projects.filter((p) => p.id !== id);
    if (this.data.activeProjectId === id) this.data.activeProjectId = this.data.projects[0]?.id ?? null;
    this.save();
    return threadIds;
  }

  createThread(projectId: string, firstMessage: string, modelId?: string): ThreadMeta {
    this.refresh();
    const now = Date.now();
    const line = firstMessage.trim().split("\n")[0]!.trim();
    const title = line.length > MAX_TITLE ? `${line.slice(0, MAX_TITLE - 1).trimEnd()}…` : line;
    const thread: ThreadMeta = {
      id: randomUUID(),
      projectId,
      title: title || "New thread",
      createdAt: now,
      updatedAt: now,
      modelId,
    };
    this.data.threads.push(thread);
    this.save();
    return thread;
  }

  updateThread(
    id: string,
    patch: Partial<Pick<ThreadMeta, "title" | "updatedAt" | "modelId" | "archivedAt" | "unread">>,
  ): void {
    this.refresh();
    const thread = this.thread(id);
    if (!thread) return;
    Object.assign(thread, patch);
    this.save();
  }

  /**
   * A new thread in the source's project with its first `turns` turns, as `cut` makes them for the new id.
   * Attachments are copied so either thread can be deleted on its own.
   */
  forkThread(sourceId: string, turns: number, cut: (forkId: string) => ThreadData): ThreadMeta {
    this.refresh();
    const source = this.thread(sourceId);
    if (!source) throw new Error("Thread not found.");
    const id = randomUUID();
    const data = cut(id);
    const now = Date.now();
    const thread: ThreadMeta = {
      id,
      projectId: source.projectId,
      title: source.title,
      createdAt: now,
      updatedAt: now,
      modelId: source.modelId,
      forkedFrom: sourceId,
      inheritedTurns: turns,
    };
    const attachments = this.attachmentsDir(sourceId);
    if (existsSync(attachments)) cpSync(attachments, this.attachmentsDir(id), { recursive: true });
    this.data.threads.push(thread);
    this.save();
    this.saveThread(id, data);
    return thread;
  }

  deleteThread(id: string): void {
    this.refresh();
    this.data.threads = this.data.threads.filter((t) => t.id !== id);
    if (this.data.activeThreadId === id) this.data.activeThreadId = null;
    rmSync(this.threadFile(id), { force: true });
    rmSync(this.attachmentsDir(id), { recursive: true, force: true });
    this.save();
  }

  /** Where a thread's attached files are copied. */
  attachmentsDir(id: string): string {
    return join(this.threadsDir, id);
  }

  loadThread(id: string): ThreadData {
    let data: ThreadData = { history: [], events: [] };
    try {
      data = JSON.parse(readFileSync(this.threadFile(id), "utf8"));
    } catch {}
    return { history: data.history, events: closeInterruptedTurn(data.events) };
  }

  /** The version of the thread's file, to tell whether another copy of the app saved it. */
  threadVersion(id: string): number {
    return fileVersion(this.threadFile(id));
  }

  saveThread(id: string, data: ThreadData): void {
    this.refresh();
    if (!this.thread(id)) return;
    writeFileSync(this.threadFile(id), JSON.stringify({ history: data.history, events: compactEvents(data.events) }), {
      mode: 0o600,
    });
  }

  private threadFile(id: string): string {
    return join(this.threadsDir, `${id}.json`);
  }

  private migrate(): void {
    this.data.projects = this.data.projects.map((p) => {
      const legacy = p as StoredProject & { folders?: { name: string; path: string }[] };
      const artifacts = migrateLegacyFolders(legacy);
      if (!artifacts) return p;
      const { folders: _, ...rest } = legacy;
      return { ...rest, artifacts };
    });
    this.data.version = VERSION;
    this.save();
  }

  private read(): Partial<StoredWorkspace> | undefined {
    this.version = fileVersion(this.file);
    try {
      return JSON.parse(readFileSync(this.file, "utf8"));
    } catch {
      return undefined;
    }
  }

  private checkActive(): void {
    if (!this.project(this.data.activeProjectId)) this.data.activeProjectId = this.data.projects[0]?.id ?? null;
    if (this.thread(this.data.activeThreadId)?.projectId !== this.data.activeProjectId) this.data.activeThreadId = null;
  }

  private save(): void {
    writeFileSync(this.file, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    this.version = fileVersion(this.file);
  }
}

/** Drops streamed tool output that a later `tool.finished` repeats, and merges consecutive text deltas. */
function compactEvents(events: CoreEvent[]): CoreEvent[] {
  const finished = new Set(
    events.flatMap((e) => (e.type === "tool.finished" && e.output !== undefined ? [e.callId] : [])),
  );
  const out: CoreEvent[] = [];
  for (const e of events) {
    if (e.type === "tool.output" && finished.has(e.callId)) continue;
    const last = out.at(-1);
    if (e.type === "assistant.delta" && last?.type === "assistant.delta") {
      out[out.length - 1] = { ...last, text: last.text + e.text };
      continue;
    }
    out.push(e);
  }
  return out;
}

/** A turn that was running when the app quit or crashed can't resume, so mark it cancelled. */
function closeInterruptedTurn(events: CoreEvent[]): CoreEvent[] {
  const lastStart = events.findLastIndex((e) => e.type === "turn.started");
  const lastFinish = events.findLastIndex((e) => e.type === "turn.finished");
  if (lastStart <= lastFinish) return events;
  const last = events.at(-1)!;
  return [
    ...events,
    {
      type: "turn.finished",
      sessionId: last.sessionId,
      seq: last.seq + 1,
      status: "cancelled",
      usage: { inputTokens: 0, outputTokens: 0 },
    },
  ];
}
