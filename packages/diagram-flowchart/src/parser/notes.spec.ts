// Notes on nodes and subgraphs (D966): `note right of A … end note` and
// `note right of A: text`, as in state diagrams, with `top of` and `bottom of` too.
import { describe, expect, it } from 'vitest';
import { flowchartLanguage } from '../language.ts';
import { parseFlowchart } from '../testing.ts';

const parse = (...lines: string[]) => parseFlowchart(['flowchart TD', ...lines].join('\n'));
const codes = (r: ReturnType<typeof parse>) => r.diagnostics.map((d) => d.code);

describe('flowchart notes', () => {
  it.each(['left', 'right', 'top', 'bottom'] as const)('reads a note %s of a node', (side) => {
    const r = parse(
      'A --> B',
      `note ${side} of A: on one line`,
      `  note ${side} of B`,
      '    on',
      '    two lines',
      '  end note'
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.model.notes).toEqual([
      { ast: 'note:1', target: 'A', side, text: 'on one line', labelType: 'text' },
      { ast: 'note:2', target: 'B', side, text: 'on\n    two lines', labelType: 'text' },
    ]);
    expect(r.model.vertices.map((v) => v.id)).toEqual(['A', 'B']);
  });

  it('takes its text as written', () => {
    const r = parse(
      'A --> B',
      'note right of A: at 10:30; then B --> C',
      'note left of B',
      ': end',
      'subgraph x',
      'C{{"D"}} --> E; %% no comment',
      '%% a comment',
      'end notes are fine',
      'end note: also',
      'end note is no end',
      'end note  ',
      'note top of B',
      'end note ; B --> C'
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.model.notes?.map((n) => n.text)).toEqual([
      'at 10:30; then B --> C',
      ': end\nsubgraph x\nC{{"D"}} --> E; %% no comment\nend notes are fine\nend note: also\nend note is no end',
      '',
    ]);
    expect(r.model.vertices.map((v) => v.id)).toEqual(['A', 'B', 'C']);
  });

  it.each(['\r\n', '\r'])('ends its lines at %j', (br) => {
    const lines = ['flowchart TD', 'A --> B', 'note left of A: one', 'note right of A'];
    const r = parseFlowchart([...lines, 'two', 'end note', 'B --> C'].join(br));
    expect(r.diagnostics).toEqual([]);
    expect(r.model.notes?.map((n) => n.text)).toEqual(['one', 'two']);
    expect(r.model.edges).toHaveLength(2);
  });

  it('reads quoted text and markdown strings as other labels do', () => {
    const r = parse(
      'A',
      'note right of A: "quoted"',
      'note left of A: "`**bold**`"',
      'note top of A: `code`',
      'note bottom of A: "a" and "b"'
    );
    expect(r.model.notes?.map((n) => [n.text, n.labelType])).toEqual([
      ['quoted', 'text'],
      ['**bold**', 'markdown'],
      ['`code`', 'text'],
      ['"a" and "b"', 'text'],
    ]);
  });

  it('is found before its node, after `;`, in any case, and with an id of any characters', () => {
    const r = parse('Note Right Of a-1.b: early', 'a-1.b --> é; note left of é: late');
    expect(r.diagnostics).toEqual([]);
    expect(r.model.notes?.map((n) => [n.target, n.side])).toEqual([
      ['a-1.b', 'right'],
      ['é', 'left'],
    ]);
    expect(r.model.vertices.map((v) => v.id)).toEqual(['a-1.b', 'é']);
  });

  it('attaches to a subgraph, and is no member of the one it is written in', () => {
    const r = parse(
      'subgraph one',
      '  A --> B',
      '  note right of A: inside',
      'end',
      'note left of one: beside'
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.model.subgraphs[0]!.nodes).toEqual(['B', 'A']);
    expect(r.model.notes?.map((n) => n.target)).toEqual(['A', 'one']);
  });

  it('leaves nodes called `note` as they were', () => {
    const r = parse(
      'note["I am a note"]',
      'note --> right',
      'A --> note & left',
      'note:::warn --> of',
      'note@{ shape: circle }',
      'right --> note'
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.model.notes).toEqual([]);
    expect(r.model.vertices.map((v) => v.id)).toEqual(['note', 'right', 'A', 'left', 'of']);
    expect(flowchartLanguage.isValidId('note')).toBeUndefined();
  });

  it('warns of a note on an id that nothing defines, and adds no node for it', () => {
    const r = parse('A --> B', 'note right of C: lost');
    expect(codes(r)).toEqual(['NOTE_UNKNOWN_NODE']);
    expect(r.model.warnings).toEqual(r.diagnostics);
    expect(r.model.notes).toEqual([]);
    expect(r.model.vertices.map((v) => v.id)).toEqual(['A', 'B']);
  });

  it('allows as many notes as nodes', () => {
    const src = 'flowchart TD\nA --> B\nnote right of A: 1\nnote right of A: 2\n';
    const more = `${src}note right of A: 3\nnote right of A: 4\n`;
    expect(codes(parseFlowchart(src, { maxNodes: 2 }))).toEqual([]);
    expect(codes(parseFlowchart(more, { maxNodes: 2 }))).toEqual(['NODE_LIMIT']);
  });

  it('reports a note without its `end note` once, and keeps the statements after it', () => {
    const r = parse('A --> B', 'note right of A', 'B --> C');
    expect(r.diagnostics.map((d) => [d.code, d.message])).toEqual([
      [
        'UNCLOSED',
        'Unclosed note: the `note right of` has no closing `end note` before the end of the text. Add `end note` to close it.',
      ],
    ]);
    expect(r.model.vertices.map((v) => v.id)).toEqual(['A', 'B', 'C']);
  });

  it.each(['note right of', 'note right of : text', 'note right of A text'])(
    'rejects `%s`',
    (line) => {
      const r = parse('A --> B', line, 'B --> C');
      expect(r.diagnostics.map((d) => d.severity)).toEqual(['error']);
      expect(r.model.vertices.map((v) => v.id)).toEqual(['A', 'B', 'C']);
    }
  );

  it('names its node for rename, and its statement in the AST', () => {
    const src = 'flowchart TD\nA --> B\nnote right of A\n  text\nend note\n';
    const r = parseFlowchart(src);
    const at = src.indexOf('A\n  text');
    expect(r.symbols.filter((s) => s.name === 'A').map((s) => [s.role, s.range.start])).toEqual([
      ['def', src.indexOf('A')],
      ['ref', at],
    ]);
    expect(r.ast.children.at(-1)).toMatchObject({
      id: 'note:1',
      type: 'Note',
      target: 'A',
      targetRange: { start: at, end: at + 1 },
      range: { start: src.indexOf('note'), end: src.indexOf('end note') + 8 },
    });
  });
});
