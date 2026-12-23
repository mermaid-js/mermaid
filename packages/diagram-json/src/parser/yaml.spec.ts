import { LineIndex } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { detectYaml } from './detect.ts';
import { StyleStatements } from './styles.ts';
import { parseYamlDiagram } from './yaml.ts';

function problem(source: string) {
  const r = parseYamlDiagram(source);
  const errors = r.diagnostics.filter((d) => d.severity === 'error');
  const first = errors[0];
  const at = new LineIndex(source).position(first?.range.start ?? 0);
  return {
    count: errors.length,
    codes: r.diagnostics.map((d) => `${d.code}/${d.severity}`),
    line: at.line + 1,
    column: at.column + 1,
    message: first?.message ?? '',
    root: r.model.root,
    astTypes: r.ast.children.map((n) => n.type),
  };
}

describe('detectYaml (#1627)', () => {
  it('detects `yaml` and `yaml-beta` after front matter, directives and comments', () => {
    for (const src of [
      'yaml\na: 1',
      'yaml-beta\na: 1',
      '  yaml  \na: 1',
      'yaml',
      '---\ntitle: T\n---\nyaml\na: 1',
      '%%{init: {"theme": "classic-dark"}}%%\nyaml\na: 1',
      '%% comment\nyaml-beta\na: 1',
      'yaml %% comment\na: 1',
      'ya%%{init: {}}%%ml\na: 1',
    ]) {
      expect(detectYaml(src), src).toBe(true);
    }
  });

  it('does not detect YAML without a header or with another word', () => {
    for (const src of [
      'a: 1',
      '- 1',
      '{ a: 1 }',
      '---\ntitle: T\n---\na: 1',
      'yamlx\na: 1',
      'yaml-betas\na: 1',
      'YAML\na: 1',
      'yaml_x\na: 1',
      'json\n{}',
    ]) {
      expect(detectYaml(src), src).toBe(false);
    }
  });
});

