import { type ToolSet, tool } from "ai";
import { z } from "zod";
import { editFile } from "./edit-file.ts";
import { listFiles } from "./list-files.ts";
import { readFile } from "./read-file.ts";
import { runCommand } from "./run-command.ts";
import { search } from "./search.ts";
import { writeFile } from "./write-file.ts";

/** Every tool the agent can call, by the name the model sees. */
export const tools = {
  read_file: readFile,
  list_files: listFiles,
  search,
  edit_file: editFile,
  write_file: writeFile,
  run_command: runCommand,
};

export type ToolName = keyof typeof tools;

let definitionChars: number | undefined;

/** Size of the tool definitions as serialized for the model: name, description and JSON schema. */
export function toolDefinitionChars(): number {
  definitionChars ??= Object.entries(tools).reduce(
    (sum, [name, def]) =>
      sum + JSON.stringify({ name, description: def.description, input_schema: z.toJSONSchema(def.schema) }).length,
    0,
  );
  return definitionChars;
}

/** Tool schemas for the model. There's no `execute`: the session runs tools itself so it can gate them on approval. */
export function modelToolSet(): ToolSet {
  return Object.fromEntries(
    Object.entries(tools).map(([name, def]) => [
      name,
      tool({ description: def.description, inputSchema: def.schema as z.ZodType<unknown> }),
    ]),
  );
}
