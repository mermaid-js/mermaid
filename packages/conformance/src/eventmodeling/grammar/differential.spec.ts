import { describe, expect, it } from 'vitest';
import { detectEventModeling } from '@mermaid-js/diagram-eventmodeling/testing';
import { grammarV12 } from '../../grammar-capture.ts';
import { eventModelingGateCorpus } from '../corpus.ts';
import { D8653_OUTCOMES } from '../pr8653.ts';
import { EXCLUDED, handWrittenVerdict, referenceVerdict, v12Syntax } from './reference.ts';

/**
 * Grammar differential (R-PARSE-9, DESIGN §13): the reference parser generated from
 * `grammar/eventmodeling.ebnf` and the hand-written parser agree on accept/reject and on the AST
 * shape (statement types and source ranges, and the sources of each frame), and the
 * grammar agrees with mermaid\@12 on accept/reject, over the lexer gate's corpus, unclosed
 * directives included (D884). `EXCLUDED` of `reference.ts` is left out. The verdicts #8653
 * changes, taken ahead of the oracle bump, are left out of the mermaid\@12 comparison; each
 * must still differ.
 */
describe('eventmodeling grammar differential', () => {
  it('agrees with the hand-written parser and mermaid@12 over the corpus', async () => {
    const captured = grammarV12('eventmodeling');
    const diffs: string[] = [];
    const pr8653 = new Set<string>();
    let compared = 0;
    for (const item of await eventModelingGateCorpus()) {
      if (EXCLUDED.some((p) => item.id.startsWith(p)) || !detectEventModeling(item.source))
        continue;
      compared++;
      const ref = referenceVerdict(item.source);
      const hand = handWrittenVerdict(item.source);
      const v12 = captured.parse(item);
      if (D8653_OUTCOMES.has(item.id) && v12Syntax(v12) === !ref.accepted) {
        pr8653.add(item.id);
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
    expect(compared).toBeGreaterThan(550);
    expect(diffs.slice(0, 20)).toEqual([]);
    expect([...pr8653].sort()).toEqual([...D8653_OUTCOMES].sort());
  }, 300_000);
});
