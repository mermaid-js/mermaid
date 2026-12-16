/**
 * Label ranges (D944): a link's label, a note, an annotation's text and the title give the span
 * to retype, without quotes, backticks, `;`, `+'…'` or blanks. Anchors, components, pipelines
 * and (de)accelerators draw names that links, `evolve`, `pipeline` and each other refer to, so
 * they have none; nor do the size, the stages, `evolve` and the annotations box, which draw no
 * text of their own.
 */
import { describe, expect, it } from 'vitest';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { parseWardley } from './parser.ts';

const SRC = `wardley-beta
title  Tea Shop
accTitle: Accessible
size [1100, 800]
evolution Genesis -> Custom -> Product -> Commodity
anchor Business [0.95, 0.63]
component "Cup of Tea" [0.79, 0.61] label [19, -4]
component Kettle [0.43, 0.35]
Business -> "Cup of Tea"
Business -> Kettle; limited by
Kettle +' flows here '> Business
pipeline Kettle {
  component Electric [0.6]
}
evolve Kettle 0.62
note "Standardising power" [0.30, 0.49]
note '\`plain\`' [0.2, 0.3]
note "\`**md**\`" [0.1, 0.2]
annotations [0.97, 0.03]
annotation 1, [0.48, 0.85] " Power "
accelerator Kettle [0.5, 0.5]
`;

/** `id → label text`, `-` for a node without a label. */
function labels(src: string): Record<string, string> {
  const r = parseWardley(src);
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  const out: Record<string, string> = {};
  const walk = (n: AstNode) => {
    out[n.id] = n.labelRange ? src.slice(n.labelRange.start, n.labelRange.end) : '-';
    for (const c of n.children ?? []) walk(c);
  };
  for (const c of r.ast.children) walk(c);
  return out;
}

describe('wardley label ranges (D944)', () => {
  it('gives the label of every labelled element and none for names', () => {
    expect(labels(SRC)).toEqual({
      wardley: '-',
      title: 'Tea Shop',
      accTitle: '-',
      size: '-',
      evolution: '-',
      'node:Business': '-',
      'node:Cup of Tea': '-',
      'node:Kettle': '-',
      'link:Business->Cup of Tea': '-',
      'link:Business->Kettle': 'limited by',
      'link:Kettle->Business': 'flows here',
      'pipeline:Kettle': '-',
      'node:Kettle_Electric': '-',
      'evolve:Kettle': '-',
      'note:1': 'Standardising power',
      'note:2': 'plain', // the label is inside the backticks, as everywhere
      'note:3': '**md**',
      annotations: '-',
      'annotation:1': 'Power',
      'accelerator:Kettle': '-',
    });
  });

  it('gives an empty label none', () => {
    expect(labels('wardley-beta\nnote "" [0.1, 0.2]\nA -> B; \n')['note:1']).toBe('-');
  });
});
