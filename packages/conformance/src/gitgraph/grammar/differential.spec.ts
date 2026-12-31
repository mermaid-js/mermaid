import { describe, expect, it } from 'vitest';
import { detectGitGraph } from '@mermaid-js/diagram-gitgraph/testing';
import { grammarV12 } from '../../grammar-capture.ts';
import { CLICKS, gitGraphGateCorpus } from '../corpus.ts';
import { handWrittenVerdict, referenceVerdict, v12Syntax } from './reference.ts';

/**
 * Grammar differential (R-PARSE-9, DESIGN §13): the reference parser generated from
 * `grammar/gitgraph.ebnf` and the hand-written parser agree on accept/reject and on the AST shape
 * (statement types and source ranges), and the grammar agrees with mermaid\@12 on
 * accept/reject, over the lexer gate's corpus, unclosed directives included (D884).
 */
describe('gitGraph grammar differential', () => {
  it('agrees with the hand-written parser and mermaid@12 over the corpus', async () => {
    const captured = grammarV12('gitgraph');
    const diffs: string[] = [];
    let compared = 0;
    for (const item of await gitGraphGateCorpus()) {
      if (!detectGitGraph(item.source)) continue;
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
    expect(compared).toBeGreaterThan(1000);
    expect(diffs.slice(0, 20)).toEqual([]);
  }, 300_000);

  it('agrees with the hand-written parser over the `click` statements v12 did not have', () => {
    const verdicts = CLICKS.map((c) => ({
      id: c.id,
      ref: referenceVerdict(c.source),
      hand: handWrittenVerdict(c.source),
    }));
    expect(verdicts.map((v) => ({ id: v.id, ...v.ref }))).toEqual(
      verdicts.map((v) => ({ id: v.id, accepted: v.hand.accepted, ast: v.hand.ast }))
    );
    expect(verdicts.filter((v) => v.ref.accepted)).toHaveLength(7);
  });
});
