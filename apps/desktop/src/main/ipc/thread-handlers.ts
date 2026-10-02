import type { AppContext } from "../app-context";
import type { Handlers } from "./register";

type ThreadHandlers = Pick<
  Handlers,
  "newThread" | "openThread" | "renameThread" | "deleteThread" | "getSession" | "send"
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

    getSession: () => ctx.sessionInfo(),

    send(msg) {
      let threadId = store.activeThreadId;
      if (!threadId) {
        // A blank thread becomes real with its first message.
        const projectId = store.activeProjectId;
        if (msg.type !== "session.message") return;
        if (!projectId) throw new Error("Create a project to start.");
        ctx.runtime(projectId, null);
        threadId = store.createThread(projectId, msg.text, settings.modelFor(null)?.id).id;
        ctx.activate(projectId, threadId);
      }
      const session = ctx.threads.session(threadId);
      if (msg.type === "session.message" && session.running) throw new Error("The agent is still working.");
      // Turns can run for minutes, so don't hold the IPC call open; progress arrives as events.
      session.handle(msg).catch((err: Error) => console.error("Session error:", err));
    },
  };
}
