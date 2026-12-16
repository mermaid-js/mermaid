/**
 * Label ranges (D944): a section's and a task's name are drawn and referred to nowhere else, so
 * each is its node's label. An actor is a name every task refers to, and has none.
 */
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { parseJourney } from './parser.ts';

const SRC = [
  'journey',
  '  title My working day',
  '  section Go to work  ',
  '    Make tea: 5: Me',
  '    "Go upstairs" : 3: Me, Cat',
  '  section `Go home`',
  '    Sit down:5',
  '  section  ',
  '',
].join('\n');

function labels(src: string): [string, string | undefined][] {
  const out: [string, string | undefined][] = [];
  const walk = (n: AstNode) => {
    out.push([n.id, n.labelRange && src.slice(n.labelRange.start, n.labelRange.end)]);
    for (const c of n.children ?? []) walk(c);
  };
  for (const n of parseJourney(src).ast.children) walk(n);
  return out;
}

describe('journey label ranges (D944)', () => {
  it('gives sections and tasks their labels, actors and statements none', () => {
    expect(labels(SRC)).toEqual([
      ['st:1', undefined],
      ['st:2', undefined],
      ['s:Go to work  ', 'Go to work'],
      ['t:1', 'Make tea'],
      ['a:Me', undefined],
      ['t:2', 'Go upstairs'],
      ['a:Me@2', undefined],
      ['a:Cat', undefined],
      ['s:`Go home`', 'Go home'],
      ['t:3', 'Sit down'],
      ['s: ', undefined],
    ]);
  });
});
