import { LineIndex } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { parseJson } from './parser.ts';

/**
 * Strict RFC 8259 JSON (#1521, D793): the first problem is one `JSON_PARSE` error whose range
 * starts at the problem's line and column, counted from the top of the text.
 */
interface Problem {
  readonly codes: string[];
  readonly line: number;
  readonly column: number;
  readonly message: string;
}

function problem(source: string): Problem {
  const { diagnostics } = parseJson(source);
  const first = diagnostics[0];
  const at = new LineIndex(source).position(first?.range.start ?? 0);
  return {
    codes: diagnostics.map((d) => `${d.code}/${d.severity}`),
    line: at.line + 1,
    column: at.column + 1,
    message: first?.message ?? '',
  };
}

describe('invalid JSON is one JSON_PARSE error at its line and column (#1521)', () => {
  it.each([
    ['a trailing comma', 'json\n{\n  "a": 1,\n}', 4, 1, 'no comma after the last entry'],
    ['an unquoted key', 'json\n{ a: 1 }', 2, 3, 'expected a key in double quotes'],
    ['a single-quoted string', 'json\n{ "a": \'x\' }', 2, 8, 'expected a value'],
    ['a comment', 'json\n{\n  // no\n  "a": 1 }', 3, 3, 'expected a key in double quotes'],
    ['a %% comment inside the value', 'json\n{\n  %% no\n  "a": 1 }', 3, 3, 'expected a key'],
    ['a missing colon', 'json\n{ "a" 1 }', 2, 7, 'expected `:` after the key'],
    ['a missing comma', 'json\n[1 2]', 2, 4, 'expected `,` or `]`'],
    ['an unclosed object', 'json\n{ "a": 1', 2, 9, 'expected `,` or `}`, got the end of the text'],
    ['an unclosed string', 'json\n{ "a": "x\n}', 2, 8, 'no closing `"`'],
    ['a bad escape', String.raw`json` + '\n' + String.raw`["a\qb"]`, 2, 4, 'unknown escape'],
    ['a raw tab in a string', 'json\n["a\tb"]', 2, 4, 'control character'],
    ['a leading zero', 'json\n[012]', 2, 2, 'not a JSON number'],
    ['a bare point', 'json\n[1.]', 2, 2, 'not a JSON number'],
    ['NaN', 'json\n[NaN]', 2, 2, 'expected a value'],
    ['two values', 'json\n{}\n{}', 3, 1, 'after the JSON value'],
    ['a no-break space between tokens', 'json\n[1,\u00a02]', 2, 4, 'expected a value'],
    ['the header inside the value', 'json\n[json]', 2, 2, 'got `json`'],
    ['a directive inside the value', 'json\n[\n%%{init: {}}%%\n1]', 3, 1, 'expected a value'],
    ['text on the header line', 'json {"a": 1}', 1, 6, 'the header stands alone on its line'],
    [
      'an unknown direction',
      'json\ndirection TR\n{}',
      2,
      11,
      'expected `TB`, `TD`, `BT`, `LR` or `RL`',
    ],
    ['a direction with no value', 'json\ndirection\n{}', 2, 10, 'got a line break'],
    ['text after a statement', 'json\ndirection TB {}', 2, 14, 'the end of the line'],
    [
      'a statement after the value on its line',
      'json\n{} direction TB',
      2,
      4,
      'after the JSON value',
    ],
    ['a direction inside the value', 'json\n[direction]', 2, 2, 'got `direction`'],
    ['a direction value inside the value', 'json\n{ "a": TB }', 2, 8, 'got `TB`'],
  ])('%s', (_name, source, line, column, text) => {
    const p = problem(source);
    expect(p.codes).toEqual(['JSON_PARSE/error']);
    expect([p.line, p.column]).toEqual([line, column]);
    expect(p.message).toMatch(/^Invalid JSON: /);
    expect(p.message).toContain(text);
  });

  it('counts lines from the top of the text, front matter included', () => {
    expect(problem('---\ntitle: T\n---\njson\n{ "a": }')).toMatchObject({ line: 5, column: 8 });
  });

  it('reports the first problem only, and keeps nothing of the document', () => {
    const r = parseJson('json\n{ "a": tru, "b": 01, }');
    expect(r.diagnostics).toHaveLength(1);
    expect(r.model.root).toBeUndefined();
    expect(r.ast.children.map((n) => n.type)).toEqual(['Header']);
  });

  it('refuses a document nested past the depth limit instead of overflowing the stack', () => {
    const p = problem(`json\n${'['.repeat(100_000)}`);
    expect(p.codes).toEqual(['JSON_PARSE/error']);
    expect(p.message).toContain('nested deeper than 256 levels'); // D814
    expect([p.line, p.column]).toEqual([2, 257]);
    expect(parseJson(`json\n${'['.repeat(256)}1${']'.repeat(256)}`).diagnostics).toEqual([]);
  });

  it('never names a token kind in a message (R-ERR-5)', () => {
    for (const source of ['json\n{ a }', 'json\n[1,,2]', 'json\n{"a" "b"}', 'json x', 'jsonx']) {
      const { message } = problem(source);
      expect(message, source).not.toMatch(/\b(?:LBRACE|RBRACE|STRING|NUMBER|EOF|Kind|T\.)/);
    }
  });
});

