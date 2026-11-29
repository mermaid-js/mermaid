import { describe, expect, it } from 'vitest';
import { parseJson } from './parser.ts';

/**
 * Folding (#1527, D796): `path@{ view: collapsed }` folds the object or array at the path, with
 * the syntax of folded blocks. The model keeps the AST id of each value folded, in statement
 * order; a path that names no object or array is the warning `JSON_PATH_UNKNOWN`.
 */
const BODY = [
  '{',
  '  "fruits": [ { "name": "Apple", "nutrients": { "fiber": "2.4g" } } ],',
  '  "first name": "Ann",',
  '  "empty": {},',
  '  "dup": { "a": 1 },',
  '  "dup": { "b": 2 }',
  '}',
].join('\n');

const parse = (statements: string, after = '') =>
  parseJson(`json\n${statements}\n${BODY}\n${after}`);

const codes = (r: ReturnType<typeof parseJson>) =>
  r.diagnostics
    .filter((d) => d.code !== 'JSON_DUPLICATE_KEY')
    .map((d) => `${d.code}/${d.severity}`);

describe('path@{ view: collapsed } folds a value (#1527)', () => {
  it.each([
    ['fruits[0].nutrients@{ view: collapsed }', ['fruits[0].nutrients']],
    ['fruits@{ view: collapsed }', ['fruits']],
    ['fruits[0]@{view: collapsed}', ['fruits[0]']],
    ['$@{ view: collapsed }', ['$']],
    ['["fruits"][0]@{ view: collapsed }', ['fruits[0]']],
    ['empty@{ view: collapsed }', ['empty']],
    // A path through a repeated key names the first one.
    ['dup@{ view: collapsed }', ['dup']],
  ])('%s', (statement, folded) => {
    const r = parse(statement);
    expect(codes(r)).toEqual([]);
    expect(r.model.folded).toEqual(folded);
  });

  it('may stand after the value, and a path folded twice is kept once', () => {
    const r = parse('fruits[0]@{ view: collapsed }', 'fruits[0]@{ view: collapsed }');
    expect(codes(r)).toEqual([]);
    expect(r.model.folded).toEqual(['fruits[0]']);
  });

  it('is a statement node with its own id and span', () => {
    const r = parse('fruits@{ view: collapsed } %% a comment');
    expect(codes(r)).toEqual([]);
    const node = r.ast.children.find((c) => c.type === 'Fold');
    expect(node?.id).toBe('fold:1');
    expect(r.statements.map((s) => s.kind)).toContain('fold');
  });

  it('a model without folds has an empty list', () => {
    expect(parse('').model.folded).toEqual([]);
  });

  it.each([
    ['["first name"]@{ view: collapsed }', 'a string'],
    ['fruits[0].name@{ view: collapsed }', 'a string'],
    ['missing@{ view: collapsed }', 'nothing'],
  ])('%s, which names %s, is JSON_PATH_UNKNOWN', (statement) => {
    const r = parse(statement);
    expect(codes(r)).toEqual(['JSON_PATH_UNKNOWN/warning']);
    expect(r.model.folded).toEqual([]);
    const d = r.diagnostics.find((x) => x.code === 'JSON_PATH_UNKNOWN')!;
    const src = `json\n${statement}\n`;
    expect(src.slice(d.range.start, d.range.end)).toBe(statement.slice(0, statement.indexOf('@')));
  });

  it.each([
    ['fruits@{ view: open }'],
    ['fruits@{ view: collapsed, x: 1 }'],
    ['fruits@{ view: collapsed'],
    ['fruits@{ }'],
  ])('%s is a parse error', (statement) => {
    const r = parse(statement);
    expect(codes(r)).toEqual(['JSON_PARSE/error']);
  });

  it('a `[` that is no path before `@{` still opens the value', () => {
    const r = parseJson('json\n[1, 2]');
    expect(codes(r)).toEqual([]);
    expect(r.model.root?.type).toBe('array');
  });

  it('inside the value `@` is still an error', () => {
    const r = parseJson('json\n{ "a": a@{ view: collapsed } }');
    expect(codes(r)).toEqual(['JSON_PARSE/error']);
  });
});
