import type { Project } from "@shared/types";
import { CircleAlertIcon } from "lucide-react";
import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Composer, ComposerControls } from "@/features/composer";
import { ContextPanel, ContextToggle } from "@/features/context-meter";
import { NewThread, StartError, Welcome } from "@/features/home";
import { ProjectPage } from "@/features/projects";
import { SettingsPage, type SettingsTabId } from "@/features/settings";
import { Sidebar, useSidebarOpen } from "@/features/sidebar";
import { TranscriptView } from "@/features/transcript";
import { cn } from "@/lib/utils";
import { Titlebar } from "./titlebar";
import { useAppState } from "./use-app-state";

export function App() {
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>("models");
  const [contextOpen, setContextOpen] = useState(false);
  /** undefined: not shown; null: creating a new project. */
  const [editingProject, setEditingProject] = useState<Project | null | undefined>(undefined);
  const [draft, setDraft] = useState<{ text: string }>();
  const [sidebarOpen, toggleSidebar] = useSidebarOpen();

  const { settings, setSettings, workspace, session, transcript, send, answer, stop } = useAppState({
    onSettingsLoaded: (s) => {
      if (s.models.every((m) => m.keySource === "missing")) setShowSettings(true);
    },
    onSessionShown: (_info, navigated) => {
      // Changing settings refreshes the session too; only navigating elsewhere should leave the settings page.
      if (navigated) setShowSettings(false);
      setDraft(undefined);
      setEditingProject(undefined);
    },
  });

  if (!settings || !workspace || !session) return null;

  const project = workspace.projects.find((p) => p.id === session.projectId);
  const thread = workspace.threads.find((t) => t.id === session.threadId);
  const ready = Boolean(project && !session.error);
  const showingProjectPage = editingProject !== undefined || showSettings;
  // Settings overlays the current view, so closing it returns to where the user was.
  const openSettings = () => setShowSettings(true);
  const newThread = () => project && void window.rokura.newThread(project.id);
  const editProject = () => project && setEditingProject(project);
  const hasItems = transcript.items.length > 0;

  const composer = (docked: boolean) => (
    <Composer
      docked={docked}
      draft={draft}
      disabled={!ready}
      running={transcript.running}
      onSend={(text) => {
        setDraft(undefined);
        void send(text);
      }}
      onStop={stop}
      left={
        <ComposerControls
          settings={settings}
          session={session}
          onSettings={setSettings}
          onAddModel={() => {
            setSettingsTab("models");
            openSettings();
          }}
        />
      }
      above={
        contextOpen && session.contextWindow ? (
          <ContextPanel
            contextTokens={transcript.contextTokens}
            contextWindow={session.contextWindow}
            breakdown={transcript.contextBreakdown}
            onNewChat={newThread}
          />
        ) : null
      }
      right={
        session.contextWindow ? (
          <ContextToggle
            contextTokens={transcript.contextTokens}
            contextWindow={session.contextWindow}
            open={contextOpen}
            onToggle={() => setContextOpen((open) => !open)}
          />
        ) : null
      }
    />
  );

  return (
    <div className={cn("app", !sidebarOpen && "app-sidebar-hidden")}>
      {/* Stays mounted so it can slide; inert keeps the hidden sidebar out of tab order. */}
      <div className="sidebar-shell" inert={!sidebarOpen}>
        <Sidebar
          workspace={workspace}
          creatingProject={editingProject === null}
          onNewProject={() => {
            setShowSettings(false);
            setEditingProject(null);
          }}
          onEditProject={(p) => {
            setShowSettings(false);
            setEditingProject(p);
          }}
          onOpenSettings={openSettings}
          onCollapse={toggleSidebar}
          settingsTab={showSettings ? settingsTab : null}
          onSettingsTab={setSettingsTab}
          onCloseSettings={() => setShowSettings(false)}
        />
      </div>

      <div className="main">
        <Titlebar
          sidebarOpen={sidebarOpen}
          settingsTab={showSettings ? settingsTab : null}
          project={project}
          threadTitle={thread?.title}
          onShowSidebar={toggleSidebar}
          onEditProject={editProject}
          onNewThread={newThread}
          onOpenSettings={openSettings}
        />

        <main className="transcript">
          {showSettings ? (
            <SettingsPage
              settings={settings}
              tab={settingsTab}
              onClose={() => setShowSettings(false)}
              onSave={async (update) => {
                setSettings(await window.rokura.updateSettings(update));
              }}
              onCredentials={{
                add: async (input) => void setSettings(await window.rokura.addCredential(input)),
                update: async (id, update) => void setSettings(await window.rokura.updateCredential(id, update)),
                remove: async (id) => void setSettings(await window.rokura.removeCredential(id)),
              }}
              onModels={{
                add: async (inputs) => void setSettings(await window.rokura.addModels(inputs)),
                update: async (id, update) => void setSettings(await window.rokura.updateModel(id, update)),
                remove: async (id) => void setSettings(await window.rokura.removeModel(id)),
              }}
            />
          ) : showingProjectPage ? (
            <ProjectPage
              key={editingProject?.id ?? "new"}
              project={editingProject ?? undefined}
              onClose={() => setEditingProject(undefined)}
            />
          ) : !project ? (
            <Welcome onCreateProject={() => setEditingProject(null)} />
          ) : session.error && !hasItems ? (
            <StartError
              error={session.error}
              source={session.errorSource}
              onOpenSettings={openSettings}
              onEditProject={editProject}
            />
          ) : !hasItems ? (
            <NewThread
              project={project}
              recent={workspace.threads.filter((t) => t.projectId === project.id).slice(0, 4)}
              sandbox={session.sandbox}
              composer={composer(false)}
              onPick={(text) => setDraft({ text })}
            />
          ) : (
            <TranscriptView items={transcript.items} running={transcript.running} onAnswer={answer} />
          )}
        </main>

        {!showingProjectPage && project && session.error && hasItems && (
          <div className="composer-dock">
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertDescription>{session.error}</AlertDescription>
            </Alert>
          </div>
        )}

        {!showingProjectPage && project && !session.error && hasItems && composer(true)}
      </div>
    </div>
  );
}
