import type { Project, ThreadSummary } from "@shared/types";
import { CircleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";
import { CheckIcon, ComposeIcon, FolderIcon, PlusIcon, SettingsIcon } from "@/components/icons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ArtifactIcon, artifactDetail } from "@/features/projects";
import { relativeTime } from "@/lib/relative-time";

const STEPS: { title: string; detail: string; icon: typeof FolderIcon }[] = [
  { title: "Add folders", detail: "Choose the folders Rokura can read and edit.", icon: FolderIcon },
  { title: "Describe a task", detail: "Say what you want done, in plain language.", icon: ComposeIcon },
  { title: "Review the changes", detail: "Look over what Rokura changed before you keep it.", icon: CheckIcon },
];

export function Welcome({ onCreateProject }: { onCreateProject: () => void }) {
  return (
    <div className="project-page">
      <div className="settings-form">
        <div className="project-page-header">
          <h1 className="project-page-title">Start with a folder.</h1>
          <p className="muted">Rokura reads and edits code only inside the folders you give it.</p>
        </div>

        <section className="settings-group">
          <div className="settings-group-head">
            <h2 className="settings-group-title">How it works</h2>
          </div>
          <Card className="settings-card">
            {STEPS.map(({ title, detail, icon: Icon }) => (
              <div key={title} className="item-row">
                <div className="item-main">
                  <span className="provider-avatar provider-avatar-neutral item-icon" aria-hidden>
                    <Icon size={16} />
                  </span>
                  <span className="item-text">
                    <span className="item-name">{title}</span>
                    <span className="item-detail">{detail}</span>
                  </span>
                </div>
              </div>
            ))}
          </Card>
        </section>

        <div className="project-page-actions">
          <Button onClick={onCreateProject}>
            <PlusIcon size={13} />
            New project
          </Button>
        </div>
      </div>
    </div>
  );
}

export function StartError({
  error,
  source,
  onOpenSettings,
  onEditProject,
}: {
  error: string;
  source: "project" | "settings" | null;
  onOpenSettings: () => void;
  onEditProject: () => void;
}) {
  return (
    <div className="home">
      <div className="hero">
        <span className="eyebrow">Almost there</span>
        <h1 className="display">Rokura can't start yet.</h1>
        <div className="hero-alert">
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        </div>
        {source === "project" ? (
          <Button size="lg" onClick={onEditProject}>
            <FolderIcon />
            Edit project
          </Button>
        ) : (
          <Button size="lg" onClick={onOpenSettings}>
            <SettingsIcon />
            Open settings
          </Button>
        )}
      </div>
    </div>
  );
}

/** An empty thread: the project it works in, the composer front and centre, and a way back to recent work. */
export function NewThread({
  project,
  recent,
  composer,
}: {
  project: Project;
  recent: ThreadSummary[];
  composer: ReactNode;
}) {
  return (
    <div className="start">
      <header className="start-header">
        <h1 className="start-title">{project.name}</h1>
        <p className="start-artifacts">
          {project.artifacts.map((a) => (
            <span key={a.id} className="start-artifact" title={a.problem ?? artifactDetail(a)}>
              <ArtifactIcon kind={a.kind} size={12} />
              {a.name}
            </span>
          ))}
        </p>
      </header>

      {composer}

      {recent.length > 0 && (
        <section className="start-recent">
          <h2 className="start-section">Recent</h2>
          <ul>
            {recent.map((t) => (
              <li key={t.id}>
                <button type="button" className="start-thread" onClick={() => void window.rokura.openThread(t.id)}>
                  <span className="start-thread-title">{t.title}</span>
                  <span className="start-thread-time">{relativeTime(t.updatedAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