describe('parseYamlDiagram flat tracer (#1627)', () => {
  it('parses a flat YAML mapping into the JSON model with YAML source ranges', () => {
    const src = 'yaml\nname: Apple\ncalories: 52\nripe: true\norigin: null\n';
    const { model, ast, diagnostics } = parseYamlDiagram(src);
    expect(diagnostics).toEqual([]);
    expect(model.direction).toBe('LR');
    expect(model.root).toMatchObject({
      type: 'object',
      path: '$',
      ast: '$',
      members: [
        { key: 'name', value: { type: 'string', value: 'Apple', path: 'name', ast: 'name' } },
        {
          key: 'calories',
          value: { type: 'number', text: '52', path: 'calories', ast: 'calories' },
        },
        { key: 'ripe', value: { type: 'boolean', value: true, path: 'ripe', ast: 'ripe' } },
        { key: 'origin', value: { type: 'null', path: 'origin', ast: 'origin' } },
      ],
    });
    expect(ast.children.map((n) => [n.id, n.type])).toEqual([
      ['header', 'Header'],
      ['$', 'Object'],
    ]);
    const header = ast.children[0]!;
    expect(src.slice(header.range.start, header.range.end)).toBe('yaml');
  });

  it('parses nested mappings, sequences, flow collections, scalars, # comments, and builds YAML source ranges', () => {
    const src = [
      'yaml',
      '# top comment',
      'services:',
      '  web:',
      '    image: "nginx" # inline comment',
      '    ports: [80, 443]',
      "  \"first name\": 'it''s ok'",
      '  1: { nested: [true, false, ~, 1.0] }',
      '  emptyObj: {}',
      '  emptyArr: []',
      '  emptyVal:',
    ].join('\n');
    const { model, ast, statements, diagnostics } = parseYamlDiagram(src);
    expect(diagnostics).toEqual([]);
    expect(model.root).toMatchObject({
      type: 'object',
      path: '$',
      members: [
        {
          key: 'services',
          value: {
            type: 'object',
            path: 'services',
            members: [
              {
                key: 'web',
                value: {
                  type: 'object',
                  path: 'services.web',
                  members: [
                    {
                      key: 'image',
                      value: { type: 'string', value: 'nginx', path: 'services.web.image' },
                    },
                    {
                      key: 'ports',
                      value: {
                        type: 'array',
                        path: 'services.web.ports',
                        items: [
                          { type: 'number', text: '80', path: 'services.web.ports[0]' },
                          { type: 'number', text: '443', path: 'services.web.ports[1]' },
                        ],
                      },
                    },
                  ],
                },
              },
              {
                key: 'first name',
                value: { type: 'string', value: "it's ok", path: 'services["first name"]' },
              },
              {
                key: '1',
                value: {
                  type: 'object',
                  path: 'services["1"]',
                  members: [
                    {
                      key: 'nested',
                      value: {
                        type: 'array',
                        path: 'services["1"].nested',
                        items: [
                          { type: 'boolean', value: true, path: 'services["1"].nested[0]' },
                          { type: 'boolean', value: false, path: 'services["1"].nested[1]' },
                          { type: 'null', path: 'services["1"].nested[2]' },
                          { type: 'number', text: '1.0', path: 'services["1"].nested[3]' },
                        ],
                      },
                    },
                  ],
                },
              },
              {
                key: 'emptyObj',
                value: { type: 'object', members: [], path: 'services.emptyObj' },
              },
              { key: 'emptyArr', value: { type: 'array', items: [], path: 'services.emptyArr' } },
              { key: 'emptyVal', value: { type: 'null', path: 'services.emptyVal' } },
            ],
          },
        },
      ],
    });
    const rootNode = ast.children[1]!;
    if (rootNode.type !== 'Object') throw new Error('expected Object');
    const servicesMember = rootNode.children[0]!;
    expect(src.slice(servicesMember.keyRange.start, servicesMember.keyRange.end)).toBe('services');
    const servicesObj = servicesMember.children[0];
    if (servicesObj.type !== 'Object') throw new Error('expected services Object');
    const webMember = servicesObj.children[0]!;
    const firstNameMember = servicesObj.children[1]!;
    expect(src.slice(firstNameMember.keyRange.start, firstNameMember.keyRange.end)).toBe(
      '"first name"'
    );
    const webObj = webMember.children[0];
    if (webObj.type !== 'Object') throw new Error('expected web Object');
    const portsNode = webObj.children[1]!.children[0];
    expect(src.slice(portsNode.range.start, portsNode.range.end)).toBe('[80, 443]');
    const hasKind = (
      spans: readonly { kind: string; children?: readonly { kind: string }[] }[],
      kind: string
    ): boolean =>
      spans.some((s) => s.kind === kind || (s.children ? hasKind(s.children, kind) : false));
    expect(hasKind(statements, 'object')).toBe(true);
    expect(hasKind(statements, 'array')).toBe(true);
  });

  it('parses top-level sequences and top-level scalars', () => {
    const seq = parseYamlDiagram('yaml\n- a\n- 2\n- { x: true }\n');
    expect(seq.diagnostics).toEqual([]);
    expect(seq.model.root).toMatchObject({
      type: 'array',
      path: '$',
      items: [
        { type: 'string', value: 'a', path: '$[0]' },
        { type: 'number', text: '2', path: '$[1]' },
        {
          type: 'object',
          path: '$[2]',
          members: [{ key: 'x', value: { type: 'boolean', value: true } }],
        },
      ],
    });

    for (const [body, expected] of [
      ['"alone"', { type: 'string', value: 'alone', path: '$' }],
      ['plain text', { type: 'string', value: 'plain text', path: '$' }],
      ['42', { type: 'number', text: '42', path: '$' }],
      ['true', { type: 'boolean', value: true, path: '$' }],
      ['~', { type: 'null', path: '$' }],
    ] as const) {
      const r = parseYamlDiagram(`yaml\n${body}`);
      expect(r.diagnostics, body).toEqual([]);
      expect(r.model.root, body).toMatchObject(expected);
      expect(r.statements.map((s) => s.kind)).toEqual(['header', 'value']);
    }
  });

  it('accepts a leading --- line, trailing ..., indented bodies, CRLF, and non-indicator ?, !, &, *', () => {
    const withMarkers = parseYamlDiagram('yaml\n---\na: 1\n...\n# done\n');
    expect(withMarkers.diagnostics).toEqual([]);
    expect(withMarkers.model.root).toMatchObject({
      type: 'object',
      members: [{ key: 'a', value: { type: 'number', text: '1' } }],
    });

    const indented = parseYamlDiagram('  yaml\n  ---\n  services:\n    web: nginx\n');
    expect(indented.diagnostics).toEqual([]);
    expect(indented.model.root).toMatchObject({
      type: 'object',
      members: [
        {
          key: 'services',
          value: {
            type: 'object',
            members: [{ key: 'web', value: { type: 'string', value: 'nginx' } }],
          },
        },
      ],
    });

    const crlf = parseYamlDiagram('yaml\r\na: 1\r\nb: [2, 3]\r\n');
    expect(crlf.diagnostics).toEqual([]);
    expect(crlf.model.root).toMatchObject({ type: 'object' });

    const safePunct = parseYamlDiagram(
      'yaml\na: ?x\nb: { ?: 1 }\nc: "hello ? world"\nd: x ? y\ne: foo!bar\nf: hello\n  ? world\ng: |\n  ? in block\n  ---\n  !tag\n---foo: 1\n...bar: 2\n---#baz: 3\n'
    );
    expect(safePunct.diagnostics).toEqual([]);
    expect(safePunct.model.root).toMatchObject({
      type: 'object',
      members: [
        { key: 'a', value: { value: '?x' } },
        { key: 'b', value: { members: [{ key: '?', value: { text: '1' } }] } },
        { key: 'c', value: { value: 'hello ? world' } },
        { key: 'd', value: { value: 'x ? y' } },
        { key: 'e', value: { value: 'foo!bar' } },
        { key: 'f', value: { value: 'hello ? world' } },
        { key: 'g', value: { value: '? in block\n---\n!tag\n' } },
        { key: '---foo', value: { text: '1' } },
        { key: '...bar', value: { text: '2' } },
        { key: '---#baz', value: { text: '3' } },
      ],
    });

    const withMarkerComments = parseYamlDiagram('yaml\n--- # start\na: 1\n... # end\n');
    expect(withMarkerComments.diagnostics).toEqual([]);
    expect(withMarkerComments.model.root).toMatchObject({
      type: 'object',
      members: [{ key: 'a', value: { type: 'number', text: '1' } }],
    });
  });

  it('marks literal block scalars (|, |-, |+) as multiline and leaves folded (>) and other strings plain (#1629)', () => {
    const src = [
      'yaml',
      'clip: |',
      '  line 1',
      '  line 2',
      'strip: |-',
      '  line 1',
      '  line 2',
      'keep: |+',
      '  line 1',
      '',
      'indented: |2',
      '    two spaces',
      'folded: >',
      '  joined',
      '  line',
      'foldedStrip: >-',
      '  single',
      '  line',
      'quoted: "a\\nb"',
      '',
    ].join('\n');
    const { model, diagnostics } = parseYamlDiagram(src);
    expect(diagnostics).toEqual([]);
    expect(model.root).toMatchObject({
      type: 'object',
      members: [
        { key: 'clip', value: { type: 'string', value: 'line 1\nline 2\n', multiline: true } },
        { key: 'strip', value: { type: 'string', value: 'line 1\nline 2', multiline: true } },
        { key: 'keep', value: { type: 'string', value: 'line 1\n\n', multiline: true } },
        { key: 'indented', value: { type: 'string', value: '  two spaces\n', multiline: true } },
        { key: 'folded', value: { type: 'string', value: 'joined line\n' } },
        { key: 'foldedStrip', value: { type: 'string', value: 'single line' } },
        { key: 'quoted', value: { type: 'string', value: 'a\nb' } },
      ],
    });
    if (model.root?.type !== 'object') throw new Error('expected object');
    expect('multiline' in model.root.members[4]!.value).toBe(false);
    expect('multiline' in model.root.members[5]!.value).toBe(false);
    expect('multiline' in model.root.members[6]!.value).toBe(false);
  });

  it('keeps duplicate keys in source order with JSON_DUPLICATE_KEY warnings, @n AST ids, and first-key paths (#1630)', () => {
    const src = ['yaml', 'a: 1', 'b: { k: 10, k : 20 }', 'a:', '  x: 2', 'a: 3', ''].join('\n');
    const r = parseYamlDiagram(src);
    expect(
      r.diagnostics.map((d) => ({
        code: d.code,
        severity: d.severity,
        message: d.message,
        key: src.slice(d.range.start, d.range.end),
      }))
    ).toEqual([
      {
        code: 'JSON_DUPLICATE_KEY',
        severity: 'warning',
        message: 'The key "k" is used more than once; every row is drawn.',
        key: 'k',
      },
      {
        code: 'JSON_DUPLICATE_KEY',
        severity: 'warning',
        message: 'The key "a" is used more than once; every row is drawn.',
        key: 'a',
      },
      {
        code: 'JSON_DUPLICATE_KEY',
        severity: 'warning',
        message: 'The key "a" is used more than once; every row is drawn.',
        key: 'a',
      },
    ]);
    expect(r.model.warnings).toEqual(r.diagnostics);

    const paths: [string, string][] = [];
    const walk = (v: NonNullable<typeof r.model.root>): void => {
      paths.push([v.path, v.ast]);
      if (v.type === 'object') v.members.forEach((m) => walk(m.value));
      if (v.type === 'array') v.items.forEach(walk);
    };
    walk(r.model.root!);
    expect(paths).toEqual([
      ['$', '$'],
      ['a', 'a'],
      ['b', 'b'],
      ['b.k', 'b.k'],
      ['b.k', 'b.k@2'],
      ['a', 'a@2'],
      ['a.x', 'a@2.x'],
      ['a', 'a@3'],
    ]);

    const styles = new StyleStatements();
    styles.name({ path: 'a', text: 'a', range: { start: 0, end: 1 }, className: 'hot' });
    styles.name({ path: 'a.x', text: 'a.x', range: { start: 0, end: 3 }, className: 'hit' });
    const resolved = styles.resolve(r.model.root, undefined);
    expect(resolved.styled).toEqual([{ ast: 'a', classes: ['hot'], styles: [] }]);

    const unsafe = parseYamlDiagram('yaml\n__proto__: 1\na: 1\na: 2\n');
    expect(unsafe.diagnostics.map((d) => [d.code, d.severity])).toEqual([
      ['YAML_UNSAFE_KEY', 'warning'],
      ['JSON_DUPLICATE_KEY', 'warning'],
    ]);
  });

  it('preserves numbers as written and classifies JSON-schema scalars (#1629)', () => {
    const src = [
      'yaml',
      'float: 1.0 # trailing comment',
      'sci: 1e3',
      'negSci: -2.5E-4',
      'hex: 0x1F',
      'oct: 0o755',
      'bin: 0b1010',
      'negZero: -0',
      'inf: .inf',
      'negInf: -.Inf',
      'posInf: +.INF',
      'nan: .nan',
      'capNan: .NaN',
      'flow: [1.0, 0x1F, .inf]',
      'bools: [true, True, TRUE, false, False, FALSE]',
      'nulls: [null, Null, NULL, ~]',
      'leadingZero: 0123',
      'empty:',
      'strings: ["1.0", \'true\', "null", 1.2.3, 1_000, Infinity, NaN, yes]',
      '',
    ].join('\n');
    const { model, diagnostics } = parseYamlDiagram(src);
    expect(diagnostics).toEqual([]);
    expect(model.root).toMatchObject({
      type: 'object',
      members: [
        { key: 'float', value: { type: 'number', text: '1.0' } },
        { key: 'sci', value: { type: 'number', text: '1e3' } },
        { key: 'negSci', value: { type: 'number', text: '-2.5E-4' } },
        { key: 'hex', value: { type: 'number', text: '0x1F' } },
        { key: 'oct', value: { type: 'number', text: '0o755' } },
        { key: 'bin', value: { type: 'number', text: '0b1010' } },
        { key: 'negZero', value: { type: 'number', text: '-0' } },
        { key: 'inf', value: { type: 'number', text: '.inf' } },
        { key: 'negInf', value: { type: 'number', text: '-.Inf' } },
        { key: 'posInf', value: { type: 'number', text: '+.INF' } },
        { key: 'nan', value: { type: 'number', text: '.nan' } },
        { key: 'capNan', value: { type: 'number', text: '.NaN' } },
        {
          key: 'flow',
          value: {
            type: 'array',
            items: [
              { type: 'number', text: '1.0' },
              { type: 'number', text: '0x1F' },
              { type: 'number', text: '.inf' },
            ],
          },
        },
        {
          key: 'bools',
          value: {
            type: 'array',
            items: [
              { type: 'boolean', value: true },
              { type: 'boolean', value: true },
              { type: 'boolean', value: true },
              { type: 'boolean', value: false },
              { type: 'boolean', value: false },
              { type: 'boolean', value: false },
            ],
          },
        },
        {
          key: 'nulls',
          value: {
            type: 'array',
            items: [{ type: 'null' }, { type: 'null' }, { type: 'null' }, { type: 'null' }],
          },
        },
        { key: 'leadingZero', value: { type: 'number', text: '0123' } },
        { key: 'empty', value: { type: 'null' } },
        {
          key: 'strings',
          value: {
            type: 'array',
            items: [
              { type: 'string', value: '1.0' },
              { type: 'string', value: 'true' },
              { type: 'string', value: 'null' },
              { type: 'string', value: '1.2.3' },
              { type: 'string', value: '1_000' },
              { type: 'string', value: 'Infinity' },
              { type: 'string', value: 'NaN' },
              { type: 'string', value: 'yes' },
            ],
          },
        },
      ],
    });
  });
});

