import type { MessageIntent } from "@rokura/protocol";

/**
 * The message asking the agent to commit a thread's changes, and push them too when `push` is set. The text is what
 * the model reads; the intent is what marks it as a commit request in the thread, so a message the user types is
 * never mistaken for one.
 */
export function commitRequest(paths: string[], push = false): { text: string; intent: MessageIntent } {
  const files = paths.map((p) => `- ${p}`).join("\n");
  const then = push ? "\n\nThen push the commit to the remote." : "";
  return {
    text: `Commit the changes you made in this thread with a clear commit message. Only commit these files:\n${files}${then}`,
    intent: push ? { kind: "commit", paths, push } : { kind: "commit", paths },
  };
}
