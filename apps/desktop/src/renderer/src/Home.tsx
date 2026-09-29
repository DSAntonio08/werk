import { Alert, Badge, Button, FeatureCard, FolderIcon, SettingsIcon, type Tone } from "./ui";

const SUGGESTIONS: { tone: Tone; title: string; body: string; prompt: string }[] = [
  {
    tone: "accent-1",
    title: "Map the codebase",
    body: "A guided tour of the structure, entry points and key modules.",
    prompt: "Give me a tour of this codebase: its structure, entry points, and the key modules and how they fit together.",
  },
  {
    tone: "accent-2",
    title: "Hunt for bugs",
    body: "Find likely defects and unhandled edge cases, with suggested fixes.",
    prompt:
      "Look through this project for likely bugs or unhandled edge cases, and explain the most important ones with suggested fixes.",
  },
  {
    tone: "accent-3",
    title: "Write tests",
    body: "Add coverage where it matters most and is thinnest today.",
    prompt: "Find the most important code in this project that lacks tests, and write tests for it.",
  },
  {
    tone: "accent-4",
    title: "Tidy up",
    body: "Spot dead code, duplication and names that could be clearer.",
    prompt: "Review this project for dead code, duplication, and unclear naming, and propose a short list of cleanups.",
  },
];

export function Welcome({ onOpenFolder }: { onOpenFolder: () => void }) {
  return (
    <div className="home">
      <div className="hero">
        <span className="eyebrow">Welcome to Roku</span>
        <h1 className="display">A coding agent that works in your folder.</h1>
        <p className="hero-body">Pick a project to get started. Roku reads and edits code only inside the folder you choose.</p>
        <Button variant="primary" size="lg" onClick={onOpenFolder}>
          <FolderIcon />
          Open folder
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

export function StartError({ error, onOpenSettings }: { error: string; onOpenSettings: () => void }) {
  return (
    <div className="home">
      <div className="hero">
        <span className="eyebrow">Almost there</span>
        <h1 className="display">Roku can't start yet.</h1>
        <div className="hero-alert">
          <Alert tone="error">{error}</Alert>
        </div>
        <Button variant="primary" size="lg" onClick={onOpenSettings}>
          <SettingsIcon />
          Open settings
        </Button>
      </div>
    </div>
  );
}

export function Suggestions({
  workspaceName,
  sandbox,
  disabled,
  onPick,
}: {
  workspaceName: string;
  sandbox: string | null;
  disabled: boolean;
  onPick: (prompt: string) => void;
}) {
  return (
    <div className="home">
      <div className="hero">
        <span className="eyebrow">{workspaceName}</span>
        <h1 className="display">What should we build today?</h1>
        {sandbox && (
          <Badge outline mono>
            {sandbox}
          </Badge>
        )}
      </div>
      <div className="feature-grid">
        {SUGGESTIONS.map((s) => (
          <FeatureCard key={s.title} tone={s.tone} title={s.title} disabled={disabled} onClick={() => onPick(s.prompt)}>
            <p>{s.body}</p>
          </FeatureCard>
        ))}
      </div>
    </div>
  );
}
