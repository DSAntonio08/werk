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
    <div className="mx-auto flex min-h-full max-w-(--content-width) animate-[rise-in_400ms_var(--ease-out)] flex-col justify-center gap-12 px-6 pt-16 pb-8">
      <div className="flex flex-col items-start gap-4">
        <span className="type-eyebrow uppercase text-muted-ink">Almost there</span>
        <h1 className="max-w-[620px] type-display text-ink">Rokura can't start yet.</h1>
        <Alert variant="destructive" className="max-w-[560px]">
          <CircleAlertIcon />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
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
    // The empty ::after sits the content a little above centre, where the eye rests.
    <div className="mx-auto flex min-h-full max-w-(--content-width) animate-[rise-in_300ms_var(--ease-out)] flex-col justify-center gap-4 px-6 pt-8 pb-6 after:flex-[0_0_12vh]">
      <header className="flex flex-col gap-1.5 px-1">
        <h1 className="font-sans text-[20px] leading-[1.3] font-semibold tracking-[-0.01em] text-ink">
          {project.name}
        </h1>
        <p className="flex flex-wrap gap-3 type-small text-muted-ink">
          {project.artifacts.map((a) => (
            <span
              key={a.id}
              className="inline-flex items-center gap-[5px] [&_svg]:text-muted-soft"
              title={a.problem ?? artifactDetail(a)}
            >
              <ArtifactIcon kind={a.kind} size={12} />
              {a.name}
            </span>
          ))}
        </p>
      </header>

      {composer}

      {recent.length > 0 && (
        <section className="mt-4">
          <h2 className="mb-1 px-2 type-caption font-semibold text-muted-ink">Recent</h2>
          <ul>
            {recent.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  className="flex h-8 w-full cursor-pointer items-center gap-3 rounded-(--radius-sm) bg-transparent px-2 text-left type-small text-body-strong transition-[background-color] duration-(--duration-fast) ease-(--ease-out) hover:bg-surface-card hover:text-ink"
                  onClick={() => void window.rokura.openThread(t.id)}
                >
                  <span className="min-w-0 flex-1 truncate">{t.title}</span>
                  <span className="shrink-0 type-caption text-muted-soft tabular-nums">
                    {relativeTime(t.updatedAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
