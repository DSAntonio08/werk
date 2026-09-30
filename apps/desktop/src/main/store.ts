import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import type { SessionOptions } from "@roku/core";
import type { CoreEvent } from "@roku/protocol";
import { app } from "electron";
import type { Project, ProjectInput } from "../shared/api";

export type History = NonNullable<SessionOptions["history"]>;

type StoredProject = Omit<Project, "folders"> & { folders: { name: string; path: string }[] };

export interface ThreadMeta {
  id: string;
  projectId: string;
  title: string;
  createdAt: number;
  updatedAt: number;
}

export interface ThreadData {
  history: History;
  events: CoreEvent[];
}

interface StoredWorkspace {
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
  private data: StoredWorkspace = { projects: [], threads: [], activeProjectId: null, activeThreadId: null };

  constructor(legacyWorkspace: string | null) {
    if (existsSync(this.file)) {
      try {
        this.data = { ...this.data, ...JSON.parse(readFileSync(this.file, "utf8")) };
      } catch {}
    } else if (legacyWorkspace) {
      this.createProject({ name: basename(legacyWorkspace), folders: [legacyWorkspace] });
    }
    if (!this.project(this.data.activeProjectId)) this.data.activeProjectId = this.data.projects[0]?.id ?? null;
    if (this.thread(this.data.activeThreadId)?.projectId !== this.data.activeProjectId) this.data.activeThreadId = null;
    mkdirSync(this.threadsDir, { recursive: true });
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
    return { ...p, folders: p.folders.map((f) => ({ ...f, missing: !existsSync(f.path) })) };
  }

  setActive(projectId: string | null, threadId: string | null): void {
    this.data.activeProjectId = projectId;
    this.data.activeThreadId = threadId;
    this.save();
  }

  createProject(input: ProjectInput): StoredProject {
    const folders = assignNames(input.folders, []);
    const project: StoredProject = {
      id: randomUUID(),
      name: input.name.trim() || folders[0]?.name || "Untitled",
      folders,
      createdAt: Date.now(),
    };
    this.data.projects.push(project);
    this.save();
    return project;
  }

  /** Returns whether the folders changed. */
  updateProject(id: string, input: ProjectInput): boolean {
    const project = this.project(id);
    if (!project) throw new Error("Project not found");
    const folders = assignNames(input.folders, project.folders);
    const changed = JSON.stringify(folders) !== JSON.stringify(project.folders);
    project.name = input.name.trim() || folders[0]?.name || project.name;
    project.folders = folders;
    this.save();
    return changed;
  }

  /** Deletes the project and its threads, returning the deleted thread IDs. */
  deleteProject(id: string): string[] {
    const threadIds = this.data.threads.filter((t) => t.projectId === id).map((t) => t.id);
    for (const threadId of threadIds) this.deleteThread(threadId);
    this.data.projects = this.data.projects.filter((p) => p.id !== id);
    if (this.data.activeProjectId === id) this.data.activeProjectId = this.data.projects[0]?.id ?? null;
    this.save();
    return threadIds;
  }

  createThread(projectId: string, firstMessage: string): ThreadMeta {
    const now = Date.now();
    const line = firstMessage.trim().split("\n")[0]!.trim();
    const title = line.length > MAX_TITLE ? `${line.slice(0, MAX_TITLE - 1).trimEnd()}…` : line;
    const thread: ThreadMeta = { id: randomUUID(), projectId, title: title || "New thread", createdAt: now, updatedAt: now };
    this.data.threads.push(thread);
    this.save();
    return thread;
  }

  updateThread(id: string, patch: Partial<Pick<ThreadMeta, "title" | "updatedAt">>): void {
    const thread = this.thread(id);
    if (!thread) return;
    Object.assign(thread, patch);
    this.save();
  }

  deleteThread(id: string): void {
    this.data.threads = this.data.threads.filter((t) => t.id !== id);
    if (this.data.activeThreadId === id) this.data.activeThreadId = null;
    rmSync(this.threadFile(id), { force: true });
    this.save();
  }

  loadThread(id: string): ThreadData {
    let data: ThreadData = { history: [], events: [] };
    try {
      data = JSON.parse(readFileSync(this.threadFile(id), "utf8"));
    } catch {}
    return { history: data.history, events: closeInterruptedTurn(data.events) };
  }

  saveThread(id: string, data: ThreadData): void {
    if (!this.thread(id)) return;
    writeFileSync(this.threadFile(id), JSON.stringify({ history: data.history, events: compactEvents(data.events) }), {
      mode: 0o600,
    });
  }

  private threadFile(id: string): string {
    return join(this.threadsDir, `${id}.json`);
  }

  private save(): void {
    writeFileSync(this.file, JSON.stringify(this.data, null, 2), { mode: 0o600 });
  }
}

/** Gives each folder a unique name, keeping the names of folders the project already had. */
function assignNames(paths: string[], existing: { name: string; path: string }[]): { name: string; path: string }[] {
  const unique = [...new Set(paths.map((p) => resolve(p)))];
  const kept = new Map(existing.filter((f) => unique.includes(f.path)).map((f) => [f.path, f.name]));
  const used = new Set(kept.values());
  return unique.map((path) => {
    let name = kept.get(path);
    if (!name) {
      const base = basename(path).replace(/[\\/]/g, "") || "folder";
      name = base;
      for (let i = 2; used.has(name); i++) name = `${base}-${i}`;
      used.add(name);
    }
    return { name, path };
  });
}

/** Drops streamed tool output that a later `tool.finished` repeats, and merges consecutive text deltas. */
function compactEvents(events: CoreEvent[]): CoreEvent[] {
  const finished = new Set(events.flatMap((e) => (e.type === "tool.finished" && e.output !== undefined ? [e.callId] : [])));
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
