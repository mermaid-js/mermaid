import { describe, expect, it } from 'vitest';
import { detectEr } from '@mermaid-js/diagram-er/testing';
import { grammarV12 } from '../../grammar-capture.ts';
import { handWrittenVerdict, referenceVerdict, v12Syntax } from './reference.ts';
import { grammarCapture } from './capture.ts';

/**
 * Grammar differential (R-PARSE-9, DESIGN §13): the reference parser generated from
 * `grammar/er.ebnf` and the hand-written parser agree on accept/reject and on the AST shape
 * (statement, entity, attribute and relationship types, nesting and source ranges), and the
 * grammar agrees with mermaid\@12 on accept/reject.
 */
describe('ER grammar differential', () => {
  it('agrees with the hand-written parser and mermaid@12 over the corpus', async () => {
    const captured = grammarV12('er');
    const diffs: string[] = [];
    let compared = 0;
    for (const item of await grammarCapture.corpus()) {
      if (!detectEr(item.source)) continue;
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
      } else if (!hand.semanticError && JSON.stringify(ref.ast) !== JSON.stringify(hand.ast)) {
        diffs.push(
          `${item.id}: AST differs\n  grammar ${JSON.stringify(ref.ast)}\n  parser  ${JSON.stringify(hand.ast)}`
        );
      }
    }
    expect(compared).toBeGreaterThan(700);
    expect(diffs.slice(0, 20)).toEqual([]);
  }, 300_000);
});
