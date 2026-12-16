/**
 * c4-beta label ranges (D944): an element's quoted name and a relation's first string are its
 * label; the element id is a name relations refer to.
 */
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { parseC4Beta } from './parser.ts';

const src = [
  'c4-beta container',
  'person a "Customer" "desc" :::t',
  'softwareSystem b \'`**Bank**`\' "d" {',
  '  container c " Inner " "d" "Java"',
  '}',
  'a --> b : "Uses" "HTTPS"',
  "b --> c : 'Calls'",
  'a --> c',
].join('\n');

const { ast, diagnostics } = parseC4Beta(src);
const labels = new Map<string, string | undefined>();
const walk = (n: AstNode) => {
  labels.set(n.id, n.labelRange && src.slice(n.labelRange.start, n.labelRange.end));
  for (const c of n.children ?? []) walk(c);
};
ast.children.forEach(walk);

describe('c4-beta label ranges (D944)', () => {
  it('parses cleanly', () => expect(diagnostics).toEqual([]));

  it.each([
    ['element:a', 'Customer'],
    ['element:b', '**Bank**'],
    ['element:c', 'Inner'],
    ['rel:a->b', 'Uses'],
    ['rel:b->c', 'Calls'],
  ])('%s draws %j', (id, label) => expect(labels.get(id)).toBe(label));

  it.each([
    ['rel:a->c', 'no label'],
    ['header', 'the header'],
  ])('%s has none (%s)', (id) => {
    expect(labels.has(id)).toBe(true);
    expect(labels.get(id)).toBeUndefined();
  });
});
