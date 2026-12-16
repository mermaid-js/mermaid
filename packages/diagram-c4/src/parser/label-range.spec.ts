/**
 * Label ranges (D944): the span of the text each element draws as its label, as the user would
 * retype it. An alias is a name other statements refer to, so it is never the label.
 */
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { parseC4 } from './index.ts';

const src = [
  'C4Context',
  '  Enterprise_Boundary(b0, "Bank") {',
  '    Person(customer, "Banking Customer", "A customer of the bank.")',
  '    System(md, "`**Internet** Banking`")',
  '    System(bare, Bare label , "desc")',
  '    System(ticks, `x`)',
  '    System(none)',
  '    SystemDb(named, "", "d", $label=" Named ")',
  '    Boundary(b1, " Inner ", "boundary") {',
  '      SystemQueue(q, "Queue")',
  '    }',
  '  }',
  '  Rel(customer, md, "Uses")',
  '  BiRel(md, bare, "Old", $label="Named rel")',
  '  RelIndex(1, customer, bare, "Indexed")',
  '  UpdateElementStyle(customer, $fontColor="red")',
].join('\n');

const { ast, diagnostics } = parseC4(src);
const labels = new Map<string, string | undefined>();
const walk = (n: AstNode) => {
  labels.set(n.id, n.labelRange && src.slice(n.labelRange.start, n.labelRange.end));
  for (const c of n.children ?? []) walk(c);
};
ast.children.forEach(walk);

describe('C4 label ranges (D944)', () => {
  it('parses cleanly', () => expect(diagnostics).toEqual([]));

  it.each([
    ['boundary:b0', 'Bank'],
    ['element:customer', 'Banking Customer'],
    ['element:md', '**Internet** Banking'],
    ['element:bare', 'Bare label'],
    // Bare backticks are drawn, but are delimiters to retyping as in a markdown string.
    ['element:ticks', 'x'],
    ['element:named', 'Named'],
    ['boundary:b1', 'Inner'],
    ['element:q', 'Queue'],
    ['rel:customer->md', 'Uses'],
    ['rel:md->bare', 'Named rel'],
    ['rel:customer->bare', 'Indexed'],
  ])('%s draws %j', (id, label) => expect(labels.get(id)).toBe(label));

  it.each([
    ['element:none', 'no label argument'],
    ['style:1', 'a style statement draws nothing'],
  ])('%s has none (%s)', (id) => {
    expect(labels.has(id)).toBe(true);
    expect(labels.get(id)).toBeUndefined();
  });
});
