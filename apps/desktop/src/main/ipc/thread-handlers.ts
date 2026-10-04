import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename, isAbsolute, relative, resolve } from "node:path";
import { promisify } from "node:util";
import type { Attachment } from "@rokura/protocol";
import type { AppContext } from "../app-context";
import { attachmentPreview, saveAttachment } from "../attachments";
import type { Handlers } from "./register";

type ThreadHandlers = Pick<
  Handlers,
  | "newThread"
  | "openThread"
  | "renameThread"
  | "deleteThread"
  | "archiveThreads"
  | "getSession"
  | "send"
  | "sendMessage"
  | "attachmentPreview"
  | "getThreadContext"
  | "getFileDiff"
>;

export function threadHandlers(ctx: AppContext): ThreadHandlers {
  const { settings, store } = ctx;
  return {
    newThread(projectId) {
      if (!store.project(projectId)) throw new Error("Project not found.");
      ctx.activate(projectId, null);
    },

    openThread(id) {
      const meta = store.thread(id);
      if (!meta) throw new Error("Thread not found.");
      ctx.activate(meta.projectId, id);
    },

    renameThread(id, title) {
      const trimmed = title.trim();
      if (trimmed) store.updateThread(id, { title: trimmed });
      ctx.broadcastWorkspace();
    },

    deleteThread(id) {
      const meta = store.thread(id);
      if (!meta) return;
      const wasActive = store.activeThreadId === id;
      ctx.threads.discard(id);
      store.deleteThread(id);
      if (wasActive) ctx.activate(meta.projectId, null);
      else ctx.broadcastWorkspace();
    },

    archiveThreads(ids, archived) {
      const now = Date.now();
      let leftActive: string | null = null;
      for (const id of ids) {
        const meta = store.thread(id);
        if (!meta) continue;
        if (archived) {
          if (ctx.threads.status(id) !== "idle") run(ctx.threads.session(id).handle({ type: "session.cancel" }));
          if (store.activeThreadId === id) leftActive = meta.projectId;
        }
        store.updateThread(id, { archivedAt: archived ? now : undefined });
      }
      // An archived thread doesn't stay open; its project gets a blank thread instead.
      if (leftActive) ctx.activate(leftActive, null);
      else ctx.broadcastWorkspace();
    },

    getSession() {
      ctx.syncFromDisk();
      return ctx.sessionInfo();
    },

    send(msg) {
      if (msg.type === "session.message") throw new Error("Messages are sent with sendMessage.");
      const threadId = store.activeThreadId;
      if (!threadId) return;
      run(ctx.threads.session(threadId).handle(msg));
    },

    sendMessage({ text, attachments }) {
      let threadId = store.activeThreadId;
      const created = !threadId;
      if (!threadId) {
        // A blank thread becomes real with its first message.
        const projectId = store.activeProjectId;
        if (!projectId) throw new Error("Create a project to start.");
        ctx.runtime(projectId, null);
        const title = text.trim() || attachments.map((a) => ("path" in a ? basename(a.path) : a.name)).join(", ");
        threadId = store.createThread(projectId, title, settings.modelFor(null)?.id).id;
      }
      const session = ctx.threads.session(threadId);
      if (session.running) throw new Error("The agent is still working.");
      // Picking an archived thread back up brings it back.
      if (store.thread(threadId)?.archivedAt) {
        store.updateThread(threadId, { archivedAt: undefined });
        ctx.broadcastWorkspace();
      }
      let saved: Attachment[];
      try {
        const dir = store.attachmentsDir(threadId);
        saved = attachments.map((a) => saveAttachment(dir, a));
      } catch (err) {
        if (created) {
          ctx.threads.discard(threadId);
          store.deleteThread(threadId);
        }
        throw err;
      }
      if (created) ctx.activate(store.activeProjectId, threadId);
      run(session.handle({ type: "session.message", text, attachments: saved }));
    },

    async getThreadContext(threadId) {
      const meta = store.thread(threadId);
      if (!meta) throw new Error("Thread not found.");
      const context = await ctx.threads.context(threadId);
      return { ...context, pricing: ctx.pricing(threadId) };
    },

    async getFileDiff(threadId, path) {
      const meta = store.thread(threadId);
      const project = meta && store.project(meta.projectId);
      if (!project) throw new Error("Thread not found.");
      const file = locateFile(
        project.artifacts.map((a) => ({ name: a.name, path: a.path })),
        path,
      );
      if (!file) throw new Error(`${path} is outside the project's folders.`);
      const modified = existsSync(file.absolute) ? readFileSync(file.absolute, "utf8") : "";
      const original = await gitHead(file.root, file.absolute);
      return { original, modified, ...(await lineCounts(file.root, file.absolute, original, modified)) };
    },

    attachmentPreview(threadId, id) {
      if (!store.thread(threadId)) return null;
      return attachmentPreview(store.attachmentsDir(threadId), id);
    },
  };
}

/** Turns can run for minutes, so the IPC call doesn't wait for them; progress arrives as events. */
function run(turn: Promise<void>): void {
  turn.catch((err: Error) => console.error("Session error:", err));
}

const exec = promisify(execFile);

/** Finds a path the agent used, absolute, "folder-name/rest" or relative to the first folder, inside a project folder. */
function locateFile(
  folders: { name: string; path: string }[],
  path: string,
): { root: string; absolute: string } | null {
  const candidates: { root: string; absolute: string }[] = [];
  if (isAbsolute(path)) {
    for (const f of folders) candidates.push({ root: f.path, absolute: resolve(path) });
  } else {
    const [head, ...rest] = path.split(/[\\/]/);
    for (const f of folders) if (f.name === head) candidates.push({ root: f.path, absolute: resolve(f.path, ...rest) });
    for (const f of folders) candidates.push({ root: f.path, absolute: resolve(f.path, path) });
  }
  const inside = candidates.filter(({ root, absolute }) => {
    const rel = relative(root, absolute);
    return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
  });
  return inside.find((c) => existsSync(c.absolute)) ?? inside[0] ?? null;
}

/** The file's contents at HEAD, or "" when git doesn't know it. */
async function gitHead(root: string, absolute: string): Promise<string> {
  try {
    const rel = relative(root, absolute).split("\\").join("/");
    const { stdout } = await exec("git", ["show", `HEAD:./${rel}`], { cwd: root, maxBuffer: 20 * 1024 * 1024 });
    return stdout;
  } catch {
    return "";
  }
}

const lineCount = (text: string) => (text === "" ? 0 : text.split("\n").length - (text.endsWith("\n") ? 1 : 0));

/** Lines added and removed since HEAD; a file git doesn't track is all additions, a missing one all deletions. */
async function lineCounts(
  root: string,
  absolute: string,
  original: string,
  modified: string,
): Promise<{ additions: number; deletions: number }> {
  if (original === "") return { additions: lineCount(modified), deletions: 0 };
  if (modified === "") return { additions: 0, deletions: lineCount(original) };
  try {
    const rel = relative(root, absolute).split("\\").join("/");
    const { stdout } = await exec("git", ["diff", "--numstat", "HEAD", "--", rel], { cwd: root });
    const [added, removed] = stdout.split("\t");
    // Binary files show "-"; an unchanged file shows nothing.
    return { additions: Number(added) || 0, deletions: Number(removed) || 0 };
  } catch {
    return { additions: 0, deletions: 0 };
  }
}
