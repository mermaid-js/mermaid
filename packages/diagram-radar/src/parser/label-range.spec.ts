/**
 * Label ranges (D944): axis and curve `["label"]`s and the title's text. An axis drawn with its
 * name has none (entries refer to it); a curve drawn with its name has it, as nothing does.
 */
import { describe, expect, it } from 'vitest';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { parseRadar } from './index.ts';

/** Each AST node's id and the text its `labelRange` spans (`undefined` for none). */
function labels(src: string): [string, string | undefined][] {
  const out: [string, string | undefined][] = [];
  const walk = (n: AstNode) => {
    const r = n.labelRange;
    out.push([n.id, r && src.slice(r.start, r.end)]);
    for (const c of n.children ?? []) walk(c);
  };
  for (const c of parseRadar(src).ast.children) walk(c);
  return out;
}

describe('radar label ranges (D944)', () => {
  it('spans labels, curve names and the title; axis names, entries and options have none', () => {
    const src =
      'radar-beta\n  title  My Radar \n  accTitle: A\n  axis A["Speed"], B\n  curve c{1,2}\n' +
      '  curve d["`Dee`"]{A: 1, B: 2}\n  ticks 3\n';
    expect(labels(src)).toEqual([
      ['radar', undefined],
      ['title', 'My Radar'],
      ['accTitle', undefined],
      ['axis:A', 'Speed'],
      ['axis:B', undefined],
      ['curve:c', 'c'],
      ['curve:c#0', undefined],
      ['curve:c#1', undefined],
      ['curve:d', 'Dee'],
      ['curve:d>A', undefined],
      ['curve:d>B', undefined],
      ['opt:ticks', undefined],
    ]);
  });
});
