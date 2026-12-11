import { LineIndex } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { T, YamlKind } from './tokens.ts';
import { parseYamlDiagram } from './yaml.ts';

type RawGlob = (
  pattern: string,
  options: { query: '?raw'; import: 'default'; eager: true }
) => Readonly<Record<string, string>>;

const RAW = (import.meta as ImportMeta & { glob: RawGlob }).glob('./fixtures/**/*.mmd', {
  query: '?raw',
  import: 'default',
  eager: true,
});

function fixture(name: string): string {
  const text = RAW[`./fixtures/${name}.mmd`];
  if (text === undefined) throw new Error(`Missing YAML statement fixture: ${name}`);
  return text;
}

const codes = (r: ReturnType<typeof parseYamlDiagram>) =>
  r.diagnostics.map((d) => `${d.code}/${d.severity}`);

function problem(name: string) {
  const source = fixture(name);
  const r = parseYamlDiagram(source);
  const first = r.diagnostics.find((d) => d.severity === 'error');
  const at = new LineIndex(source).position(first?.range.start ?? 0);
  return {
    codes: codes(r),
    line: at.line + 1,
    column: at.column + 1,
    message: first?.message ?? '',
    root: r.model.root,
    astTypes: r.ast.children.map((n) => n.type),
  };
}

describe('YAML direction statements before the body (#1628)', () => {
  it('reads TB, TD (as TB, D846), and keeps the last of multiple direction statements', () => {
    const tb = parseYamlDiagram(fixture('direction/tb'));
    expect(tb.diagnostics).toEqual([]);
    expect(tb.model.direction).toBe('TB');
    expect(tb.ast.children.map((n) => [n.id, n.type])).toEqual([
      ['header', 'Header'],
      ['direction:1', 'Direction'],
      ['$', 'Object'],
    ]);

    const td = parseYamlDiagram(fixture('direction/td'));
    expect(td.diagnostics).toEqual([]);
    expect(td.model.direction).toBe('TB');
    expect(td.ast.children[1]).toMatchObject({ type: 'Direction', direction: 'TB' });

    const last = parseYamlDiagram(fixture('direction/last-wins'));
    expect(last.diagnostics).toEqual([]);
    expect(last.model.direction).toBe('RL');
    expect(last.ast.children.map((n) => [n.id, n.type])).toEqual([
      ['header', 'Header'],
      ['direction:1', 'Direction'],
      ['direction:2', 'Direction'],
      ['$', 'Object'],
    ]);
  });

  it.each([
    ['direction/error-unknown', 2, 11, 'expected `TB`, `TD`, `BT`, `LR` or `RL`'],
    ['direction/error-missing-value', 2, 10, 'got a line break'],
    ['direction/error-trailing', 2, 14, 'the end of the line'],
    ['direction/error-no-body', 3, 1, 'expected a YAML value, got the end of the text'],
  ])('reports JSON_PARSE for %s', (name, line, column, text) => {
    const p = problem(name);
    expect(p.codes).toEqual(['JSON_PARSE/error']);
    expect([p.line, p.column]).toEqual([line, column]);
    expect(p.message).toContain(text);
    expect(p.root).toBeUndefined();
  });

  it('treats `direction: RL` as a YAML mapping key, not a direction statement', () => {
    const r = parseYamlDiagram(fixture('direction/body-key'));
    expect(r.diagnostics).toEqual([]);
    expect(r.model.direction).toBe('LR');
    expect(r.model.root).toMatchObject({
      type: 'object',
      members: [
        { key: 'direction', value: { type: 'string', value: 'RL' } },
        { key: 'a', value: { type: 'number', text: '1' } },
      ],
    });
  });
});

