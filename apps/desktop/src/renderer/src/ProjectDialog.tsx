import { useState } from "react";
import type { Project } from "../../shared/api";
import { Alert, Button, Dialog, Field, FolderIcon, Input, PlusIcon, XIcon } from "./ui";

const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).at(-1) ?? p;

/** Creates a project, or edits one when `project` is given. */
export function ProjectDialog({ project, onClose }: { project?: Project; onClose: () => void }) {
  const [name, setName] = useState(project?.name ?? "");
  const [folders, setFolders] = useState<string[]>(project?.folders.map((f) => f.path) ?? []);
  const [error, setError] = useState<string | null>(null);
  const missing = new Set(project?.folders.filter((f) => f.missing).map((f) => f.path));

  const addFolders = async () => {
    const picked = await window.roku.pickFolders();
    setFolders((current) => [...current, ...picked.filter((p) => !current.includes(p))]);
  };

  const save = async () => {
    if (folders.length === 0) return setError("Add at least one folder.");
    try {
      const input = { name: name.trim(), folders };
      if (project) await window.roku.updateProject(project.id, input);
      else await window.roku.createProject(input);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const remove = async () => {
    if (!project || !confirm(`Delete "${project.name}" and all of its threads? Your folders are not touched.`)) return;
    await window.roku.deleteProject(project.id);
    onClose();
  };

  return (
    <Dialog onClose={onClose}>
      <form
        className="settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="dialog-header">
          <h2>{project ? "Edit project" : "New project"}</h2>
          <p className="muted">A project is a set of folders the agent can read and change together.</p>
        </div>

        <Field label="Name">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={folders[0] ? baseName(folders[0]) : "My project"}
            autoFocus
          />
        </Field>

        <div className="field">
          <span className="field-label">Folders</span>
          {folders.length > 0 && (
            <ul className="folder-list">
              {folders.map((path, i) => (
                <li key={path} className="folder-item">
                  <FolderIcon size={14} />
                  <span className="folder-text">
                    <span className="folder-name">
                      {baseName(path)}
                      {i === 0 && folders.length > 1 && <span className="folder-tag">default for commands</span>}
                      {missing.has(path) && <span className="folder-tag folder-tag-error">missing</span>}
                    </span>
                    <span className="folder-path">{path}</span>
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon
                    title="Remove folder"
                    onClick={() => setFolders((current) => current.filter((p) => p !== path))}
                  >
                    <XIcon size={13} />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div>
            <Button size="sm" onClick={() => void addFolders()}>
              <PlusIcon size={13} />
              Add folders…
            </Button>
          </div>
        </div>

        {error && <Alert tone="error">{error}</Alert>}

        <div className="dialog-actions">
          {project && (
            <Button variant="ghost" className="dialog-destructive" onClick={() => void remove()}>
              Delete project
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary">
            {project ? "Save" : "Create project"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
