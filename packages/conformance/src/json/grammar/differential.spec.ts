import { describe, expect, it } from 'vitest';
import { jsonCorpus } from '../corpus.ts';
import { handWrittenVerdict, referenceVerdict } from './reference.ts';

/**
 * Grammar differential (R-PARSE-9, DESIGN §13): the reference parser generated from
 * `grammar/json.ebnf` and the hand-written parser agree on accept/reject and on the AST shape
 * (node types and source ranges, the values nested) over the corpus. v12 has no JSON diagram
 * (D793), so there is no third verdict.
 */
describe('json grammar differential', () => {
  it('agrees with the hand-written parser over the corpus', async () => {
    const diffs: string[] = [];
    let accepted = 0;
    for (const item of await jsonCorpus()) {
      const ref = referenceVerdict(item.source);
      const hand = handWrittenVerdict(item.source);
      if (ref.accepted) accepted++;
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
    expect(accepted).toBeGreaterThan(0);
    expect(diffs.slice(0, 20)).toEqual([]);
  });
});