describe('YAML classDef, class and style statements before the body (#1628)', () => {
  it('resolves every JSON path form against the YAML model', () => {
    const r = parseYamlDiagram(fixture('classes/paths'));
    expect(r.diagnostics).toEqual([]);
    expect(r.model.styled).toEqual([
      { ast: '$', classes: ['c0'], styles: [] },
      { ast: 'fruits', classes: ['c1', 'c1b'], styles: [] },
      { ast: 'fruits[1]', classes: ['c2'], styles: [] },
      { ast: 'fruits[1].tags[0]', classes: ['c3'], styles: [] },
      { ast: 'fruits[0].name', classes: ['c4'], styles: [] },
      { ast: '["first name"]', classes: ['c5', 'c6'], styles: [] },
      { ast: '["a\\"b"].c', classes: ['c7'], styles: [] },
      { ast: 'empty', classes: ['c8'], styles: [] },
    ]);
  });

  it('keeps a top-level key `$` as `["$"]`, separate from the document `$`', () => {
    const r = parseYamlDiagram(fixture('classes/root-dollar-key'));
    expect(r.diagnostics).toEqual([]);
    expect(r.model.styled).toEqual([
      { ast: '["$"]', classes: [], styles: ['fill:#f00'] },
      { ast: '$', classes: [], styles: ['stroke:#000'] },
    ]);
  });

  it('warns JSON_PATH_UNKNOWN at each unknown path and ignores only those paths', () => {
    const source = fixture('classes/unknown-paths');
    const r = parseYamlDiagram(source);
    const bad = ['nope', 'fruits[2]', 'fruits[0].name.x', '["nope"]', '$[0]'];
    expect(codes(r)).toEqual(bad.map(() => 'JSON_PATH_UNKNOWN/warning'));
    expect(r.diagnostics.map((d) => source.slice(d.range.start, d.range.end))).toEqual(bad);
    expect(r.model.styled).toEqual([{ ast: 'fruits', classes: ['hot'], styles: [] }]);
  });

  it('merges classDefs, class lists and style declarations before the body', () => {
    const r = parseYamlDiagram(fixture('classes/before-body'));
    expect(r.diagnostics).toEqual([]);
    expect(r.model.classDefs).toEqual([
      { name: 'hot', styles: ['fill:#fff5ad', 'stroke:#ca8a04'] },
      { name: 'a', styles: ['fill:#fff', 'stroke:#000'] },
      { name: 'b-2', styles: ['fill:#fff'] },
    ]);
    expect(r.model.styled).toEqual([
      { ast: 'fruits[0]', classes: ['hot', 'cold'], styles: [] },
      { ast: '["first name"]', classes: ['hot'], styles: [] },
      { ast: 'fruits[1]', classes: ['hot'], styles: ['stroke-width:3px'] },
    ]);
  });

  it('accepts %% comments after classDef, class, style and direction statements', () => {
    const r = parseYamlDiagram(fixture('classes/comments'));
    expect(r.diagnostics).toEqual([]);
    expect(r.model.direction).toBe('TB');
    expect(r.model.classDefs).toEqual([{ name: 'hot', styles: ['fill:#f00'] }]);
    expect(r.model.styled).toEqual([
      { ast: 'fruits', classes: ['hot'], styles: [] },
      { ast: 'empty', classes: [], styles: ['stroke:#000'] },
    ]);
  });

  it.each([
    ['classes/error-no-styles', 'expected the styles'],
    ['classes/error-no-class-name', 'expected a class name'],
    ['classes/error-style-two-paths', 'one path'],
    ['classes/error-broken-path', 'path'],
    ['classes/error-unclosed-quote', 'path'],
    ['classes/error-trailing-class', 'the end of the line'],
  ])('reports JSON_PARSE for %s', (name, message) => {
    const p = problem(name);
    expect(p.codes).toEqual(['JSON_PARSE/error']);
    expect(p.message).toContain(message);
    expect(p.root).toBeUndefined();
  });

  it('treats `class: x` and other statement-looking YAML keys as YAML keys, not statements', () => {
    const cls = parseYamlDiagram(fixture('classes/body-key-class'));
    expect(cls.diagnostics).toEqual([]);
    expect(cls.model.root).toMatchObject({
      type: 'object',
      members: [{ key: 'class', value: { type: 'string', value: 'x' } }],
    });

    const all = parseYamlDiagram(fixture('classes/body-keys-all'));
    expect(all.diagnostics).toEqual([]);
    expect(all.model.direction).toBe('LR');
    expect(all.model.root).toMatchObject({
      members: [
        { key: 'class', value: { value: 'x' } },
        { key: 'classDef', value: { value: 'hot' } },
        { key: 'style', value: { value: 'bold' } },
        { key: 'direction', value: { value: 'TB' } },
      ],
    });

    const afterStmt = parseYamlDiagram(fixture('classes/body-keys-after-stmt'));
    expect(afterStmt.diagnostics).toEqual([]);
    expect(afterStmt.model.direction).toBe('LR');
    expect(afterStmt.model.styled).toEqual([{ ast: 'title', classes: ['hot'], styles: [] }]);
    expect(afterStmt.model.root).toMatchObject({
      members: [
        { key: 'title', value: { value: 'Hello' } },
        { key: 'class', value: { value: 'x' } },
        { key: 'style', value: { value: 'y' } },
        { key: 'direction', value: { value: 'TB' } },
      ],
    });

    const afterSep = parseYamlDiagram(fixture('classes/body-keys-after-sep'));
    expect(afterSep.diagnostics).toEqual([]);
    expect(afterSep.model.accTitle).toBe('');
    expect(afterSep.model.accDescr).toBe('');
    expect(afterSep.model.styled).toEqual([{ ast: 'accTitle', classes: ['hot'], styles: [] }]);
    expect(afterSep.model.root).toMatchObject({
      members: [
        { key: 'accTitle', value: { value: 'Title' } },
        { key: 'accDescr', value: { value: 'Desc' } },
        { key: 'class', value: { value: 'x' } },
      ],
    });
  });
});

