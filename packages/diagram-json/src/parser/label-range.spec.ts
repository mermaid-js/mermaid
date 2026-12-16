/**
 * Label ranges (D944): a row draws its scalar value, so a scalar's label is the value as the user
 * would retype it: no quotes, no block-scalar header, no blanks at either end. Keys are names
 * (`class`, `style` and fold paths refer to values by them), objects and arrays draw no text of
 * their own, and an alias names its anchor: none of them has a label.
 */
import { describe, expect, it } from 'vitest';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { parseJson, parseYamlDiagram } from './index.ts';

/** `id → label text`, `-` for a node without a label. */
function labels(parse: typeof parseJson, src: string): Record<string, string> {
  const r = parse(src);
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  const out: Record<string, string> = {};
  const walk = (n: AstNode) => {
    out[n.id] = n.labelRange ? src.slice(n.labelRange.start, n.labelRange.end) : '-';
    for (const c of n.children ?? []) walk(c);
  };
  for (const c of r.ast.children) walk(c);
  return out;
}

describe('json label ranges (D944)', () => {
  it('gives every scalar its value and nothing else a label', () => {
    const src = `json
{
  "name": " Mermaid ",
  "n": 1.5e3,
  "ok": true,
  "none": null,
  "empty": "",
  "tick": "\`x\`",
  "list": ["a", {"b": false}]
}
class list[0] hot
`;
    expect(labels(parseJson, src)).toEqual({
      header: '-',
      $: '-',
      'key:name': '-',
      name: 'Mermaid',
      'key:n': '-',
      n: '1.5e3',
      'key:ok': '-',
      ok: 'true',
      'key:none': '-',
      none: 'null',
      'key:empty': '-',
      empty: '-',
      'key:tick': '-',
      tick: 'x', // the label is inside the backticks, as everywhere
      'key:list': '-',
      list: '-',
      'list[0]': 'a',
      'list[1]': '-',
      'key:list[1].b': '-',
      'list[1].b': 'false',
      'class:1': '-',
    });
  });
});

describe('yaml label ranges (D944)', () => {
  it('gives every scalar its value, in each style, and nothing else a label', () => {
    const src = `yaml
plain:   some words   # comment
single: 'it''s'
double: " spaced "
anchored: &a hello
ref: *a
empty:
list:
  - one
  - [x, 'y']
block: |
  line one
  line two
`;
    expect(labels(parseYamlDiagram, src)).toEqual({
      header: '-',
      $: '-',
      'key:plain': '-',
      plain: 'some words',
      'key:single': '-',
      single: "it''s",
      'key:double': '-',
      double: 'spaced',
      'key:anchored': '-',
      anchored: 'hello',
      'key:ref': '-',
      ref: '-',
      'key:empty': '-',
      empty: '-',
      'key:list': '-',
      list: '-',
      'list[0]': 'one',
      'list[1]': '-',
      'list[1][0]': 'x',
      'list[1][1]': 'y',
      'key:block': '-',
      block: 'line one\n  line two',
    });
  });
});