describe('valid JSON (#1521)', () => {
  it('accepts every value of RFC 8259 as the document', () => {
    for (const body of [
      '{}',
      '[]',
      '"s"',
      '0',
      '-0',
      '-1.5e-10',
      '1E+2',
      'true',
      'false',
      'null',
      '{"a":{"b":[1,[2,{"c":null}]]}}',
      ' \t{ "a" :\r\n 1 ,\n\n "b" : [ ] }  \n\n',
      String.raw`"\"\\\/\b\f\n\r\t\u00e9\ud83d\ude00"`,
    ]) {
      expect(parseJson(`json\n${body}`).diagnostics, body).toEqual([]);
    }
  });

  it('rejects a header alone: a diagram holds one value (D816)', () => {
    for (const source of ['json', 'json-beta\n', '\n\n  json  \n\n', 'json\naccTitle: A\n']) {
      const r = parseJson(source);
      expect(
        r.diagnostics.map((d) => [d.code, d.message]),
        source
      ).toEqual([['JSON_PARSE', 'Invalid JSON: expected a JSON value, got the end of the text.']]);
      expect(r.model.root, source).toBeUndefined();
    }
  });

  it('reads accTitle and accDescr as statements, the last of each winning', () => {
    const r = parseJson(
      'json\naccTitle: A\n{ "a": 1 }\naccTitle:   B   two  %% note\naccDescr {\n  x\n\n   y\n}\n'
    );
    expect(r.diagnostics).toEqual([]);
    expect([r.model.accTitle, r.model.accDescr]).toEqual(['B two', 'x\ny']);
    expect(r.ast.children.map((n) => [n.id, n.type])).toEqual([
      ['header', 'Header'],
      ['accTitle:1', 'AccTitle'],
      ['$', 'Object'],
      ['accTitle:2', 'AccTitle'],
      ['accDescr:1', 'AccDescr'],
    ]);
    // Inside the value, and without its `:` or `{`, the word is no statement.
    expect(parseJson('json\n{ "a": accTitle }').diagnostics[0]?.code).toBe('JSON_PARSE');
    expect(parseJson('json\naccTitle Order\n{}').diagnostics[0]?.code).toBe('JSON_PARSE');
  });

  it('reads direction statements before and after the value, each a node of its own (#1524)', () => {
    const r = parseJson('json\n\ndirection TB %% down\n{ "a": 1 }\n\ndirection BT\n');
    expect(r.diagnostics).toEqual([]);
    expect(r.model.direction).toBe('BT');
    expect(r.ast.children.map((n) => [n.id, n.type])).toEqual([
      ['header', 'Header'],
      ['direction:1', 'Direction'],
      ['$', 'Object'],
      ['direction:2', 'Direction'],
    ]);
    expect(parseJson('json\ndirection RL').model.direction).toBe('RL');
  });

  it('reads `direction TD` as TB, as flowchart does (D825)', () => {
    const r = parseJson('json\ndirection TD\n{ "a": 1 }');
    expect(r.diagnostics).toEqual([]);
    expect(r.model.direction).toBe('TB');
    expect(r.ast.children[1]).toMatchObject({ type: 'Direction', direction: 'TB' });
    expect(parseJson('json\n{}\ndirection TD').model.direction).toBe('TB');
    expect(parseJson('json\n[TD]').diagnostics.map((d) => d.code)).toEqual(['JSON_PARSE']);
  });

  it('skips comments and directives around the value, never inside it', () => {
    const source = '%% before\njson %% the header\n%%{init: {}}%%\n{ "a": "100%% sure" }\n%% after';
    const r = parseJson(source);
    expect(r.diagnostics).toEqual([]);
    expect(r.model.root).toMatchObject({ members: [{ key: 'a', value: { value: '100%% sure' } }] });
  });

  it('decodes escapes in keys and strings', () => {
    const r = parseJson(
      String.raw`json` + '\n' + String.raw`{ "k\u0041\n": "a\tb\"c\\ \/ \ud83d\ude00" }`
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.model.root).toMatchObject({
      members: [{ key: 'kA\n', value: { type: 'string', value: 'a\tb"c\\ / 😀' } }],
    });
  });

  it('gives every value its path, and a repeated key its place in the AST (D793)', () => {
    const source = 'json\n{ "a": 1, "first name": [true, { "b": null }], "a": 2 }';
    const { model, ast, diagnostics } = parseJson(source);
    expect(diagnostics.map((d) => d.code)).toEqual(['JSON_DUPLICATE_KEY']);
    const paths: [string, string][] = [];
    const walk = (v: NonNullable<typeof model.root>): void => {
      paths.push([v.path, v.ast]);
      if (v.type === 'object') v.members.forEach((m) => walk(m.value));
      if (v.type === 'array') v.items.forEach(walk);
    };
    walk(model.root!);
    expect(paths).toEqual([
      ['$', '$'],
      ['a', 'a'],
      ['["first name"]', '["first name"]'],
      ['["first name"][0]', '["first name"][0]'],
      ['["first name"][1]', '["first name"][1]'],
      ['["first name"][1].b', '["first name"][1].b'],
      // The path names the first `a`; the second keeps the path and takes `@2` in the AST.
      ['a', 'a@2'],
    ]);
    const [header, root] = ast.children;
    expect([header!.id, root!.id, root!.type]).toEqual(['header', '$', 'Object']);
    expect(source.slice(root!.range.start, root!.range.end)).toBe(source.slice(5));
    const member = root!.children![1]!;
    expect(source.slice(member.range.start, member.range.end)).toBe(
      '"first name": [true, { "b": null }]'
    );
  });

  it('gives identical results for interleaved parses (no shared state)', () => {
    const source = 'json\n{ "a": [1, 2, { "b": "c" }] }';
    const a = parseJson(source);
    parseJson('json\n[1, 2');
    expect(parseJson(source)).toEqual(a);
  });
});