describe('YAML error diagnostics (#1627)', () => {
  it('gives the empty-value diagnostic (JSON_PARSE at EOF) when the body is empty (D838)', () => {
    for (const src of [
      'yaml',
      'yaml-beta\n',
      '\n\n  yaml  \n\n',
      'yaml\n# comment only\n',
      'yaml\n---\n',
      'yaml\n...\n',
      'yaml\n---\n...\n',
      'yaml\n---\n# comment\n...\n',
      '  yaml\n  ---\n  ...\n',
    ]) {
      const r = parseYamlDiagram(src);
      expect(
        r.diagnostics.map((d) => [d.code, d.severity, d.range]),
        src
      ).toEqual([['JSON_PARSE', 'error', { start: src.length, end: src.length }]]);
      expect(r.model.root, src).toBeUndefined();
      expect(
        r.ast.children.map((n) => n.type),
        src
      ).toEqual(['Header']);
    }
  });

  it.each([
    ['unclosed flow array', 'yaml\na: [1, 2', 2, 4],
    ['bad mapping indent', 'yaml\na:\n  b: 1\n c: 2', 4, 2],
    ['tab indentation', 'yaml\n\ta: 1', 2, 1],
    ['under-indented body line', '  yaml\n  a: 1\nb: 2', 3, 1],
    ['text on header line', 'yaml a: 1', 1, 6],
    ['front matter line numbering', '---\ntitle: T\n---\nyaml\na: [1', 5, 4],
    ['tag on scalar', 'yaml\na: !str 1', 2, 4],
    ['tag before mapping', 'yaml\na: !tag\n  x: 1', 2, 4],
    ['tag after escaped single-quoted key', "yaml\n'a''b': !tag\n  x: 1", 2, 9],
    [
      'bad indent after multiline quoted scalar containing !',
      'yaml\na: "hello\n  !not-a-tag"\n  bad: 1',
      4,
      3,
    ],
    ['tag on key', 'yaml\n!str a: 1', 2, 1],
    ['tag in flow', 'yaml\n[ !tag 1 ]', 2, 3],
    ['unknown alias', 'yaml\nreplica: *db', 2, 10],
    ['unknown alias before mapping line', 'yaml\nreplica: *db\n  x: 1', 2, 10],
    [
      'valid alias followed by indented mapping',
      'yaml\ndb: &db\n  a: 1\nreplica: *db\n  x: 1',
      5,
      3,
    ],
    ['duplicate anchor', 'yaml\na: &x &y 1', 2, 7],
    ['anchored alias', 'yaml\na: &x 1\nb: &y *x', 3, 7],
    ['second doc with ---', 'yaml\na: 1\n---\nb: 2', 3, 1],
    ['second doc with inline ---', 'yaml\na: 1\n--- b: 2', 3, 1],
    ['inline content after leading ---', 'yaml\n--- a: 1', 2, 5],
    ['second doc after leading ---', 'yaml\n---\na: 1\n---\nb: 2', 4, 1],
    ['two leading --- lines', 'yaml\n---\n---\na: 1', 3, 1],
    ['trailing ---', 'yaml\na: 1\n---', 3, 1],
    ['second doc after ... in mapping', 'yaml\na: 1\n...\nb: 2', 4, 1],
    ['inline content after ...', 'yaml\na: 1\n... b: 2', 3, 5],
    ['inline content after leading ...', 'yaml\n... a: 1', 2, 5],
    ['second doc after ... in sequence', 'yaml\n- 1\n...\n- 2', 4, 1],
    ['second doc after ... in flow', 'yaml\n[1]\n...\n[2]', 4, 1],
    ['content after leading ...', 'yaml\n...\na: 1', 3, 1],
    ['? key with inline key', 'yaml\n? a\n: b', 2, 1],
    ['? key with next-line key', 'yaml\n?\n  a\n: b', 2, 1],
    ['lone ? key without :', 'yaml\n?\n  a', 2, 1],
    ['? key in block sequence', 'yaml\n- ?\n  a', 2, 3],
    ['? key in block sequence with :', 'yaml\n- ?\n  a\n  : b', 2, 3],
    ['? key after mapping entry', 'yaml\na: 1\n? b\n: 2', 3, 1],
    ['lone ? key after mapping entry', 'yaml\na: 1\n?\n  b\n: 2', 3, 1],
    ['? key after colon', 'yaml\nk: ? a', 2, 4],
    ['bare ? after colon', 'yaml\nk: ?', 2, 4],
    ['? key in flow mapping', 'yaml\n{ ? a: 1 }', 2, 3],
    ['spaced ? in flow mapping', 'yaml\n{ ? : 1 }', 2, 3],
    ['? key in flow sequence', 'yaml\n[? a]', 2, 2],
    ['nested lone ? key', 'yaml\na:\n  ?', 3, 3],
  ])('reports one YAML_SYNTAX error at line/col for %s', (_name, source, line, column) => {
    const p = problem(source);
    expect(p.codes).toEqual(['YAML_SYNTAX/error']);
    expect([p.line, p.column]).toEqual([line, column]);
    expect(p.root).toBeUndefined();
    expect(p.astTypes).toEqual(['Header']);
  });

  it('reports only the earliest error when multiple problems appear', () => {
    expect(problem('yaml\na: [1\nb: *missing')).toMatchObject({ count: 1, line: 2, column: 4 });
    expect(problem('yaml\na: *first\nb: *second')).toMatchObject({ count: 1, line: 2, column: 4 });
    expect(problem('yaml\na: 1\n? b\n---\nc: 3')).toMatchObject({ count: 1, line: 3, column: 1 });
  });

  it('reports only the YAML_SYNTAX error without leaking YAML_DUPLICATE_KEY when duplicate keys precede an error (#1630)', () => {
    expect(problem('yaml\na: 1\na: 2\nb: [1\n')).toEqual({
      count: 1,
      codes: ['YAML_SYNTAX/error'],
      line: 4,
      column: 4,
      message: 'Invalid YAML: this `[` is never closed with `]`.',
      root: undefined,
      astTypes: ['Header'],
    });
  });
});

