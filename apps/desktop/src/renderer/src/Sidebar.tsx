import { useState } from "react";
import type { Project, ThreadSummary, Workspace } from "../../shared/api";
import { SETTINGS_TABS, type SettingsTabId } from "./SettingsPage";
import {
  Button,
  ChevronLeftIcon,
  ChevronRightIcon,
  cx,
  FolderIcon,
  Input,
  MoreIcon,
  PencilIcon,
  PlusIcon,
  SettingsIcon,
  SidebarIcon,
  SpinnerIcon,
  TrashIcon,
} from "./ui";

const COLLAPSED_KEY = "rokura.collapsedProjects";

function loadCollapsed(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]"));
  } catch {
    return new Set();
  }
}

export function Sidebar({
  workspace,
  creatingProject,
  onNewProject,
  onEditProject,
  onOpenSettings,
  onCollapse,
  settingsTab,
  onSettingsTab,
  onCloseSettings,
}: {
  workspace: Workspace;
  creatingProject: boolean;
  onNewProject: () => void;
  onEditProject: (project: Project) => void;
  onOpenSettings: () => void;
  onCollapse: () => void;
  /** Non-null while settings is open; the sidebar then shows settings navigation. */
  settingsTab: SettingsTabId | null;
  onSettingsTab: (tab: SettingsTabId) => void;
  onCloseSettings: () => void;
}) {
  const [collapsed, setCollapsed] = useState(loadCollapsed);
  const toggle = (id: string) => {
    const next = new Set(collapsed);
    if (!next.delete(id)) next.add(id);
    setCollapsed(next);
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]));
  };

  if (settingsTab) {
    return (
      <aside className="sidebar">
        <div className="sidebar-top">
          <Button
            variant="ghost"
            size="icon-xs"
            className="sidebar-action"
            onClick={onCollapse}
            title="Hide sidebar"
            aria-label="Hide sidebar"
          >
            <SidebarIcon size={15} />
          </Button>
        </div>
        <div className="sidebar-primary">
          <Button variant="ghost" className="sidebar-nav justify-start" onClick={onCloseSettings}>
            <ChevronLeftIcon size={14} />
            Back
          </Button>
        </div>
        <nav className="sidebar-scroll">
          <h2 className="sidebar-section">Settings</h2>
          <div className="sidebar-tabs">
            {SETTINGS_TABS.map((t) => (
              <Button
                key={t.id}
                variant="ghost"
                className={cx("sidebar-nav justify-start", settingsTab === t.id && "sidebar-nav-active")}
                onClick={() => onSettingsTab(t.id)}
                aria-current={settingsTab === t.id ? "page" : undefined}
              >
                <t.icon size={14} />
                {t.label}
              </Button>
            ))}
          </div>
        </nav>
      </aside>
    );
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <Button
          variant="ghost"
          size="icon-xs"
          className="sidebar-action"
          onClick={onCollapse}
          title="Hide sidebar"
          aria-label="Hide sidebar"
        >
          <SidebarIcon size={15} />
        </Button>
      </div>
      <div className="sidebar-primary">
        <Button
          variant="ghost"
          className={cx("sidebar-nav justify-start", creatingProject && "sidebar-nav-active")}
          onClick={onNewProject}
        >
          <PlusIcon size={14} />
          New project
        </Button>
      </div>
      <nav className="sidebar-scroll">
        <h2 className="sidebar-section">Projects</h2>
        {workspace.projects.length === 0 && <p className="sidebar-empty">Your projects will show up here.</p>}
        {workspace.projects.map((project) => {
          const open = !collapsed.has(project.id);
          const active = workspace.activeProjectId === project.id;
          const threads = workspace.threads.filter((t) => t.projectId === project.id);
          const drafting = active && workspace.activeThreadId === null;
          return (
            <section key={project.id} className="sidebar-project">
              <div className={cx("sidebar-row", "sidebar-project-row", active && "sidebar-row-current")}>
                <button
                  type="button"
                  className="sidebar-row-main"
                  onClick={() => toggle(project.id)}
                  aria-expanded={open}
                >
                  <ChevronRightIcon size={11} className={cx("sidebar-chevron", open && "sidebar-chevron-open")} />
                  <FolderIcon size={13} />
                  <span className="sidebar-label">{project.name}</span>
                  {project.artifacts.length > 1 && (
                    <span className="sidebar-meta" title={`${project.artifacts.length} artifacts`}>
                      {project.artifacts.length}
                    </span>
                  )}
                </button>
                <span className="sidebar-row-actions">
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    className="sidebar-action"
                    onClick={() => onEditProject(project)}
                    title="Edit project"
                    aria-label="Edit project"
                  >
                    <MoreIcon size={14} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    className="sidebar-action"
                    onClick={() => {
                      if (!open) toggle(project.id);
                      void window.rokura.newThread(project.id);
                    }}
                    title="New thread"
                    aria-label="New thread"
                  >
                    <PlusIcon size={14} />
                  </Button>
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
                      <button
                        type="button"
                        className="sidebar-hint"
                        onClick={() => void window.rokura.newThread(project.id)}
                      >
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
      <div className="sidebar-footer">
        <Button variant="ghost" className="sidebar-nav justify-start" onClick={onOpenSettings}>
          <SettingsIcon size={14} />
          Settings
        </Button>
      </div>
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
    if (title.trim() && title !== thread.title) void window.rokura.renameThread(thread.id, title);
    else setTitle(thread.title);
  };

  return (
    <li className={cx("sidebar-row", "sidebar-thread", active && "sidebar-row-active")}>
      {editing ? (
        <Input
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
            type="button"
            className="sidebar-row-main"
            onClick={() => void window.rokura.openThread(thread.id)}
            onDoubleClick={startEditing}
            title={thread.title}
          >
            <span className="sidebar-label">{thread.title}</span>
            <ThreadStatusMark thread={thread} />
          </button>
          <span className="sidebar-row-actions">
            <Button
              variant="ghost"
              size="icon-xs"
              className="sidebar-action"
              onClick={startEditing}
              title="Rename"
              aria-label="Rename thread"
            >
              <PencilIcon size={12} />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              className="sidebar-action"
              onClick={() => {
                if (confirm(`Delete "${thread.title}"? This can't be undone.`))
                  void window.rokura.deleteThread(thread.id);
              }}
              title="Delete"
              aria-label="Delete thread"
            >
              <TrashIcon size={12} />
            </Button>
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
