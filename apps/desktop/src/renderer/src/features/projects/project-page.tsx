import type { ArtifactInput } from "@shared/inputs";
import type { Project } from "@shared/types";
import { CircleAlertIcon } from "lucide-react";
import { useState } from "react";
import { Field, FieldLabel } from "@/components/field";
import { ChevronDownIcon, FolderIcon, PlusIcon, XIcon } from "@/components/icons";
import { Page, PageActions, PageDescription, PageForm, PageHeader, PageTitle } from "@/components/page";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { McpPanel } from "@/features/mcp";
import { ipcErrorMessage } from "@/lib/ipc-error";
import { ADDABLE_KINDS, ArtifactIcon, artifactDetail, draftName } from "./artifacts";

interface Draft {
  input: ArtifactInput;
  name: string;
  problem: string | null;
}

const keyOf = (a: ArtifactInput) => `${a.kind}:${a.path}`;

/** Creates a project, or edits one when `project` is given. */
export function ProjectPage({ project, onClose }: { project?: Project; onClose: () => void }) {
  const [name, setName] = useState(project?.name ?? "");
  const [drafts, setDrafts] = useState<Draft[]>(
    project?.artifacts.map((a) => ({
      input: { id: a.id, kind: a.kind, path: a.path },
      name: a.name,
      problem: a.problem,
    })) ?? [],
  );
  const [error, setError] = useState<string | null>(null);
  const firstFolder = drafts.find((d) => d.input.kind === "folder");
  const folderCount = drafts.filter((d) => d.input.kind === "folder").length;

  const add = (inputs: ArtifactInput[]) =>
    setDrafts((current) => {
      const seen = new Set(current.map((d) => keyOf(d.input)));
      const fresh = inputs.filter((i) => !seen.has(keyOf(i)));
      return [...current, ...fresh.map((input) => ({ input, name: draftName(input), problem: null }))];
    });

  const save = async () => {
    if (!firstFolder) return setError("Add at least one folder.");
    try {
      const input = { name: name.trim(), artifacts: drafts.map((d) => d.input) };
      if (project) await window.rokura.updateProject(project.id, input);
      else await window.rokura.createProject(input);
      onClose();
    } catch (err) {
      setError(ipcErrorMessage(err));
    }
  };

  const remove = async () => {
    if (!project || !confirm(`Delete "${project.name}" and all of its threads? Nothing on disk is touched.`)) return;
    await window.rokura.deleteProject(project.id);
    onClose();
  };

  return (
    <Page>
      <PageForm
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <PageHeader>
          <PageTitle>{project ? project.name : "New project"}</PageTitle>
          <PageDescription>Rokura reads and changes files only inside the folders you add.</PageDescription>
        </PageHeader>

        <Field>
          <FieldLabel htmlFor="project-name">Name</FieldLabel>
          <Input
            id="project-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={drafts[0]?.name ?? "My project"}
            autoFocus
          />
        </Field>

        <Field>
          <FieldLabel>Folders</FieldLabel>
          {drafts.length === 0 ? (
            <button type="button" className="artifact-empty" onClick={async () => add(await ADDABLE_KINDS[0]!.pick())}>
              <span className="artifact-empty-icon">
                <FolderIcon size={16} />
              </span>
              <span className="artifact-empty-text">
                <span className="artifact-empty-title">Choose a folder</span>
                <span className="artifact-empty-detail">You can add more than one.</span>
              </span>
            </button>
          ) : (
            <ul className="artifact-list">
              {drafts.map((d) => (
                <li key={keyOf(d.input)} className="artifact-item">
                  <ArtifactIcon kind={d.input.kind} />
                  <span className="artifact-text">
                    <span className="artifact-name">
                      {d.name}
                      {d === firstFolder && folderCount > 1 && (
                        <span className="artifact-tag">default for commands</span>
                      )}
                      {d.problem && (
                        <span className="artifact-tag artifact-tag-error" title={d.problem}>
                          unavailable
                        </span>
                      )}
                    </span>
                    <span className="artifact-detail">{artifactDetail(d.input)}</span>
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    title="Remove"
                    onClick={() => setDrafts((current) => current.filter((x) => x !== d))}
                  >
                    <XIcon size={13} />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {drafts.length > 0 && <AddMenu onAdd={add} />}
        </Field>

        {project && <McpPanel projectId={project.id} />}

        {error && (
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <PageActions>
          {project && (
            <Button variant="destructive" className="mr-auto" onClick={() => void remove()}>
              Delete project
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">{project ? "Save" : "Create project"}</Button>
        </PageActions>
      </PageForm>
    </Page>
  );
}

function AddMenu({ onAdd }: { onAdd: (inputs: ArtifactInput[]) => void }) {
  if (ADDABLE_KINDS.length === 1) {
    const only = ADDABLE_KINDS[0]!;
    return (
      <Button variant="ghost" size="sm" className="add-menu" onClick={async () => onAdd(await only.pick())}>
        <PlusIcon size={13} />
        Add {only.label.replace("…", "").toLowerCase()}
      </Button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="add-menu" />}>
        <PlusIcon size={13} />
        Add
        <ChevronDownIcon size={12} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {ADDABLE_KINDS.map((k) => (
          <DropdownMenuItem key={k.kind} onClick={async () => onAdd(await k.pick())}>
            <ArtifactIcon kind={k.kind} size={13} />
            {k.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
