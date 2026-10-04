import { basename } from "node:path";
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
  | "getSession"
  | "send"
  | "sendMessage"
  | "attachmentPreview"
  | "getThreadContext"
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
      const model = ctx.settings.modelFor(meta.modelId);
      const cost = model && ctx.catalog[model.providerId]?.models.find((m) => m.id === model.modelId)?.cost;
      return { ...context, pricing: model && cost ? { modelName: model.name, ...cost } : null };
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
