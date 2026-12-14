import { describe, expect, it } from 'vitest';
import { assertInert } from '@mermaid-js/core/svg';
import { json } from '@mermaid-js/diagram-json';
import { createMermaid, MermaidError } from './index.ts';
import { createMermaid as createSlim } from './slim.ts';
import { DETECTORS } from '@mermaid-js/mermaid-base/internal';

const rejection = (p: Promise<unknown>): Promise<unknown> =>
  p.then(
    () => undefined,
    (x: unknown) => x
  );

const YAML_TEXT = [
  '---',
  'title: Apple',
  '---',
  'yaml',
  'name: Apple',
  'calories: 52',
  'ripe: true',
  'origin: null',
  '',
].join('\n');

const JSON_TEXT = [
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

describe('YAML diagrams through the public API (#1627)', () => {
  it('renders identical SVG to JSON for the same data, headed by the front-matter title', async () => {
    const m = createMermaid();
    const y = await m.render('y1', YAML_TEXT);
    const j = await m.render('y1', JSON_TEXT);
    expect(y.diagramType).toBe('yaml');
    expect(y.svg).toBe(j.svg);
    expect(y.warnings).toEqual([]);
    assertInert(y.svg);
  });

  it('renders through mermaid/slim with the json plugin, byte for byte as mermaid does', async () => {
    const slim = createSlim();
    await slim.registerPlugins([json]);
    expect((await slim.render('y2', YAML_TEXT)).svg).toBe(
      (await createMermaid().render('y2', YAML_TEXT)).svg
    );
  });

  it('renders synchronously once prepared', async () => {
    const m = createMermaid();
    await m.prepare(YAML_TEXT);
    const result = m.renderSync(YAML_TEXT, { id: 'sync' });
    expect(result.diagramType).toBe('yaml');
    expect(result.svg).toBe((await m.render('sync', JSON_TEXT)).svg);
  });

  it('detects `yaml` and `yaml-beta` after front matter, directives and comments', () => {
    const m = createMermaid();
    for (const text of [
      'yaml\na: 1',
      'yaml-beta\na: 1',
      '  yaml  \na: 1',
      'yaml',
      '---\ntitle: T\n---\nyaml\na: 1',
      '%%{init: {"theme": "classic-dark"}}%%\nyaml\na: 1',
      '%% a comment\nyaml-beta\na: 1',
      'yaml %% a comment\na: 1',
      '---\ntitle: T\n---\n%%{init: {}}%%\n\n  yaml-beta\n[1]',
    ]) {
      expect(m.detectType(text), text).toBe('yaml');
    }
    const row = DETECTORS.find((d) => d.type === 'yaml');
    expect(row?.id).toBe('json');
    expect(row?.formats).toEqual(['svg', 'ascii']);
    expect(row?.pattern.source).toBe('^\\s*yaml(?:-beta)?(?![\\w-])');
  });

  it('does not detect YAML without a header (D868)', () => {
    const m = createMermaid();
    for (const text of [
      'a: 1',
      '- 1\n- 2',
      '"yaml"',
      '---\ntitle: T\n---\na: 1',
      'yamlx\na: 1',
      'yaml-betas\na: 1',
      'YAML\na: 1',
      'yaml5\na: 1',
      'yaml_x\na: 1',
    ]) {
      expect(() => m.detectType(text), text).toThrow();
    }
  });

  it('honours the json config section and json* theme variables (D868)', async () => {
    const m = createMermaid();
    const fixedYaml = await m.render('yc1', YAML_TEXT, {
      config: { json: { useMaxWidth: false } },
    });
    const fixedJson = await m.render('yc1', JSON_TEXT, {
      config: { json: { useMaxWidth: false } },
    });
    expect(fixedYaml.svg).toBe(fixedJson.svg);
    expect(fixedYaml.svg).toMatch(/<svg[^>]* width="\d+" height="\d+"/);

    const themedYaml = await m.render('yc2', YAML_TEXT, {
      config: { output: { cssVariables: false }, themeVariables: { jsonKeyColor: '#123456' } },
    });
    const themedJson = await m.render('yc2', JSON_TEXT, {
      config: { output: { cssVariables: false }, themeVariables: { jsonKeyColor: '#123456' } },
    });
    expect(themedYaml.svg).toBe(themedJson.svg);
    expect(themedYaml.svg).toContain('#123456');
  });

  it('renders as text (ascii) for yaml and yaml-beta identically to json', async () => {
    const m = createMermaid();
    expect(m.supportsFormat('yaml', 'svg')).toBe(true);
    expect(m.supportsFormat('yaml', 'ascii')).toBe(true);
    const outY = await m.render('ya1', YAML_TEXT, { format: 'ascii' });
    const outJ = await m.render('ya1', JSON_TEXT, { format: 'ascii' });
    expect(outY.diagramType).toBe('yaml');
    expect(outY.text).toBe(outJ.text);
    expect(outY.warnings).toEqual([]);
    const beta = await m.render('ya2', YAML_TEXT.replace('yaml\n', 'yaml-beta\n'), {
      format: 'ascii',
    });
    expect(beta.diagramType).toBe('yaml');
    expect(beta.text).toBe(outJ.text);
  });

  it('rejects empty bodies with JSON_PARSE and YAML errors with one diagnostic at line/column', async () => {
    const m = createMermaid();
    const empty = (await rejection(m.render('ye', 'yaml\n\n'))) as MermaidError;
    expect(empty).toBeInstanceOf(MermaidError);
    expect(empty.code).toBe('SYNTAX');
    expect(empty.diagnostics.map((d) => d.code)).toEqual(['JSON_PARSE']);

    for (const [text, line, column] of [
      ['yaml\na: [1', 2, 4],
      ['yaml\na: !tag 1', 2, 4],
      ['yaml\na: *anc', 2, 4],
      ['yaml\na: 1\n---\nb: 2', 3, 1],
      ['yaml\n{ ? a: 1 }', 2, 3],
    ] as const) {
      const e = (await rejection(m.render('yerr', text))) as MermaidError;
      expect(e, text).toBeInstanceOf(MermaidError);
      expect(e.code, text).toBe('SYNTAX');
      expect(e.diagnostics, text).toHaveLength(1);
      expect(e.diagnostics[0]!.code, text).toBe('YAML_SYNTAX');
      expect([e.line, e.column], text).toEqual([line, column]);
    }
  });

  it('renders literal blocks as multi-line rows, folded blocks as folded strings, numbers as written, and swatches (#1629)', async () => {
    const m = createMermaid();
    const src = [
      'yaml',
      'literal: |',
      '  first',
      '  second',
      'folded: >-',
      '  joined',
      '  line',
      'float: 1.0',
      'hex: 0x1F',
      'inf: .inf',
      'swatch: "#3b82f6"',
      '',
    ].join('\n');
    const out = await m.render('y-scalars', src);
    expect(out.diagramType).toBe('yaml');
    expect(out.warnings).toEqual([]);
    expect(out.svg).toMatch(/<tspan[^>]*>first<\/tspan><tspan[^>]*>second<\/tspan>/);
    expect(out.svg).toContain('>joined line</text>');
    expect(out.svg).toContain('>1.0</text>');
    expect(out.svg).toContain('>0x1F</text>');
    expect(out.svg).toContain('>.inf</text>');
    expect(out.svg).toMatch(/<rect class="json-swatch"[^>]*fill="#3b82f6"/);
    assertInert(out.svg);

    const ascii = await m.render('y-scalars-ascii', src, { format: 'ascii' });
    expect(ascii.text).toContain('first');
    expect(ascii.text).toContain('second');
    expect(ascii.text).toContain('joined line');
    expect(ascii.text).toContain('0x1F');
  });

  it('renders YAML anchors and aliases with dashed edges, scalar markers, and ASCII_DROPPED in text mode (#1632, D870)', async () => {
    const m = createMermaid();
    const src = [
      'yaml',
      'port: &p 5432',
      'services:',
      '  db: &db',
      '    port: *p',
      '  replica: *db',
      '',
    ].join('\n');
    const out = await m.render('y-aliases', src);
    expect(out.diagramType).toBe('yaml');
    expect(out.warnings).toEqual([]);
    expect(out.svg).toContain('>5432 (*p)</text>');
    expect(out.svg).toContain('>*db</text>');
    expect(
      out.svg.match(/<path class="json-edge json-alias"[^>]*stroke-dasharray="/g)
    ).toHaveLength(1);
    expect(out.svg.match(/<g class="json-box" data-id="services\.db"/g)).toHaveLength(1);
    assertInert(out.svg);

    await m.prepare(src);
    expect(m.renderSync(src, { id: 'y-aliases' }).svg).toBe(out.svg);

    const ascii = await m.render('y-aliases-ascii', src, { format: 'ascii' });
    expect(ascii.text).toContain('5432 (*p)');
    expect(ascii.text).toContain('replica  *db');
    expect(ascii.warnings.map((w) => [w.code, (w as { feature?: string }).feature])).toEqual([
      ['ASCII_DROPPED', 'aliases'],
    ]);
  });
});

describe('YAML pre-body statements through the public API (#1628, D869)', () => {
  it('renders direction (incl. TD), classDef/class/style, fold and accTitle/accDescr identically to JSON', async () => {
    const bodyYaml = [
      'services:',
      '  web:',
      '    image: nginx',
      '  db:',
      '    image: postgres',
    ].join('\n');
    const bodyJson =
      '{\n  "services": { "web": { "image": "nginx" }, "db": { "image": "postgres" } }\n}';
    const stmts = [
      'direction TD',
      'accTitle: Services',
      'accDescr {',
      '  Web and DB',
      '}',
      'classDef hot fill:#fff5ad,stroke:#ca8a04',
      'class services.web hot',
      'style services.db stroke:#ff0000',
      'services.db@{ view: collapsed }',
      '%% end of statements',
    ].join('\n');
    const m = createMermaid();
    const y = await m.render('ys1', `yaml\n${stmts}\n${bodyYaml}`);
    const j = await m.render('ys1', `json\n${stmts}\n${bodyJson}`);
    expect(y.diagramType).toBe('yaml');
    expect(y.warnings).toEqual([]);
    expect(y.svg).toBe(j.svg);
    expect(y.svg).toContain('<title id="ys1-title">Services</title>');
    expect(y.svg).toContain('<desc id="ys1-desc">Web and DB</desc>');
    expect(y.svg).toContain('json-collapsed');
    assertInert(y.svg);
  });

  it('keeps `class: x` and `direction: LR` as YAML keys without requiring `---`', async () => {
    const m = createMermaid();
    const y = await m.render('yk1', 'yaml\nclass: x\ndirection: LR\n');
    const j = await m.render('yk1', 'json\n{ "class": "x", "direction": "LR" }\n');
    expect(y.warnings).toEqual([]);
    expect(y.svg).toBe(j.svg);
  });

  it('rejects invalid pre-body statements with JSON_PARSE at line and column', async () => {
    const m = createMermaid();
    for (const [text, line, column] of [
      ['yaml\ndirection TR\na: 1', 2, 11],
      ['yaml\naccDescr {\n  never closed\n', 2, 1],
    ] as const) {
      const e = (await rejection(m.render('yserr', text))) as MermaidError;
      expect(e, text).toBeInstanceOf(MermaidError);
      expect(e.code, text).toBe('SYNTAX');
      expect(
        e.diagnostics.map((d) => d.code),
        text
      ).toEqual(['JSON_PARSE']);
      expect([e.line, e.column], text).toEqual([line, column]);
    }
  });
});
