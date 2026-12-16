import { describe, expect, it } from 'vitest';
import { parseJson } from './parser.ts';

/**
 * Paths, `classDef`, `class` and `style` (#1525, D793): a statement names values by their
 * paths, as the box headers write them. The model keeps each class and, per value named, its
 * classes and its own styles, keyed by the value's AST id.
 */
const BODY = [
  '{',
  '  "fruits": [ { "name": "Apple" }, { "name": "Banana", "tags": ["x", "y"] } ],',
  '  "first name": "Ann",',
  '  "a\\"b": { "c": 1 },',
  '  "dup": 1,',
  '  "dup": 2,',
  '  "empty": {}',
  '}',
].join('\n');

const parse = (statements: string, after = '') =>
  parseJson(`json\n${statements}\n${BODY}\n${after}`);

/** The diagnostics, but the repeated key's warning, which the body always has (#1526). */
const codes = (r: ReturnType<typeof parseJson>) =>
  r.diagnostics
    .filter((d) => d.code !== 'JSON_DUPLICATE_KEY')
    .map((d) => `${d.code}/${d.severity}`);

describe('paths name values (#1525)', () => {
  it.each([
    ['$', '$'],
    ['fruits', 'fruits'],
    ['$.fruits', 'fruits'],
    ['fruits[1]', 'fruits[1]'],
    ['fruits[1].tags[0]', 'fruits[1].tags[0]'],
    ['["fruits"][0].name', 'fruits[0].name'],
    ['["first name"]', '["first name"]'],
    ['["first\\u0020name"]', '["first name"]'],
    ['["a\\"b"].c', '["a\\"b"].c'],
    ['empty', 'empty'],
  ])('%s names %s', (path, ast) => {
    const r = parse(`classDef hot fill:#fff5ad\nclass ${path} hot`);
    expect(codes(r)).toEqual([]);
    expect(r.model.styled).toEqual([{ ast, classes: ['hot'], styles: [] }]);
  });

  it('a path through a repeated key reaches the first one', () => {
    const r = parse('style dup fill:#f00');
    expect(r.model.styled).toEqual([{ ast: 'dup', classes: [], styles: ['fill:#f00'] }]);
  });

  it('a path under a repeated key goes through the first one only', () => {
    const source =
      'json\n{ "d": { "k": 1 }, "d": { "k": 2, "z": 3 } }\nstyle d.z fill:#f00\nstyle d.k fill:#0f0\n';
    const r = parseJson(source);
    expect(codes(r)).toEqual(['JSON_PATH_UNKNOWN/warning']);
    expect(r.model.styled).toEqual([{ ast: 'd.k', classes: [], styles: ['fill:#0f0'] }]);
  });

  it('a top-level key `$` is `["$"]`, not the document', () => {
    const r = parseJson('json\n{ "$": { "a": 1 } }\nstyle ["$"] fill:#f00\nstyle $ stroke:#000\n');
    expect(codes(r)).toEqual([]);
    expect(r.model.styled).toEqual([
      { ast: '["$"]', classes: [], styles: ['fill:#f00'] },
      { ast: '$', classes: [], styles: ['stroke:#000'] },
    ]);
  });

  it.each(['nope', 'fruits[2]', 'fruits[0].name.x', '["nope"]', '$[0]'])(
    'a path that names nothing (%s) is JSON_PATH_UNKNOWN and is ignored',
    (path) => {
      const source = `json\nclassDef hot fill:#f00\nclass fruits,${path} hot\n${BODY}\n`;
      const r = parseJson(source);
      expect(codes(r)).toEqual(['JSON_PATH_UNKNOWN/warning']);
      const d = r.diagnostics.find((x) => x.code === 'JSON_PATH_UNKNOWN')!;
      expect(source.slice(d.range.start, d.range.end)).toBe(path);
      expect(r.model.styled).toEqual([{ ast: 'fruits', classes: ['hot'], styles: [] }]);
    }
  );
});

describe('classDef, class and style (#1525)', () => {
  it('statements work before the body, after it, and in both places', () => {
    const r = parse(
      'classDef hot fill:#fff5ad,stroke:#ca8a04',
      'class fruits[1] hot\nstyle fruits[1] stroke-width:3px'
    );
    expect(codes(r)).toEqual([]);
    expect(r.model.classDefs).toEqual([
      { name: 'hot', styles: ['fill:#fff5ad', 'stroke:#ca8a04'] },
    ]);
    expect(r.model.styled).toEqual([
      { ast: 'fruits[1]', classes: ['hot'], styles: ['stroke-width:3px'] },
    ]);
  });

  it('one classDef defines several classes; a repeat adds styles', () => {
    const r = parse('classDef a,b-2 fill:#fff\nclassDef a stroke:#000');
    expect(r.model.classDefs).toEqual([
      { name: 'a', styles: ['fill:#fff', 'stroke:#000'] },
      { name: 'b-2', styles: ['fill:#fff'] },
    ]);
  });

  it('class takes a list of paths', () => {
    const r = parse('class fruits[0],["first name"] hot\nclass fruits[0] cold');
    expect(r.model.styled).toEqual([
      { ast: 'fruits[0]', classes: ['hot', 'cold'], styles: [] },
      { ast: '["first name"]', classes: ['hot'], styles: [] },
    ]);
  });

  it('a `%%` comment may follow each statement', () => {
    const r = parse(
      'classDef hot fill:#f00 %% hot\nclass fruits hot %% a box\nstyle empty stroke:#000%%x',
      'direction TB %% too'
    );
    expect(codes(r)).toEqual([]);
    expect(r.model.classDefs).toEqual([{ name: 'hot', styles: ['fill:#f00'] }]);
    expect(r.model.styled).toEqual([
      { ast: 'fruits', classes: ['hot'], styles: [] },
      { ast: 'empty', classes: [], styles: ['stroke:#000'] },
    ]);
  });

  it.each([
    ['a classDef with no styles', 'classDef hot', 'expected the styles'],
    ['a class with no name', 'class fruits', 'expected a class name'],
    ['a style with two paths', 'style fruits,empty fill:#f00', 'one path'],
    ['a broken path', 'class fruits[x] hot', 'path'],
    ['an unclosed quoted key', 'class ["a hot', 'path'],
    ['text after the class name', 'class fruits hot cold', 'the end of the line'],
  ])('%s is JSON_PARSE', (_name, statement, message) => {
    const r = parse(statement);
    expect(codes(r)).toEqual(['JSON_PARSE/error']);
    expect(r.diagnostics.find((d) => d.severity === 'error')!.message).toContain(message);
  });
});
