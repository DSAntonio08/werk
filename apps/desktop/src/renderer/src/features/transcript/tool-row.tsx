import { toolCallSubject } from "@rokura/protocol";
import { CodeBlock, CodePre, languageFor } from "@/components/code-block";
import { FileTree } from "@/components/file-tree";
import { CheckIcon, ChevronRightIcon, SpinnerIcon, XIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import type { Item } from "./transcript-reducer";

export function ToolRow({ item }: { item: Extract<Item, { kind: "tool" }> }) {
  const icon =
    item.status === "running" ? (
      <SpinnerIcon size={12} />
    ) : item.status === "ok" ? (
      <CheckIcon size={12} />
    ) : (
      <XIcon size={12} />
    );
  return (
    <details className={cn("tool", `tool-${item.status}`)}>
      <summary>
        <span className="tool-status">{icon}</span>
        <span className="tool-name">{item.tool}</span>
        <span className="tool-detail">{item.summary ?? toolCallSubject(item.input) ?? ""}</span>
        <ChevronRightIcon size={12} className="tool-chevron" />
      </summary>
      {item.tool === "read_file" && item.status === "ok" ? (
        <FileExcerpt output={item.output} path={toolCallSubject(item.input) ?? ""} />
      ) : item.tool === "list_files" && item.status === "ok" ? (
        <FileTree output={item.output} />
      ) : (
        <CodePre className="code">{item.output || JSON.stringify(item.input, null, 2)}</CodePre>
      )}
    </details>
  );
}

export const NUMBERED_LINE = /^\s*(\d+)\|(.*)$/;

/** read_file output is "    12|code" lines, optionally followed by a "[N more lines…]" note. */
export function FileExcerpt({ output, path }: { output: string; path: string }) {
  const lines = output.split("\n");
  const matches = lines.map((l) => NUMBERED_LINE.exec(l));
  const first = matches.findIndex(Boolean);
  if (first === -1) return <CodePre className="code">{output}</CodePre>;

  let end = first;
  while (end < matches.length && matches[end]) end++;
  const code = matches
    .slice(first, end)
    .map((m) => m![2])
    .join("\n");
  const note = lines.slice(end).join("\n").trim();

  return (
    <div className="file-excerpt">
      <CodeBlock
        className="code"
        code={code}
        language={languageFor(path)}
        startingLineNumber={Number(matches[first]![1])}
      />
      {note && <p className="code-note">{note}</p>}
    </div>
  );
}
