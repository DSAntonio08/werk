import type {JSONContent} from '@tiptap/react';

import {
  type BlockStart,
  parseMarkdownToDoc,
  serializeBlock,
  serializeDocToMarkdown,
} from './markdown-codec';

/** A piece of the source and the blocks it became. */
interface Chunk {
  /** Its blocks, as JSON, to find them again in the edited document. */
  keys: string[];
  text: string;
  /** The line breaks between it and the next chunk, or the end of the file. */
  gap: string;
}

/** A piece of the Markdown to save, and the chunks it starts and ends in place of, if any. */
interface Piece {
  text: string;
  first?: number;
  last?: number;
}

const blockCount = (markdown: string) =>
  parseMarkdownToDoc(markdown).content?.length ?? 0;

/** Whether two pieces of Markdown stay separate blocks with `gap` between them. */
const staysApart = (a: string, gap: string, b: string) =>
  blockCount(a + gap + b) === blockCount(a) + blockCount(b);

/**
 * Turns edits of a document parsed from `source` back into Markdown. The document holds less than the source does (how a
 * table is aligned, which characters were escaped, where lines wrap), so blocks that weren't edited are written as they
 * were in the source, with the same space around them, and only the others are serialized. `normalize` gives a parsed
 * document the form the editor returns it in, defaults filled in, so that alone doesn't count as an edit.
 */
export function trackMarkdownSource(
  source: string,
  normalize: (doc: JSONContent) => JSONContent = doc => doc,
): (edited: JSONContent) => string {
  const {lead, chunks} = splitSource(source, normalize);
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const byKey = new Map<string, number[]>();

  chunks.forEach(({keys}, index) => {
    const same = byKey.get(keys[0]!);
    if (same) same.push(index);
    else byKey.set(keys[0]!, [index]);
  });

  const last = chunks.length - 1;

  // A code fence or HTML block that is never closed runs to the end of the file, and would take in what comes after it.
  const lastIsClosed = last >= 0 && staysApart(chunks[last]!.text, '\n\n', 'x');

  const write = (node: JSONContent) =>
    serializeBlock(node).replaceAll('\n', eol);

  return edited => {
    const blocks = [...(edited.content ?? [])];

    // The editor keeps an empty paragraph at the end to type in.
    while (blocks.length && serializeBlock(blocks[blocks.length - 1]!) === '')
      blocks.pop();

    if (!chunks.length)
      return blocks.length
        ? serializeDocToMarkdown({type: 'doc', content: blocks})
        : source;

    if (!blocks.length) return '';

    const keys = blocks.map(block => JSON.stringify(block));

    /** The chunk whose blocks are the ones at `at`: the one after `previous` if it can be, or else the next like it. */
    const chunkAt = (at: number, previous: number): number | undefined => {
      const found = (byKey.get(keys[at]!) ?? []).filter(index => {
        const chunk = chunks[index]!.keys;
        const end = at + chunk.length;

        return (
          chunk.every((key, i) => key === keys[at + i]) &&
          (index !== last || lastIsClosed || end === blocks.length)
        );
      });

      return found.find(index => index > previous) ?? found[0];
    };

    const pieces: Piece[] = [];
    let changed: JSONContent[] = [];
    let previous = -1;

    /** Writes the changed blocks before chunk `next`, in place of the chunks left out there if they are as many. */
    const flush = (next: number) => {
      const places: Omit<Piece, 'text'>[] = [];

      for (let index = previous + 1; index < next; index++) {
        const count = chunks[index]!.keys.length;

        for (let i = 0; i < count; i++)
          places.push({
            ...(i === 0 && {first: index}),
            ...(i === count - 1 && {last: index}),
          });
      }

      const inPlace = places.length === changed.length;

      changed.forEach((block, i) =>
        pieces.push({text: write(block), ...(inPlace && places[i])}),
      );

      changed = [];
    };

    for (let at = 0; at < blocks.length;) {
      const index = chunkAt(at, previous);

      if (index === undefined) {
        changed.push(blocks[at]!);
        at++;
        continue;
      }

      flush(index);
      pieces.push({text: chunks[index]!.text, first: index, last: index});
      previous = index;
      at += chunks[index]!.keys.length;
    }

    flush(chunks.length);

    let saved = pieces[0]!.first === 0 ? lead : '';

    pieces.forEach((piece, i) => {
      saved += piece.text;
      const next = pieces[i + 1];
      if (next) saved += gapBetween(piece, next);
    });

    return saved + chunks[last]!.gap;
  };

  function gapBetween(a: Piece, b: Piece): string {
    if (a.last === undefined || b.first !== a.last + 1) return eol + eol;
    const {gap, text} = chunks[a.last]!;

    const untouched = a.text === text && b.text === chunks[b.first]!.text;

    return untouched || staysApart(a.text, gap, b.text) ? gap : eol + eol;
  }
}

function splitSource(
  source: string,
  normalize: (doc: JSONContent) => JSONContent,
): {lead: string; chunks: Chunk[]} {
  const starts: BlockStart[] = [];
  const blocks = normalize(parseMarkdownToDoc(source, starts)).content ?? [];
  const lines = source.split('\n');

  const chunks = starts.map(({line, block}, i): Chunk => {
    const next = starts[i + 1];
    const raw = lines.slice(line, next?.line).join('\n') + (next ? '\n' : '');

    let end = raw.length;
    // Blank lines at the end, with the line break before them, are the gap; spaces ending the last line are its own.
    for (
      let at = raw.lastIndexOf('\n');
      at >= 0 && !raw.slice(at, end).trim();
      at = at > 0 ? raw.lastIndexOf('\n', at - 1) : -1
    )
      end = raw[at - 1] === '\r' ? at - 1 : at;

    return {
      keys: blocks.slice(block, next?.block).map(b => JSON.stringify(b)),
      text: raw.slice(0, end),
      gap: raw.slice(end),
    };
  });

  const first = starts[0]?.line ?? 0;

  return {
    lead: first ? lines.slice(0, first).join('\n') + '\n' : '',
    chunks,
  };
}
