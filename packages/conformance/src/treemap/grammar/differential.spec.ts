import { describe, expect, it } from 'vitest';
import { detectTreemap } from '@mermaid-js/diagram-treemap/testing';
import { grammarV12 } from '../../grammar-capture.ts';
import { treemapGateCorpus } from '../corpus.ts';
import { handWrittenVerdict, referenceVerdict, v12Syntax } from './reference.ts';

/**
 * Grammar differential (R-PARSE-9, DESIGN §13): the reference parser generated from
 * `grammar/treemap.ebnf` and the hand-written parser agree on accept/reject and on the AST shape
 * (statement types and source ranges, rows in source order), and the grammar agrees
 * with mermaid\@12 on accept/reject, over the lexer gate's corpus. Nothing is left
 * out ({@link EXCLUDED}): unclosed directives are compared too (D884).
 */
const EXCLUDED: readonly string[] = [];

describe('treemap grammar differential', () => {
  it('agrees with the hand-written parser and mermaid@12 over the corpus', async () => {
    const captured = grammarV12('treemap');
    const diffs: string[] = [];
    let compared = 0;
    for (const item of await treemapGateCorpus()) {
      if (EXCLUDED.some((p) => item.id.startsWith(p)) || !detectTreemap(item.source)) continue;
      compared++;
      const ref = referenceVerdict(item.source);
      const hand = handWrittenVerdict(item.source);
      const v12 = captured.parse(item);
      if (v12Syntax(v12) === !ref.accepted) {
        diffs.push(
          `${item.id}: grammar ${ref.accepted ? 'accepts' : 'rejects'}, mermaid@12 ${ref.accepted ? 'rejects' : 'accepts'}`
        );
      }
      if (ref.accepted !== hand.accepted) {
        diffs.push(
          `${item.id}: grammar ${ref.accepted ? 'accepts' : 'rejects'}, parser ${hand.accepted ? 'accepts' : 'rejects'}`
        );
      } else if (JSON.stringify(ref.ast) !== JSON.stringify(hand.ast)) {
        diffs.push(
          `${item.id}: AST differs\n  grammar ${JSON.stringify(ref.ast)}\n  parser  ${JSON.stringify(hand.ast)}`
        );
      }
    }
    expect(compared).toBeGreaterThan(700);
    expect(diffs.slice(0, 20)).toEqual([]);
  }, 300_000);
});
