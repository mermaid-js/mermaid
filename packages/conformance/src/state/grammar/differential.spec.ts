import { describe, expect, it } from 'vitest';
import { detectState } from '@mermaid-js/diagram-state/testing';
import { grammarV12 } from '../../grammar-capture.ts';
import { stateCorpus } from './corpus.ts';
import { handWrittenVerdict, v12Syntax, referenceVerdict } from './reference.ts';

/**
 * Grammar differential (R-PARSE-9, DESIGN §13): the reference parser generated from
 * `grammar/state.ebnf` and the hand-written parser agree on accept/reject and on the AST
 * shape (statement, node and link types, nesting and source ranges).
 */
describe('state grammar differential', () => {
  it('agrees with the hand-written parser and mermaid v12 over the corpus', async () => {
    const captured = grammarV12('state');
    const diffs: string[] = [];
    let compared = 0;
    for (const item of await stateCorpus()) {
      if (!detectState(item.source)) continue;
      compared++;
      const ref = referenceVerdict(item.source);
      const hand = handWrittenVerdict(item.source);
      const v12 = captured.parse(item);
      if (v12Syntax(v12) === !ref.accepted) {
        diffs.push(
          `${item.id}: grammar ${ref.accepted ? 'accepts' : 'rejects'}, mermaid v12 ${ref.accepted ? 'rejects' : 'accepts'}`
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
    expect(compared).toBeGreaterThan(250);
    expect(diffs).toEqual([]);
  }, 300_000);
});