describe('YAML path@{ view: collapsed | expanded } fold statements (#1628)', () => {
  it('folds paths with AST nodes and spans, deduplicating repeated folds', () => {
    const r = parseYamlDiagram(fixture('fold/collapsed'));
    expect(r.diagnostics).toEqual([]);
    expect(r.model.folded).toEqual(['fruits[0].nutrients', 'fruits', 'fruits[0]']);
    const foldNode = r.ast.children.find((c) => c.type === 'Fold');
    expect(foldNode?.id).toBe('fold:1');
    expect(r.statements.map((s) => s.kind)).toContain('fold');

    const dup = parseYamlDiagram(fixture('fold/duplicate-fold'));
    expect(dup.diagnostics).toEqual([]);
    expect(dup.model.folded).toEqual(['fruits[0]']);
  });

  it('warns at empty objects, scalars, missing paths, and root collapse (JSON_FOLD_ROOT)', () => {
    const empty = parseYamlDiagram(fixture('fold/empty-warning'));
    expect(codes(empty)).toEqual(['JSON_PATH_UNKNOWN/warning']);
    expect(empty.diagnostics[0]?.message).toContain('is empty: it has nothing to fold');
    expect(empty.model.folded).toEqual([]);

    const src = fixture('fold/scalar-and-missing-warnings');
    const scalar = parseYamlDiagram(src);
    expect(codes(scalar)).toEqual([
      'JSON_PATH_UNKNOWN/warning',
      'JSON_PATH_UNKNOWN/warning',
      'JSON_PATH_UNKNOWN/warning',
    ]);
    expect(scalar.diagnostics.map((d) => src.slice(d.range.start, d.range.end))).toEqual([
      '["first name"]',
      'fruits[0].name',
      'missing',
    ]);
    expect(scalar.model.folded).toEqual([]);

    const rootSrc = fixture('fold/root-collapsed-warning');
    const root = parseYamlDiagram(rootSrc);
    expect(codes(root)).toEqual(['JSON_FOLD_ROOT/warning']);
    expect(rootSrc.slice(root.diagnostics[0]!.range.start, root.diagnostics[0]!.range.end)).toBe(
      '$'
    );
    expect(root.model.folded).toEqual([]);

    const missingExp = parseYamlDiagram(fixture('fold/missing-expanded-warning'));
    expect(codes(missingExp)).toEqual(['JSON_PATH_UNKNOWN/warning']);
    expect(missingExp.model.expanded).toEqual([]);
  });

  it('supports view: expanded and keeps the last statement per path', () => {
    const r = parseYamlDiagram(fixture('fold/expanded-and-precedence'));
    expect(r.diagnostics).toEqual([]);
    expect(r.model.expanded).toEqual(['fruits', '$']);
    expect(r.model.folded).toEqual(['fruits[0]']);

    const back = parseYamlDiagram(fixture('fold/expanded-then-collapsed'));
    expect(back.diagnostics).toEqual([]);
    expect(back.model.folded).toEqual(['fruits']);
    expect(back.model.expanded).toEqual([]);
  });

  it('treats `[1, 2]` after statements as a YAML array, not a fold path', () => {
    const r = parseYamlDiagram(fixture('fold/array-not-fold'));
    expect(r.diagnostics).toEqual([]);
    expect(r.model.direction).toBe('TB');
    expect(r.model.root?.type).toBe('array');
  });

  it.each([
    'fold/error-view-open',
    'fold/error-extra-key',
    'fold/error-unclosed',
    'fold/error-empty',
    'fold/error-trailing',
  ])('reports JSON_PARSE for invalid fold %s', (name) => {
    const p = problem(name);
    expect(p.codes).toEqual(['JSON_PARSE/error']);
    expect(p.root).toBeUndefined();
  });
});