describe('YAML anchors and aliases in parseYamlDiagram (#1632, D870)', () => {
  it('parses collection anchors and aliases into JsonAlias nodes pointing to target AST ids', () => {
    const src = [
      'yaml',
      'services:',
      '  db: &db',
      '    image: postgres',
      '  replica: *db',
      '  ports: &p [5432]',
      '  samePorts: *p',
      '',
    ].join('\n');
    const { model, ast, diagnostics } = parseYamlDiagram(src);
    expect(diagnostics).toEqual([]);
    expect(model.root).toMatchObject({
      type: 'object',
      members: [
        {
          key: 'services',
          value: {
            type: 'object',
            members: [
              { key: 'db', value: { type: 'object', ast: 'services.db' } },
              {
                key: 'replica',
                value: {
                  type: 'alias',
                  name: 'db',
                  target: 'services.db',
                  path: 'services.replica',
                  ast: 'services.replica',
                },
              },
              { key: 'ports', value: { type: 'array', ast: 'services.ports' } },
              {
                key: 'samePorts',
                value: {
                  type: 'alias',
                  name: 'p',
                  target: 'services.ports',
                  path: 'services.samePorts',
                  ast: 'services.samePorts',
                },
              },
            ],
          },
        },
      ],
    });
    const rootNode = ast.children[1]!;
    if (rootNode.type !== 'Object') throw new Error('expected Object');
    const servicesNode = rootNode.children[0]!.children[0];
    if (servicesNode.type !== 'Object') throw new Error('expected services Object');
    expect(servicesNode.children[1]!.children[0].type).toBe('Alias');
  });

  it('resolves cyclic and self-referential aliases without infinite recursion', () => {
    const src = [
      'yaml',
      '&root',
      'node: &self',
      '  label: head',
      '  next: *self',
      '  up: *root',
      '',
    ].join('\n');
    const { model, diagnostics } = parseYamlDiagram(src);
    expect(diagnostics).toEqual([]);
    expect(model.root).toMatchObject({
      type: 'object',
      ast: '$',
      members: [
        {
          key: 'node',
          value: {
            type: 'object',
            ast: 'node',
            members: [
              { key: 'label', value: { type: 'string', value: 'head' } },
              { key: 'next', value: { type: 'alias', name: 'self', target: 'node' } },
              { key: 'up', value: { type: 'alias', name: 'root', target: '$' } },
            ],
          },
        },
      ],
    });
  });

  it('snapshots anchored scalars (including literal blocks, numbers as written, and flow-key anchors)', () => {
    const src = [
      'yaml',
      's: &s hello',
      'n: &n 0x1F',
      'b: &b true',
      'z: &z ~',
      'lit: &l |',
      '  line 1',
      '  line 2',
      'useS: *s',
      'useN: *n',
      'useB: *b',
      'useZ: *z',
      'useL: *l',
      'flow: { &k name: 1, copy: *k }',
      '',
    ].join('\n');
    const { model, diagnostics } = parseYamlDiagram(src);
    expect(diagnostics).toEqual([]);
    expect(model.root).toMatchObject({
      type: 'object',
      members: [
        { key: 's' },
        { key: 'n' },
        { key: 'b' },
        { key: 'z' },
        { key: 'lit' },
        {
          key: 'useS',
          value: {
            type: 'alias',
            name: 's',
            target: 's',
            scalar: { type: 'string', value: 'hello' },
          },
        },
        {
          key: 'useN',
          value: {
            type: 'alias',
            name: 'n',
            target: 'n',
            scalar: { type: 'number', text: '0x1F' },
          },
        },
        {
          key: 'useB',
          value: {
            type: 'alias',
            name: 'b',
            target: 'b',
            scalar: { type: 'boolean', value: true },
          },
        },
        {
          key: 'useZ',
          value: {
            type: 'alias',
            name: 'z',
            target: 'z',
            scalar: { type: 'null' },
          },
        },
        {
          key: 'useL',
          value: {
            type: 'alias',
            name: 'l',
            target: 'lit',
            scalar: { type: 'string', value: 'line 1\nline 2\n', multiline: true },
          },
        },
        {
          key: 'flow',
          value: {
            type: 'object',
            members: [
              { key: 'name', value: { type: 'number', text: '1' } },
              {
                key: 'copy',
                value: {
                  type: 'alias',
                  name: 'k',
                  scalar: { type: 'string', value: 'name' },
                },
              },
            ],
          },
        },
      ],
    });
  });

  it('resolves redefined anchors to the exact anchored target AST id', () => {
    const src = ['yaml', 'a: &x', '  v: 1', 'first: *x', 'b: &x', '  v: 2', 'second: *x', ''].join(
      '\n'
    );
    const { model, diagnostics } = parseYamlDiagram(src);
    expect(diagnostics).toEqual([]);
    expect(model.root).toMatchObject({
      type: 'object',
      members: [
        { key: 'a', value: { ast: 'a' } },
        { key: 'first', value: { type: 'alias', name: 'x', target: 'a' } },
        { key: 'b', value: { ast: 'b' } },
        { key: 'second', value: { type: 'alias', name: 'x', target: 'b' } },
      ],
    });
  });

  it('combines duplicate keys (JSON_DUPLICATE_KEY, @n AST ids) with anchors and aliases (#1630, #1632)', () => {
    const src = ['yaml', 'a: &first', '  v: 1', 'a: *first', ''].join('\n');
    const { model, diagnostics } = parseYamlDiagram(src);
    expect(diagnostics.map((d) => [d.code, d.severity])).toEqual([
      ['JSON_DUPLICATE_KEY', 'warning'],
    ]);
    expect(model.root).toMatchObject({
      type: 'object',
      members: [
        { key: 'a', value: { type: 'object', path: 'a', ast: 'a' } },
        { key: 'a', value: { type: 'alias', name: 'first', target: 'a', path: 'a', ast: 'a@2' } },
      ],
    });
  });

  it('keeps non-breaking spaces as text after anchors and in keys (#8986)', () => {
    const src = ['yaml', 'a: &x \u00a01', 'b: *x', '\u00a0c: \u00a0', ''].join('\n');
    const { model, diagnostics } = parseYamlDiagram(src);
    expect(diagnostics).toEqual([]);
    expect(model.root).toMatchObject({
      type: 'object',
      members: [
        { key: 'a', value: { type: 'string', value: '\u00a01' } },
        { key: 'b', value: { type: 'alias', name: 'x', target: 'a' } },
        { key: '\u00a0c', value: { type: 'string', value: '\u00a0' } },
      ],
    });

    const scalarAnchor = parseYamlDiagram('yaml\n&x \u00a0\n');
    expect(scalarAnchor.diagnostics).toEqual([]);
    expect(scalarAnchor.model.root).toMatchObject({ type: 'string', value: '\u00a0' });

    const invalidBlockAnchor = parseYamlDiagram('yaml\n&x \u00a0\na: 1\n');
    expect(invalidBlockAnchor.diagnostics.map((d) => d.message)).toContain(
      'Invalid YAML: bad indentation of a mapping entry.'
    );
  });
});

