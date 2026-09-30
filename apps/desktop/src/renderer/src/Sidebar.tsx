import { useState } from "react";
import type { Project, ThreadSummary, Workspace } from "../../shared/api";
import { ChevronRightIcon, FolderIcon, MoreIcon, PencilIcon, PlusIcon, SidebarIcon, SpinnerIcon, TrashIcon, cx } from "./ui";

const COLLAPSED_KEY = "roku.collapsedProjects";

function loadCollapsed(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]"));
  } catch {
    return new Set();
  }
}

export function Sidebar({
  workspace,
  onNewProject,
  onEditProject,
  onCollapse,
}: {
  workspace: Workspace;
  onNewProject: () => void;
  onEditProject: (project: Project) => void;
  onCollapse: () => void;
}) {
  const [collapsed, setCollapsed] = useState(loadCollapsed);
  const toggle = (id: string) => {
    const next = new Set(collapsed);
    if (!next.delete(id)) next.add(id);
    setCollapsed(next);
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]));
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <span className="sidebar-heading">Projects</span>
        <span className="sidebar-top-actions">
          <button className="sidebar-action" onClick={onNewProject} title="New project" aria-label="New project">
            <PlusIcon size={14} />
          </button>
          <button className="sidebar-action" onClick={onCollapse} title="Hide sidebar" aria-label="Hide sidebar">
            <SidebarIcon size={15} />
          </button>
        </span>
      </div>
      <nav className="sidebar-scroll">
        {workspace.projects.length === 0 && <p className="sidebar-empty">No projects yet.</p>}
        {workspace.projects.map((project) => {
          const open = !collapsed.has(project.id);
          const active = workspace.activeProjectId === project.id;
          const threads = workspace.threads.filter((t) => t.projectId === project.id);
          const drafting = active && workspace.activeThreadId === null;
          return (
            <section key={project.id} className="sidebar-project">
              <div className={cx("sidebar-row", "sidebar-project-row", active && "sidebar-row-current")}>
                <button className="sidebar-row-main" onClick={() => toggle(project.id)} aria-expanded={open}>
                  <ChevronRightIcon size={11} className={cx("sidebar-chevron", open && "sidebar-chevron-open")} />
                  <FolderIcon size={13} />
                  <span className="sidebar-label">{project.name}</span>
                  {project.folders.length > 1 && (
                    <span className="sidebar-meta" title={`${project.folders.length} folders`}>
                      {project.folders.length}
                    </span>
                  )}
                </button>
                <span className="sidebar-row-actions">
                  <button className="sidebar-action" onClick={() => onEditProject(project)} title="Edit project" aria-label="Edit project">
                    <MoreIcon size={14} />
                  </button>
                  <button
                    className="sidebar-action"
                    onClick={() => {
                      if (!open) toggle(project.id);
                      void window.roku.newThread(project.id);
                    }}
                    title="New thread"
                    aria-label="New thread"
                  >
                    <PlusIcon size={14} />
                  </button>
                </span>
              </div>
              {open && (
                <ul className="sidebar-threads">
                  {drafting && (
                    <li className="sidebar-row sidebar-thread sidebar-row-active">
                      <span className="sidebar-row-main">
                        <span className="sidebar-label sidebar-draft">New thread</span>
                      </span>
                    </li>
                  )}
                  {threads.map((thread) => (
                    <ThreadRow key={thread.id} thread={thread} active={workspace.activeThreadId === thread.id} />
                  ))}
                  {threads.length === 0 && !drafting && (
                    <li>
                      <button className="sidebar-hint" onClick={() => void window.roku.newThread(project.id)}>
                        Start a thread
                      </button>
                    </li>
                  )}
                </ul>
              )}
            </section>
          );
        })}
      </nav>
    </aside>
  );
}

function ThreadRow({ thread, active }: { thread: ThreadSummary; active: boolean }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(thread.title);

  const startEditing = () => {
    setTitle(thread.title);
    setEditing(true);
  };
  const commit = () => {
    setEditing(false);
    if (title.trim() && title !== thread.title) void window.roku.renameThread(thread.id, title);
    else setTitle(thread.title);
  };

  return (
    <li className={cx("sidebar-row", "sidebar-thread", active && "sidebar-row-active")}>
      {editing ? (
        <input
          className="sidebar-rename"
          value={title}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") {
              setTitle(thread.title);
              setEditing(false);
            }
          }}
        />
      ) : (
        <>
          <button
            className="sidebar-row-main"
            onClick={() => void window.roku.openThread(thread.id)}
            onDoubleClick={startEditing}
            title={thread.title}
          >
            <span className="sidebar-label">{thread.title}</span>
            <ThreadStatusMark thread={thread} />
          </button>
          <span className="sidebar-row-actions">
            <button className="sidebar-action" onClick={startEditing} title="Rename" aria-label="Rename thread">
              <PencilIcon size={12} />
            </button>
            <button
              className="sidebar-action"
              onClick={() => {
                if (confirm(`Delete "${thread.title}"? This can't be undone.`)) void window.roku.deleteThread(thread.id);
              }}
              title="Delete"
              aria-label="Delete thread"
            >
              <TrashIcon size={12} />
            </button>
          </span>
        </>
      )}
    </li>
  );
}

function ThreadStatusMark({ thread }: { thread: ThreadSummary }) {
  if (thread.status === "running") return <SpinnerIcon size={12} className="sidebar-status" />;
  if (thread.status === "waiting") return <span className="sidebar-attention" title="Needs approval" />;
  return <span className="sidebar-meta">{relativeTime(thread.updatedAt)}</span>;
}

export function relativeTime(ms: number): string {
  const minutes = Math.floor((Date.now() - ms) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
