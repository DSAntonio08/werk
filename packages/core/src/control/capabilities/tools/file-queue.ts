import type {Sandbox} from '../../../execution/sandbox.ts';

/** The last change queued for each file, by its resolved path. */
const queues = new WeakMap<Sandbox, Map<string, Promise<unknown>>>();

/**
 * Runs `change` once every earlier change to the same file in this sandbox has finished, so edits sent in parallel each
 * start from the text the one before left instead of overwriting it. Changes to other files don't wait.
 */
export async function queueFileChange<T>(
  sandbox: Sandbox,
  path: string,
  change: () => Promise<T>,
): Promise<T> {
  const file = sandbox.resolve(path);
  const queue = queues.get(sandbox) ?? new Map<string, Promise<unknown>>();
  queues.set(sandbox, queue);

  // A change that failed doesn't stop the ones after it.
  const result = (queue.get(file) ?? Promise.resolve()).then(change, change);
  queue.set(file, result);

  try {
    return await result;
  } finally {
    if (queue.get(file) === result) queue.delete(file);
  }
}
