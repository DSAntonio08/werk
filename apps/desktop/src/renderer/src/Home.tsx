import type { ReactNode } from "react";
import type { Project, ThreadSummary } from "../../shared/api";
import { relativeTime } from "./Sidebar";
import { Alert, Button, FeatureCard, FolderIcon, SettingsIcon, ShieldIcon } from "./ui";

const STARTERS: { label: string; prompt: string }[] = [
  {
    label: "Explain the codebase",
    prompt: "Give me a tour of this codebase: its structure, entry points, and the key modules and how they fit together.",
  },
  {
    label: "Find bugs",
    prompt: "Look through this project for likely bugs or unhandled edge cases, and explain the most important ones with suggested fixes.",
  },
  {
    label: "Add tests",
    prompt: "Find the most important code in this project that lacks tests, and write tests for it.",
  },
  {
    label: "Suggest cleanups",
    prompt: "Review this project for dead code, duplication, and unclear naming, and propose a short list of cleanups.",
  },
];

export function Welcome({ onCreateProject }: { onCreateProject: () => void }) {
  return (
    <div className="home">
      <div className="hero">
        <span className="eyebrow">Welcome to Roku</span>
        <h1 className="display">A coding agent that works in your folders.</h1>
        <p className="hero-body">
          Create a project to get started. A project is one or more folders, and Roku reads and edits code only inside them.
        </p>
        <Button variant="primary" size="lg" onClick={onCreateProject}>
          <FolderIcon />
          Create project
        </Button>
      </div>
      <div className="feature-grid three">
        <FeatureCard tone="accent-2" title="Reads before it writes">
          <p>Explores your code with search and file reads to understand it first.</p>
        </FeatureCard>
        <FeatureCard tone="accent-3" title="Asks before changing">
          <p>Every edit and risky command can wait for your approval.</p>
        </FeatureCard>
        <FeatureCard tone="accent-4" title="Stays on your machine">
          <p>Keys live in your OS keychain. Work happens in a local sandbox.</p>
        </FeatureCard>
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
        <h1 className="display">Roku can't start yet.</h1>
        <div className="hero-alert">
          <Alert tone="error">{error}</Alert>
        </div>
        {source === "project" ? (
          <Button variant="primary" size="lg" onClick={onEditProject}>
            <FolderIcon />
            Edit project
          </Button>
        ) : (
          <Button variant="primary" size="lg" onClick={onOpenSettings}>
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
  sandbox,
  composer,
  onPick,
}: {
  project: Project;
  recent: ThreadSummary[];
  sandbox: string | null;
  composer: ReactNode;
  /** Puts a starter prompt in the composer for the user to edit and send. */
  onPick: (prompt: string) => void;
}) {
  return (
    <div className="start">
      <header className="start-header">
        <h1 className="start-title">{project.name}</h1>
        <p className="start-folders">
          {project.folders.map((f) => (
            <span key={f.path} className="start-folder" title={f.path}>
              <FolderIcon size={12} />
              {f.name}
            </span>
          ))}
        </p>
      </header>

      {composer}

      <div className="start-starters">
        {STARTERS.map((s) => (
          <button key={s.label} className="start-starter" onClick={() => onPick(s.prompt)}>
            {s.label}
          </button>
        ))}
      </div>

      {recent.length > 0 && (
        <section className="start-recent">
          <h2 className="start-section">Recent</h2>
          <ul>
            {recent.map((t) => (
              <li key={t.id}>
                <button className="start-thread" onClick={() => void window.roku.openThread(t.id)}>
                  <span className="start-thread-title">{t.title}</span>
                  <span className="start-thread-time">{relativeTime(t.updatedAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {sandbox && (
        <p className="start-sandbox">
          <ShieldIcon size={12} />
          {sandbox}
        </p>
      )}
    </div>
  );
}
