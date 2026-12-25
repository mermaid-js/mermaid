import { describe, expect, it } from 'vitest';
import { assertInert } from '@mermaid-js/core/svg';
import { json } from '@mermaid-js/diagram-json';
import { createMermaid, MermaidError } from './index.ts';
import { createMermaid as createSlim } from './slim.ts';
import { DETECTORS } from '@mermaid-js/mermaid-base/internal';

// The JSON diagram is a first-party type (spec #1519, #1521, D793): `json` and `json-beta` go
// to `@mermaid-js/diagram-json` through the generated registry. v12 has no such type, so its
// row is the last of the detector table.
const TEXT = [
  '---',
  'title: Apple',
  '---',
  'json',
  '{',
  '  "name": "Apple",',
  '  "calories": 52,',
  '  "ripe": true,',
  '  "origin": null',
  '}',
  '',
].join('\n');

const rejection = (p: Promise<unknown>): Promise<unknown> =>
  p.then(
    () => undefined,
    (x: unknown) => x
  );

/** The text of every `<text>` drawn, in order. */
const texts = (svg: string): string[] =>
  [...svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]!);

describe('JSON diagrams through the public API (#1521)', () => {
  it('renders a flat object as one box, headed by the front-matter title', async () => {
    const result = await createMermaid().render('j1', TEXT);
    expect(result.diagramType).toBe('json');
    expect(result.svg).toContain('aria-roledescription="json"');
    expect(result.svg).toContain('class="mermaid mermaid-json"');
    expect(result.svg.match(/<g class="json-box"/g)).toHaveLength(1);
    expect(result.svg.match(/<g class="json-row"/g)).toHaveLength(4);
    expect(texts(result.svg)).toEqual([
      'Apple',
      'name',
      'Apple',
      'calories',
      '52',
      'ripe',
      'true',
      'origin',
      'null',
    ]);
    expect(result.warnings).toEqual([]);
    assertInert(result.svg);
  });

  it('colours the values by type under redux-color (D795)', async () => {
    // Pinned: the default theme (D909) has type colours of its own, pinned in the package.
    const m = createMermaid();
    m.initialize({ theme: 'redux-color' });
    const { svg } = await m.render('j2', TEXT, { config: { output: { cssVariables: false } } });
    expect(svg).toMatch(/<text class="json-key" fill="#4b48c9"/);
    expect(svg).toMatch(/<text class="json-value json-string" fill="#28253d"/);
    expect(svg).toMatch(/<text class="json-value json-number" fill="#b4530a"/);
    expect(svg).toMatch(/<text class="json-value json-boolean" fill="#0b7a5c"/);
    expect(svg).toMatch(/<text class="json-value json-null" fill="#6b6880"/);
  });

  it('renders through mermaid/slim with the plugin passed in, byte for byte as mermaid does', async () => {
    const slim = createSlim();
    await slim.registerPlugins([json]);
    expect((await slim.render('j3', TEXT)).svg).toBe(
      (await createMermaid().render('j3', TEXT)).svg
    );
  });

  it('renders synchronously once prepared', async () => {
    const m = createMermaid();
    await m.prepare(TEXT);
    const result = m.renderSync(TEXT);
    expect(result.diagramType).toBe('json');
    expect(result.svg.match(/<g class="json-row"/g)).toHaveLength(4);
  });

  it('detects `json` and `json-beta` after front matter, directives and comments', () => {
    const m = createMermaid();
    for (const text of [
      'json\n{}',
      'json-beta\n{}',
      '  json  \n{}',
      'json',
      '---\ntitle: T\n---\njson\n{}',
      '%%{init: {"theme": "classic-dark"}}%%\njson\n{}',
      '%% a comment\njson-beta\n{}',
      'json %% a comment\n{}',
      '---\ntitle: T\n---\n%%{init: {}}%%\n\n  json-beta\n[1]',
    ]) {
      expect(m.detectType(text), text).toBe('json');
    }
    const types = DETECTORS.map((d) => d.type);
    expect(types.slice(types.indexOf('json'), types.indexOf('json') + 3)).toEqual([
      'json',
      'yaml',
      'zenuml',
    ]);
    expect(DETECTORS.find((d) => d.type === 'json')?.pattern.source).toBe(
      '^\\s*json(?:-beta)?(?![\\w-])'
    );
  });

  it('does not detect a JSON document with no header (D793)', () => {
    const m = createMermaid();
    for (const text of [
      '{ "a": 1 }',
      '[1, 2]',
      '"json"',
      '---\ntitle: T\n---\n{ "a": 1 }',
      'jsonx\n{}',
      'json-betas\n{}',
      'JSON\n{}',
      'json5\n{}',
      'json_x\n{}',
    ]) {
      expect(() => m.detectType(text), text).toThrow();
    }
  });

  it('reports invalid JSON as one JSON_PARSE error at its line and column', async () => {
    const text = 'json\n{\n  "name": "Apple",\n  "calories": 52,\n}\n';
    const e = await rejection(createMermaid().render('j4', text));
    expect(e).toBeInstanceOf(MermaidError);
    const { diagnostics, message, line, column, code } = e as MermaidError;
    expect(code).toBe('SYNTAX');
    expect(diagnostics.map((d) => [d.code, d.severity])).toEqual([['JSON_PARSE', 'error']]);
    expect([line, column]).toEqual([5, 1]);
    // The range is the `}` after the trailing comma.
    expect(text.slice(diagnostics[0]!.range.start, diagnostics[0]!.range.end)).toBe('}');
    expect(message).toContain('Error at line 5, column 1: Invalid JSON: ');
    expect(message).toContain('no comma after the last entry');
    // `prepare` rejects the same way, so nothing invalid reaches `renderSync`.
    const prepared = await rejection(createMermaid().prepare(text));
    expect((prepared as MermaidError).diagnostics[0]?.code).toBe('JSON_PARSE');
  });

  it('warns that text output drops classDef, class and style (D842)', async () => {
    const src =
      'json\nclassDef hot fill:#fff5ad\nclass fruits hot\nstyle fruits stroke:#f00\n{ "fruits": { "a": 1 } }';
    const out = await createMermaid().render('j7', src, { format: 'ascii' });
    expect(out.warnings.map((w) => w.code)).toEqual(['ASCII_DROPPED']);
    expect(out.warnings[0]!.message).toContain('style, classDef, class');
    expect(out.text).toContain('fruits');
  });

  it('honours json.useMaxWidth', async () => {
    const m = createMermaid();
    expect((await m.render('j5', TEXT)).svg).toMatch(/<svg[^>]* width="100%"/);
    const fixed = await m.render('j5', TEXT, { config: { json: { useMaxWidth: false } } });
    expect(fixed.svg).toMatch(/<svg[^>]* width="\d+" height="\d+"/);
  });

  it('renders as text: a frame headed by the title, with aligned rows (#1532)', async () => {
    const out = await createMermaid().render('j6', TEXT, { format: 'ascii' });
    expect(out.diagramType).toBe('json');
    expect(out.text).toBe(
      [
        '┌─────────────────┐',
        '│ Apple           │',
        '├─────────────────┤',
        '│ name      Apple │',
        '│ calories  52    │',
        '│ ripe      true  │',
        '│ origin    null  │',
        '└─────────────────┘',
      ].join('\n')
    );
    expect(out.warnings).toEqual([]);
  });

  it('draws a nested object as a box joined to its row, and warns when the engine has no ports (#1522)', async () => {
    const nested = 'json\n{ "name": "Apple", "details": { "type": "Pome" } }\n';
    const m = createMermaid();
    const drawn = await m.render('j3', nested);
    expect(drawn.svg.match(/<g class="json-box"/g)).toHaveLength(2);
    expect(drawn.svg.match(/<path class="json-edge"/g)).toHaveLength(1);
    expect(drawn.svg.match(/<circle class="json-port"/g)).toHaveLength(1);
    expect(drawn.warnings).toEqual([]);
    assertInert(drawn.svg);
    // `compass` ignores edge ports (D794): the diagram still draws, with one warning.
    const other = await m.render('j4', `---\nconfig:\n  layout: compass\n---\n${nested}`);
    expect(other.svg.match(/<path class="json-edge"/g)).toHaveLength(1);
    expect(other.warnings.map((w) => w.code)).toEqual(['LAYOUT_PORT_IGNORED']);
  });

  it('warns JSON_DUPLICATE_KEY at a repeated key and draws every row (#1526)', async () => {
    const text = 'json\n{ "a": 1, "b": 2, "a": 3 }';
    const result = await createMermaid().render('j-dup', text);
    expect(result.warnings.map((w) => w.code)).toContain('JSON_DUPLICATE_KEY');
    expect(result.svg.match(/<g class="json-row"/g)).toHaveLength(3);
  });

  it('folds a subtree by path and by json.collapseDepth, and warns at a scalar path (#1527)', async () => {
    const body = '{ "a": { "b": { "c": 1 } }, "d": { "e": 2 }, "f": 3 }';
    const m = createMermaid();
    const boxes = (svg: string) => svg.match(/<g class="json-box"/g)?.length ?? 0;
    const markers = (svg: string) => svg.match(/<g class="json-collapsed"/g)?.length ?? 0;
    const open = await m.render(
      'jf1',
      `json
${body}`
    );
    expect([boxes(open.svg), markers(open.svg)]).toEqual([4, 0]);
    const folded = await m.render(
      'jf2',
      `json
a@{ view: collapsed }
${body}`
    );
    expect([boxes(folded.svg), markers(folded.svg)]).toEqual([2, 1]);
    expect(folded.warnings).toEqual([]);
    assertInert(folded.svg);
    const depth = await m.render(
      'jf3',
      `json
${body}`,
      { config: { json: { collapseDepth: 1 } } }
    );
    expect([boxes(depth.svg), markers(depth.svg)]).toEqual([3, 1]);
    const scalar = await m.render(
      'jf4',
      `json
f@{ view: collapsed }
${body}`
    );
    expect(scalar.warnings.map((w) => w.code)).toEqual(['JSON_PATH_UNKNOWN']);
    expect(boxes(scalar.svg)).toBe(4);
  });

  it('folding an empty object or array warns that it has nothing to fold (D838)', async () => {
    const result = await createMermaid().render(
      'jf5',
      'json\na@{ view: collapsed }\nb@{ view: collapsed }\n{ "a": {}, "b": [], "c": 1 }'
    );
    expect(result.warnings.map((w) => [w.code, w.message])).toEqual([
      ['JSON_PATH_UNKNOWN', expect.stringContaining('`a` is empty: it has nothing to fold')],
      ['JSON_PATH_UNKNOWN', expect.stringContaining('`b` is empty: it has nothing to fold')],
    ]);
    expect(result.svg).not.toContain('json-collapsed');
  });

  it('names the diagram by accTitle and accDescr, in any order around the value (#1519)', async () => {
    const text = [
      '---',
      'title: Order',
      '---',
      'json',
      'accTitle: Order 1234',
      '{ "id": 1234 }',
      'accDescr {',
      '  One order,',
      '  as the shop sent it',
      '}',
    ].join('\n');
    const result = await createMermaid().render('ja1', text);
    expect(result.svg).toMatch(
      /<svg[^>]* aria-labelledby="ja1-title" aria-describedby="ja1-desc"[^>]*><title id="ja1-title">Order 1234<\/title><desc id="ja1-desc">One order,\nas the shop sent it<\/desc>/
    );
    // The front-matter title still heads the root box.
    expect(texts(result.svg)[0]).toBe('Order');
    expect(result.warnings).toEqual([]);
    const oneLine = await createMermaid().render(
      'ja2',
      'json\n{ "id": 1 }\naccTitle: First\naccTitle: Last %% the last one wins\naccDescr: Short'
    );
    expect(oneLine.svg).toContain('<title id="ja2-title">Last</title>');
    expect(oneLine.svg).toContain('<desc id="ja2-desc">Short</desc>');
  });

  it('warns that text output drops accTitle and accDescr (D82)', async () => {
    const out = await createMermaid().render(
      'ja3',
      'json\naccTitle: Order\naccDescr: One order\n{ "id": 1 }',
      { format: 'ascii' }
    );
    expect(out.warnings.map((w) => [w.code, w.message])).toEqual([
      ['ASCII_DROPPED', expect.stringContaining('accTitle and accDescr')],
    ]);
    expect(out.warnings[0]).toMatchObject({ feature: 'accessibility' });
    expect(out.text).toContain('id');
  });

  it('rejects an unclosed accDescr { as JSON_PARSE at the keyword', async () => {
    const text = 'json\n{ "id": 1 }\naccDescr {\n  never closed\n';
    const e = (await rejection(createMermaid().render('ja4', text))) as MermaidError;
    expect(e.diagnostics.map((d) => d.code)).toEqual(['JSON_PARSE']);
    expect(e.diagnostics[0]!.message).toContain('`accDescr {` has no closing `}`');
    expect([e.line, e.column]).toEqual([3, 1]);
  });

  it('rejects a header with no JSON value after it (D838)', async () => {
    for (const text of ['json', 'json\n\n', 'json\ndirection TB\n']) {
      const e = (await rejection(createMermaid().render('je1', text))) as MermaidError;
      expect(e).toBeInstanceOf(MermaidError);
      expect(e.diagnostics.map((d) => d.code)).toEqual(['JSON_PARSE']);
      expect(e.diagnostics[0]!.message).toContain('expected a JSON value');
    }
  });

  it('rejects a value nested deeper than 256 levels, naming the limit (D836)', async () => {
    const deep = (n: number): string => `json\n${'['.repeat(n)}${']'.repeat(n)}`;
    await expect(createMermaid().render('jd1', deep(256))).resolves.toMatchObject({
      diagramType: 'json',
    });
    const e = (await rejection(createMermaid().render('jd2', deep(257)))) as MermaidError;
    expect(e.diagnostics.map((d) => d.code)).toEqual(['JSON_PARSE']);
    expect(e.diagnostics[0]!.message).toContain('nested deeper than 256 levels');
  });
});