describe('YAML directives', () => {
  it('says that a `%YAML` or `%TAG` line is not supported, at that line', () => {
    for (const line of ['%YAML 1.2', '%TAG ! tag:example.com,2000:']) {
      const p = problem(`yaml\n${line}\n---\na: 1\n`);
      expect([line, p.message, p.line, p.column]).toEqual([
        line,
        'Invalid YAML: directives (`%YAML`, `%TAG`) are not supported.',
        2,
        1,
      ]);
    }
  });

  it('finds the directive after blank lines and comments', () => {
    const p = problem('yaml\n\n# a comment\n%YAML 1.2\n---\na: 1\n');
    expect([p.message, p.line, p.column]).toEqual([
      'Invalid YAML: directives (`%YAML`, `%TAG`) are not supported.',
      4,
      1,
    ]);
  });

  it('rejects a first line that starts with `%` on its own, so no later error moves to it', () => {
    for (const rest of ['', 'b: 1\n  c: 2\n']) {
      const p = problem(`yaml\n%a: 1\n${rest}`);
      expect([p.message, p.line]).toEqual([
        'Invalid YAML: directives (`%YAML`, `%TAG`) are not supported.',
        2,
      ]);
    }
  });

  it('leaves a `%` inside a value alone', () => {
    expect(parseYamlDiagram('yaml\na: 50%\nb: "%YAML"\n').diagnostics).toEqual([]);
  });

  it('keeps the error of a later line when a quoted value continues with `%YAML`', () => {
    const source = 'yaml\na: "hello\n%YAML 1.2"\n  bad: 1\n';
    const p = problem(source);
    expect(p.message).not.toContain('directives');
    expect(p.message).toBe(problem(source.replace('%YAML', 'xYAML')).message);
    expect(p.line).toBe(problem(source.replace('%YAML', 'xYAML')).line);
  });
});
