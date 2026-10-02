import { ChevronRightIcon, FileIcon, FolderIcon } from "@/components/icons";

type Dir = { name: string; dirs: Map<string, Dir>; files: string[]; count: number };

const newDir = (name: string): Dir => ({ name, dirs: new Map(), files: [], count: 0 });

function build(paths: string[]): Dir {
  const root = newDir("");
  for (const path of paths) {
    const parts = path.split("/").filter(Boolean);
    const file = parts.pop();
    if (!file) continue;
    let dir = root;
    dir.count++;
    for (const part of parts) {
      let next = dir.dirs.get(part);
      if (!next) {
        next = newDir(part);
        dir.dirs.set(part, next);
      }
      next.count++;
      dir = next;
    }
    dir.files.push(file);
  }
  return root;
}

/** Folds single-folder chains ("src" > "renderer" > "src") into one row, like editor explorers do. */
function compact(dir: Dir): Dir {
  let d = dir;
  while (d.files.length === 0 && d.dirs.size === 1) {
    const [only] = d.dirs.values();
    d = { ...only!, name: d.name ? `${d.name}/${only!.name}` : only!.name };
  }
  return { ...d, dirs: new Map([...d.dirs].map(([k, v]) => [k, compact(v)])) };
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/** Small listings open fully; big ones open only the top level so the shape is visible at a glance. */
const OPEN_ALL_BELOW = 40;

function Entries({ dir, depth, openAll }: { dir: Dir; depth: number; openAll: boolean }) {
  const dirs = [...dir.dirs.values()].sort((a, b) => byName(a.name, b.name));
  const files = [...dir.files].sort(byName);
  return (
    <ul className="file-tree-list">
      {dirs.map((d) => (
        <li key={d.name}>
          <details open={openAll || depth === 0}>
            <summary className="file-tree-row file-tree-dir">
              <ChevronRightIcon size={11} className="file-tree-chevron" />
              <FolderIcon size={13} />
              <span className="file-tree-name">{d.name}</span>
              <span className="file-tree-count">{d.count}</span>
            </summary>
            <Entries dir={d} depth={depth + 1} openAll={openAll} />
          </details>
        </li>
      ))}
      {files.map((f) => (
        <li key={f} className="file-tree-row file-tree-file">
          <FileIcon size={13} />
          <span className="file-tree-name">{f}</span>
        </li>
      ))}
    </ul>
  );
}

/** list_files output is one path per line, optionally followed by a "[N more files not shown]" note. */
export function FileTree({ output }: { output: string }) {
  const lines = output.split("\n").map((l) => l.trim());
  const paths = lines.filter((l) => l && !l.startsWith("[") && l !== "(no files)");
  const note = lines.find((l) => l.startsWith("["))?.slice(1, -1);

  if (paths.length === 0) return <p className="file-tree-empty">No files</p>;

  const root = build(paths);
  root.dirs = new Map([...root.dirs].map(([k, v]) => [k, compact(v)]));

  return (
    <div className="file-tree">
      <Entries dir={root} depth={0} openAll={paths.length < OPEN_ALL_BELOW} />
      {note && <p className="file-tree-note">{note}</p>}
    </div>
  );
}
