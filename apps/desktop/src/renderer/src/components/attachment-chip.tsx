import { FileIcon, XIcon } from "@/components/icons";

/** An attached file: a thumbnail for images that have one, otherwise its name. */
export function AttachmentChip({
  name,
  preview,
  onRemove,
}: {
  name: string;
  preview?: string | null;
  onRemove?: () => void;
}) {
  return (
    <div
      title={name}
      className="group/chip relative flex h-12 max-w-56 shrink-0 items-center gap-2 overflow-hidden rounded-lg border border-hairline bg-surface-soft text-ink"
    >
      {preview ? (
        <img src={preview} alt={name} className="h-full w-12 object-cover" />
      ) : (
        <div className="flex min-w-0 items-center gap-2 px-3">
          <FileIcon size={16} className="shrink-0 text-muted-ink" />
          <span className="truncate type-small">{name}</span>
        </div>
      )}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          title={`Remove ${name}`}
          className="absolute top-0.5 right-0.5 hidden rounded-full bg-ink/70 p-0.5 text-surface group-hover/chip:block focus-visible:block"
        >
          <XIcon size={12} />
        </button>
      )}
    </div>
  );
}
