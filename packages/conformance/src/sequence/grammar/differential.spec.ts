import { describe, expect, it } from 'vitest';
import { detectSequence } from '@mermaid-js/diagram-sequence/testing';
import { grammarV12 } from '../../grammar-capture.ts';
import { sequenceGateCorpus } from '../corpus.ts';
import { D875_ACCEPTS, d875Id, isD875 } from '../d875.ts';
import { handWrittenVerdict, referenceVerdict, v12Syntax } from './reference.ts';

/**
 * Grammar differential (R-PARSE-9, DESIGN §13): the reference parser generated from
 * `grammar/sequence.ebnf` and the hand-written parser agree on accept/reject and on the AST
 * shape (statement types, block nesting and source ranges), and the grammar agrees with
 * mermaid\@12 on accept/reject, over the lexer gate's corpus. The sources D875 lists are ones
 * mermaid\@12 (12.4.1) rejects and the grammar accepts, since D875 takes v12's activation
 * shortcut after an arrow ahead of the oracle bump.
 */
describe('sequence grammar differential', () => {
  it('agrees with the hand-written parser and mermaid@12 over the corpus', async () => {
    const captured = grammarV12('sequence');
    const diffs: string[] = [];
    const d875 = new Set<string>();
    let compared = 0;
    for (const item of await sequenceGateCorpus()) {
      if (!detectSequence(item.source)) continue;
      compared++;
      const ref = referenceVerdict(item.source);
      const hand = handWrittenVerdict(item.source);
      const v12 = captured.parse(item);
      if (isD875(item.id) && v12Syntax(v12) === false && ref.accepted) {
        d875.add(d875Id(item.id));
      } else if (v12Syntax(v12) === !ref.accepted) {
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
    expect(compared).toBeGreaterThan(800);
    expect(diffs).toEqual([]);
    // Each listed source still differs, so the list cannot go stale.
    expect([...d875].sort()).toEqual([...D875_ACCEPTS].sort());
  }, 300_000);
});