describe('YAML accTitle, accDescr, comments, body boundary and indentation (#1628)', () => {
  it('reads accTitle and single/multiline accDescr statements, last winning', () => {
    const r = parseYamlDiagram(fixture('accessibility/statements'));
    expect(r.diagnostics).toEqual([]);
    expect([r.model.accTitle, r.model.accDescr]).toEqual(['B two', 'x\ny']);
    expect(r.ast.children.map((n) => [n.id, n.type])).toEqual([
      ['header', 'Header'],
      ['accTitle:1', 'AccTitle'],
      ['accTitle:2', 'AccTitle'],
      ['accDescr:1', 'AccDescr'],
      ['accDescr:2', 'AccDescr'],
      ['$', 'Object'],
    ]);
  });

  it('treats accTitle/accDescr after `---` as YAML keys, and rejects unclosed or bodyless statements', () => {
    const afterSep = parseYamlDiagram(fixture('accessibility/body-after-sep'));
    expect(afterSep.diagnostics).toEqual([]);
    expect([afterSep.model.accTitle, afterSep.model.accDescr]).toEqual(['', '']);
    expect(afterSep.model.root).toMatchObject({
      members: [
        { key: 'accTitle', value: { value: 'KeyTitle' } },
        { key: 'accDescr', value: { value: 'KeyDescr' } },
      ],
    });

    const unclosed = problem('accessibility/error-unclosed');
    expect(unclosed.codes).toEqual(['JSON_PARSE/error']);
    expect([unclosed.line, unclosed.column]).toEqual([2, 1]);
    expect(unclosed.message).toContain('no closing `}`');

    const trailing = problem('accessibility/error-trailing');
    expect(trailing.codes).toEqual(['JSON_PARSE/error']);
    expect(trailing.message).toContain('the end of the line');

    const noBody = problem('accessibility/error-no-body');
    expect(noBody.codes).toEqual(['JSON_PARSE/error']);
    expect(noBody.message).toContain('expected a YAML value');
  });

  it('handles %% comments before the body vs literal %% and # comments in the body', () => {
    const r = parseYamlDiagram(fixture('boundary/comments-and-directives'));
    expect(r.diagnostics).toEqual([]);
    expect(r.model.direction).toBe('TB');
    expect(r.model.root).toMatchObject({
      members: [
        { key: 'a', value: { value: '100%% sure' } },
        { key: 'b', value: { value: 'hello %% not a comment' } },
        { key: 'c', value: { value: '%% inside' } },
      ],
    });

    const afterSep = parseYamlDiagram(fixture('boundary/pct-in-body-after-sep'));
    expect(afterSep.diagnostics).toEqual([]);
    expect(afterSep.model.root).toMatchObject({
      members: [{ key: '100%%', value: { value: '%% literal' } }],
    });

    const pctLine = parseYamlDiagram(fixture('boundary/pct-line-in-body'));
    expect(codes(pctLine)).toEqual(['YAML_SYNTAX/error']);
    expect(pctLine.model.root).toBeUndefined();
  });

  it('treats statement-looking lines inside the body or after `---` as YAML', () => {
    const inside = parseYamlDiagram(fixture('boundary/statement-keys-inside-body'));
    expect(inside.diagnostics).toEqual([]);
    expect(inside.model.direction).toBe('LR');
    expect(inside.model.accTitle).toBe('');
    expect(inside.model.root).toMatchObject({
      members: [
        { key: 'a', value: { text: '1' } },
        { key: 'class', value: { value: 'x' } },
        { key: 'style', value: { value: 'bold' } },
        { key: 'direction', value: { value: 'TB' } },
        { key: 'accTitle', value: { value: 'T' } },
        { key: 'accDescr', value: { value: 'D' } },
      ],
    });

    const afterSep = parseYamlDiagram(fixture('boundary/statement-after-sep-is-scalar'));
    expect(afterSep.diagnostics).toEqual([]);
    expect(afterSep.model.styled).toEqual([]);
    expect(afterSep.model.root).toMatchObject({ type: 'string', value: 'class fruits hot' });
  });

  it('measures body indentation from the first body line (indented Markdown + statements)', () => {
    for (const name of [
      'boundary/indented-markdown',
      'boundary/indented-markdown-sep',
      'boundary/indented-statements-unindented-body',
      'boundary/indented-sep-unindented-body',
    ]) {
      const r = parseYamlDiagram(fixture(name));
      expect(r.diagnostics, name).toEqual([]);
      expect(r.model.direction, name).toBe('TB');
    }
  });

  it.each([
    ['boundary/error-under-indented-after-stmt', 'YAML_SYNTAX/error', 4, 1],
    ['boundary/error-under-indented-after-sep', 'YAML_SYNTAX/error', 5, 1],
    ['boundary/error-under-indented-after-leading-sep-scalar', 'YAML_SYNTAX/error', 4, 2],
    ['boundary/error-under-indented-after-leading-sep-flow', 'YAML_SYNTAX/error', 4, 2],
    ['boundary/error-tab-body-after-stmt', 'YAML_SYNTAX/error', 3, 1],
    ['boundary/error-body-failure-suppresses-path-warnings', 'YAML_SYNTAX/error', 3, 4],
    ['boundary/front-matter-line-numbers', 'JSON_PARSE/error', 6, 11],
  ])('reports one diagnostic for %s', (name, code, line, column) => {
    const p = problem(name);
    expect(p.codes).toEqual([code]);
    expect([p.line, p.column]).toEqual([line, column]);
    expect(p.root).toBeUndefined();
  });

  it.each(['boundary/error-brace-in-statement', 'boundary/error-bracket-in-statement'])(
    'does not enter JSON body mode on `{` or `[` in a malformed statement (%s)',
    (name) => {
      const source = fixture(name);
      const r = parseYamlDiagram(source, { keepTokens: true });
      expect(codes(r)).toEqual(['JSON_PARSE/error']);
      expect(r.model.root).toBeUndefined();
      const tokens = r.tokens!;
      const bodyKeyIdx = [...tokens.kind].findIndex(
        (k, i) => k === YamlKind.YamlKey && tokens.start[i] === source.indexOf('a: 1')
      );
      expect(bodyKeyIdx).toBeGreaterThan(-1);
      expect([...tokens.kind.subarray(0, bodyKeyIdx)]).not.toContain(T.LBrace);
      expect([...tokens.kind.subarray(0, bodyKeyIdx)]).not.toContain(T.LBracket);
    }
  );

  it('recognizes `---` and `...` at markerIndent when body after `---` is indented deeper', () => {
    for (const name of [
      'boundary/sep-deeper-body-doc-end',
      'boundary/indented-sep-deeper-body-doc-end',
    ]) {
      const r = parseYamlDiagram(fixture(name));
      expect(r.diagnostics, name).toEqual([]);
      expect(r.model.root, name).toMatchObject({
        type: 'object',
        members: [{ key: 'a', value: { type: 'number', text: '1' } }],
      });
    }

    const secondDoc = problem('boundary/error-sep-deeper-body-second-doc');
    expect(secondDoc.codes).toEqual(['YAML_SYNTAX/error']);
    expect([secondDoc.line, secondDoc.column]).toEqual([4, 1]);
    expect(secondDoc.message).toContain('holds a single document');
    expect(secondDoc.root).toBeUndefined();
  });
});
