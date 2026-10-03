import { MAX_ATTACHMENTS } from "@rokura/protocol";
import type { AttachmentInput } from "@shared/inputs";
import { useCallback, useState } from "react";

export interface PendingAttachment {
  key: string;
  file: File;
  /** A data URL for images, once read. */
  preview?: string;
}

export type Attachments = ReturnType<typeof useAttachments>;

let nextKey = 0;

/** Files waiting to go out with the next message. */
export function useAttachments() {
  const [items, setItems] = useState<PendingAttachment[]>([]);

  const add = useCallback((files: Iterable<File>) => {
    const added = [...files].map((file) => ({ key: `a${nextKey++}`, file }));
    setItems((prev) => [...prev, ...added].slice(0, MAX_ATTACHMENTS));
    for (const { key, file } of added) {
      if (!file.type.startsWith("image/")) continue;
      const reader = new FileReader();
      reader.onload = () => {
        const preview = reader.result as string;
        setItems((prev) => prev.map((a) => (a.key === key ? { ...a, preview } : a)));
      };
      reader.readAsDataURL(file);
    }
  }, []);

  const remove = useCallback((key: string) => setItems((prev) => prev.filter((a) => a.key !== key)), []);
  const clear = useCallback(() => setItems([]), []);

  return { items, add, remove, clear };
}

/** What main needs to store the files: a path when there is one, otherwise the bytes (e.g. a pasted image). */
export async function toAttachmentInputs(items: readonly PendingAttachment[]): Promise<AttachmentInput[]> {
  return Promise.all(
    items.map(async ({ file }) => {
      const path = window.rokura.pathForFile(file);
      if (path) return { path };
      return { name: file.name, mediaType: file.type, data: new Uint8Array(await file.arrayBuffer()) };
    }),
  );
}

/** Lets an area take dropped files. `dragging` is true while files are held over it. */
export function useFileDrop(onFiles: (files: FileList) => void) {
  const [dragging, setDragging] = useState(false);
  const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");

  const handlers = {
    onDragOver: (e: React.DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      setDragging(true);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
    },
    onDrop: (e: React.DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(false);
      onFiles(e.dataTransfer.files);
    },
  };
  return { dragging, handlers };
}
