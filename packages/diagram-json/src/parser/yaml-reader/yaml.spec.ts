/**
 * Base YAML subset and tree-mode tests for `parseYamlDocument` (js-yaml JSON schema parity,
 * tree ranges, error recovery, prototype protection, and depth limits).
 */
import { describe, expect, it } from 'vitest';
import { LineIndex } from '@mermaid-js/core/parser-kit';
import { MAX_YAML_DEPTH, isYamlMap, parseYamlDocument } from './index.ts';
import type { YamlNode } from './index.ts';

const AGREES_WITH_JS_YAML: [string, unknown][] = [
  ['{\n shape: rounded \n}', { shape: 'rounded' }],
  ['{\nshape: rounded , label: "DD"\n}', { shape: 'rounded', label: 'DD' }],
  ['{\n label: "This is }", other: "clock"\n}', { label: 'This is }', other: 'clock' }],
  [
    '{\n animate: true, animation: fast, w: 100, h: 50.5, x: null, y: ~\n}',
    { animate: true, animation: 'fast', w: 100, h: 50.5, x: null, y: null },
  ],
  ['{\n a: [1, 2, three], b: {c: d, e: [f]}\n}', { a: [1, 2, 'three'], b: { c: 'd', e: ['f'] } }],
  ['\n        shape: circle\n        other: "clock"\n     \n', { shape: 'circle', other: 'clock' }],
  [
    'title: Hello world\nconfig:\n  theme: classic-dark\n  flowchart:\n    curve: linear\n    htmlLabels: false\n',
    {
      title: 'Hello world',
      config: { theme: 'classic-dark', flowchart: { curve: 'linear', htmlLabels: false } },
    },
  ],
  [
    'list:\n  - a\n  - b: 1\n    c: 2\n  - [x, y]\nempty:\n',
    { list: ['a', { b: 1, c: 2 }, ['x', 'y']], empty: null },
  ],
  [
    'a: 0x1f\nb: -12\nc: 1e3\nd: .5\ne: "12"\nf: True\ng: FALSE\nh: Null\n',
    { a: 31, b: -12, c: 1000, d: 0.5, e: '12', f: true, g: false, h: null },
  ],
  ['title: |\n   multi-line string\n   ---\n', { title: 'multi-line string\n---\n' }],
  ['a: "esc \\u00e9 \\t \\"q\\""\nb: \'it\'\'s\'\n', { a: 'esc é \t "q"', b: "it's" }],
  ['a:\r\n  b: 1\r\n  c: "x"\r\n', { a: { b: 1, c: 'x' } }],
  ['k: -.inf\nm: 0o17\nn: +12\no: 1.5e-3\n', { k: -Infinity, m: 15, n: 12, o: 0.0015 }],
  ['# only a comment\n', null],
  ['', null],
  ['just a scalar', 'just a scalar'],
];

const REJECTED: [src: string, at: string][] = [
  ['!!!', '!!!'],
  ['a: 1\na: 2', 'a: 2'],
  ['a: *x', '*x'],
  ['a: &x 1', '&x'],
  ['a: @x', '@x'],
  ['  a: 1\n b: 2', 'b: 2'],
  ['a:\n\tb: 1', '\tb'],
  ['{ a: 1', '{ a'],
  ['a: [1, 2', '[1'],
  ['a: "x', '"x'],
  ["a: 'x", "'x"],
  ['a: 1\n  b: 2', 'b: 2'],
  ['{a: 1}} x', '} x'],
];

function spans(src: string, node: YamlNode | undefined, path = '$'): Record<string, string> {
  const out: Record<string, string> = {};
  if (!node) return out;
  out[path] = src.slice(node.range.start, node.range.end);
  if (node.kind === 'map') {
    for (const pair of node.pairs) {
      const p = `${path}.${pair.key}`;
      out[`${p}#key`] = src.slice(pair.keyRange.start, pair.keyRange.end);
      Object.assign(out, spans(src, pair.value, p));
    }
  } else if (node.kind === 'seq') {
    node.items.forEach((item, i) => Object.assign(out, spans(src, item, `${path}[${i}]`)));
  }
  return out;
}

describe('parseYamlDocument', () => {
  it.each(AGREES_WITH_JS_YAML)('agrees with js-yaml on %j', (src, expected) => {
    const r = parseYamlDocument(src);
    expect(r.diagnostics).toEqual([]);
    expect(r.value).toEqual(expected);
    expect(isYamlMap(r.value)).toBe(
      typeof expected === 'object' && expected !== null && !Array.isArray(expected)
    );
  });

  it.each(REJECTED)('rejects %j at the offending text', (src, at) => {
    const r = parseYamlDocument(src);
    expect(r.value).toBeNull();
    expect(r.diagnostics).toHaveLength(1);
    const [d] = r.diagnostics;
    expect(d?.severity).toBe('error');
    expect(d?.range.start).toBe(src.indexOf(at));
  });

  it('tracks tree ranges, quoted styles, and recovery without anchors', () => {
    const src = [
      'title: ok',
      'bad: *alias',
      'config:',
      '  theme: classic-dark',
      '  nope',
      '  look: handDrawn',
      '',
    ].join('\n');
    const r = parseYamlDocument(src, { tree: true });
    expect(r.value).toEqual({ title: 'ok', config: { theme: 'classic-dark', look: 'handDrawn' } });
    expect(
      r.diagnostics.map((d) => {
        const p = new LineIndex(src).position(d.range.start);
        return `${p.line + 1}:${p.column + 1}`;
      })
    ).toEqual(['2:6', '5:3']);
    expect(spans(src, r.root ?? undefined)).toMatchObject({
      '$.title': 'ok',
      '$.bad#key': 'bad',
      '$.config.theme': 'classic-dark',
      '$.config.look': 'handDrawn',
    });
  });

  it('protects against prototype keys and enforces MAX_YAML_DEPTH', () => {
    const proto = '__proto__:\n  polluted: true\nb: {constructor: 1, c: 2}\n';
    const r = parseYamlDocument(proto, { tree: true });
    expect(r.value).toEqual({ b: { c: 2 } });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(r.diagnostics.map((d) => d.code)).toEqual(['YAML_UNSAFE_KEY', 'YAML_UNSAFE_KEY']);

    const deep = 'a: ' + '['.repeat(MAX_YAML_DEPTH + 1) + ']'.repeat(MAX_YAML_DEPTH + 1);
    expect(parseYamlDocument(deep).diagnostics.map((d) => d.code)).toEqual(['YAML_TOO_DEEP']);
  });
});
