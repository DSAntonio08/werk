import type { Project } from "@shared/types";
import { ChevronRightIcon, ComposeIcon, FolderIcon, SettingsIcon, SidebarIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { artifactDetail } from "@/features/projects";
import { SETTINGS_TABS, type SettingsTabId } from "@/features/settings";

/** The draggable strip above the page: where you are, and quick actions. */
export function Titlebar({
  sidebarOpen,
  settingsTab,
  project,
  threadTitle,
  onShowSidebar,
  onEditProject,
  onNewThread,
  onOpenSettings,
}: {
  sidebarOpen: boolean;
  /** The settings tab being shown, or null outside settings. */
  settingsTab: SettingsTabId | null;
  project: Project | undefined;
  threadTitle: string | undefined;
  onShowSidebar: () => void;
  onEditProject: () => void;
  onNewThread: () => void;
  onOpenSettings: () => void;
}) {
  return (
    <header className="titlebar">
      <span className="sidebar-reveal" inert={sidebarOpen}>
        <Button variant="ghost" size="icon-sm" onClick={onShowSidebar} title="Show sidebar">
          <SidebarIcon size={15} />
        </Button>
      </span>
      {settingsTab ? (
        <div className="breadcrumb">
          <span className="breadcrumb-static">
            <SettingsIcon size={14} />
            <span className="breadcrumb-text">Settings</span>
          </span>
          <ChevronRightIcon size={12} className="breadcrumb-sep" />
          <span className="breadcrumb-text breadcrumb-thread">
            {SETTINGS_TABS.find((t) => t.id === settingsTab)?.label}
          </span>
        </div>
      ) : (
        project && (
          <div className="breadcrumb">
            <button
              type="button"
              className="breadcrumb-project"
              onClick={onEditProject}
              title={project.artifacts.map(artifactDetail).join("\n")}
            >
              <FolderIcon size={14} />
              <span className="breadcrumb-text">{project.name}</span>
            </button>
            <ChevronRightIcon size={12} className="breadcrumb-sep" />
            <span className="breadcrumb-text breadcrumb-thread">{threadTitle ?? "New thread"}</span>
          </div>
        )
      )}
      <div className="spacer" />
      {project && (
        <Button variant="ghost" size="icon-sm" onClick={onNewThread} title="New thread">
          <ComposeIcon size={15} />
        </Button>
      )}
      {!sidebarOpen && (
        <Button variant="ghost" size="icon-sm" onClick={onOpenSettings} title="Settings">
          <SettingsIcon size={15} />
        </Button>
      )}
    </header>
  );
}
