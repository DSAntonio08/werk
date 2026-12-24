import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import test from 'node:test';

import {TableKit} from '@tiptap/extension-table';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import {getSchema, type JSONContent} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';

import {parseMarkdownToDoc} from '../src/renderer/src/features/artifacts/doc-editor/markdown-codec';
import {trackMarkdownSource} from '../src/renderer/src/features/artifacts/doc-editor/markdown-source';

const text = (value: string): JSONContent => ({
  type: 'paragraph',
  content: [{type: 'text', text: value}],
});

/** Loads `source`, changes the document's blocks with `change`, and returns the Markdown that would be saved. */
function edit(
  source: string,
  change: (blocks: JSONContent[]) => void = () => undefined,
): string {
  const doc = structuredClone(parseMarkdownToDoc(source));
  change(doc.content!);

  return trackMarkdownSource(source)(doc);
}

// Everything here is written in a way the serializer wouldn't write it.
const UNUSUAL = [
  '| Name | Count |',
  '|:-----|------:|',
  '| a    |     1 |',
  '',
  '* A list item with code:',
  '',
  '  ```js',
  '  const a = 1;',
  '  ```',
  '',
  '5. Five',
  '6. Six',
  '',
  'Literal asterisks: \\*args\\*',
  '',
  '[one]: https://one.example',
  '[two]: https://two.example',
  '',
].join('\n');

test('editing one block leaves the source of the others as it was', () => {
  const saved = edit(`Intro\n\n${UNUSUAL}\nOutro\n`, blocks => {
    blocks[0] = text('Intro x');
    blocks[blocks.length - 1] = text('Outro x');
  });

  assert.equal(saved, `Intro x\n\n${UNUSUAL}\nOutro x\n`);
});

test('a document that is not changed, or changed back, is its source exactly', () => {
  for (const source of [
    UNUSUAL,
    '\n\n# Title\nNo blank line above\n\n\n\nThree above, no newline at the end',
    '- one\n1. two\n- three\n',
    '---\nname: x\n---\n# Title\n',
    '',
  ])
    assert.equal(edit(source), source);
});

test('blocks added, removed and moved leave the source of the rest alone', () => {
  const source = `First\n\n${UNUSUAL}\nLast\n`;

  assert.equal(
    edit(source, blocks => blocks.splice(1, 0, text('New'))),
    `First\n\nNew\n\n${UNUSUAL}\nLast\n`,
  );

  assert.equal(
    edit(source, blocks => blocks.shift()),
    `${UNUSUAL}\nLast\n`,
  );

  assert.equal(
    edit(source, blocks => blocks.unshift(blocks.pop()!)),
    `Last\n\nFirst\n\n${UNUSUAL}`,
  );
});

test('an edited block keeps the spacing around it', () => {
  assert.equal(
    edit('# Title\nText\n\n\nMore', blocks => {
      blocks[1] = text('Text x');
    }),
    '# Title\nText x\n\n\nMore',
  );
});

test('a block that becomes another kind is set apart, so it does not run into the next one', () => {
  assert.equal(
    edit('# Title\nText\n', blocks => {
      blocks[0] = text('Title');
    }),
    'Title\n\nText\n',
  );
});

test('a paragraph with an escaped # that is made a heading is saved as one', () => {
  assert.equal(
    edit('\\# Title\n', blocks => {
      blocks[0] = {
        type: 'heading',
        attrs: {level: 1},
        content: [{type: 'text', text: 'Title'}],
      };
    }),
    '# Title\n',
  );
});

test('Windows line endings stay, in edited blocks too', () => {
  assert.equal(
    edit('One\r\n\r\n5. Five\r\n6. Six\r\n\r\nLast\r\n', blocks => {
      blocks[0] = {
        type: 'paragraph',
        content: [
          {type: 'text', text: 'One'},
          {type: 'hardBreak'},
          {type: 'text', text: 'x'},
        ],
      };
    }),
    'One  \r\nx\r\n\r\n5. Five\r\n6. Six\r\n\r\nLast\r\n',
  );
});

test("the editor's own defaults and mark order don't count as edits", () => {
  const schema = getSchema([
    StarterKit,
    TableKit,
    TaskList,
    TaskItem.configure({nested: true}),
  ]);

  const source = `Intro\n\n${UNUSUAL}\n* [**bold** link](https://n8n.io)\n* [x] done\n`;
  const normalize = (doc: JSONContent): JSONContent =>
    schema.nodeFromJSON(doc).toJSON() as JSONContent;

  const doc = normalize(parseMarkdownToDoc(source));
  doc.content![0] = normalize({
    type: 'doc',
    content: [text('Intro x')],
  }).content![0]!;

  // The editor keeps an empty paragraph at the end to type in.
  doc.content!.push({type: 'paragraph'});

  assert.equal(
    trackMarkdownSource(source, normalize)(doc),
    source.replace('Intro', 'Intro x'),
  );
});

test('editing one paragraph of the repository README changes only that line', () => {
  const source = readFileSync(
    resolve(import.meta.dirname, '../../../README.md'),
    'utf8',
  );

  const saved = edit(source, blocks => {
    const at = blocks.findIndex(
      b =>
        b.type === 'paragraph' &&
        b.content?.length === 1 &&
        b.content[0]!.type === 'text' &&
        !b.content[0]!.marks,
    );

    assert.notEqual(at, -1);
    blocks[at] = text('Changed.');
  });

  const before = source.split('\n');
  const after = saved.split('\n');
  assert.equal(after.length, before.length);
  assert.equal(after.filter((line, i) => line !== before[i]).length, 1);
});
