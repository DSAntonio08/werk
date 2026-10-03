import type { Project, ThreadSummary } from "@shared/types";
import { CircleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";
import { CheckIcon, ComposeIcon, FolderIcon, PlusIcon, SettingsIcon } from "@/components/icons";
import { ItemDetail, ItemIcon, ItemMain, ItemName, ItemRow, ItemText } from "@/components/item-row";
import { Page, PageActions, PageBody, PageDescription, PageHeader, PageTitle } from "@/components/page";
import { SettingsCard, SettingsGroup, SettingsGroupHead, SettingsGroupTitle } from "@/components/settings-group";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ArtifactIcon, artifactDetail } from "@/features/projects";
import { relativeTime } from "@/lib/relative-time";

const STEPS: { title: string; detail: string; icon: typeof FolderIcon }[] = [
  { title: "Add folders", detail: "Choose the folders Rokura can read and edit.", icon: FolderIcon },
  { title: "Describe a task", detail: "Say what you want done, in plain language.", icon: ComposeIcon },
  { title: "Review the changes", detail: "Look over what Rokura changed before you keep it.", icon: CheckIcon },
];

export function Welcome({ onCreateProject }: { onCreateProject: () => void }) {
  return (
    <Page>
      <PageBody>
        <PageHeader>
          <PageTitle>Start with a folder.</PageTitle>
          <PageDescription>Rokura reads and edits code only inside the folders you give it.</PageDescription>
        </PageHeader>

        <SettingsGroup>
          <SettingsGroupHead>
            <SettingsGroupTitle>How it works</SettingsGroupTitle>
          </SettingsGroupHead>
          <SettingsCard>
            {STEPS.map(({ title, detail, icon: Icon }) => (
              <ItemRow key={title}>
                <ItemMain>
                  <ItemIcon>
                    <Icon size={16} />
                  </ItemIcon>
                  <ItemText>
                    <ItemName>{title}</ItemName>
                    <ItemDetail>{detail}</ItemDetail>
                  </ItemText>
                </ItemMain>
              </ItemRow>
            ))}
          </SettingsCard>
        </SettingsGroup>

        <PageActions>
          <Button onClick={onCreateProject}>
            <PlusIcon size={13} />
            New project
          </Button>
        </PageActions>
      </PageBody>
    </Page>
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
        <span className="type-eyebrow uppercase text-muted-ink">Almost there</span>
        <h1 className="display type-display text-ink">Rokura can't start yet.</h1>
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
