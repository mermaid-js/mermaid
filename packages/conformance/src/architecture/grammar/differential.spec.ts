import { describe, expect, it } from 'vitest';
import { detectArchitecture } from '@mermaid-js/diagram-architecture';
import { grammarV12 } from '../../grammar-capture.ts';
import { architectureGateCorpus } from '../corpus.ts';
import { EXCLUDED, handWrittenVerdict, referenceVerdict, v12Syntax } from './reference.ts';
import { grammarCapture } from './capture.ts';

/**
 * Grammar differential (R-PARSE-9, DESIGN §13): the reference parser generated from
 * `grammar/architecture.ebnf` and the hand-written parser agree on accept/reject and on the AST
 * shape (statement types and source ranges), and the
 * grammar agrees with mermaid\@12 on accept/reject, over the lexer gate's corpus. The parity
 * exclusions are left out: core rejects them (`UNCLOSED_DIRECTIVE`) before the grammar applies.
 */
describe('architecture grammar differential', () => {
  it('agrees with the hand-written parser and mermaid@12 over the corpus', async () => {
    const captured = grammarV12('architecture', grammarCapture.v12);
    const diffs: string[] = [];
    let compared = 0;
    for (const item of await architectureGateCorpus()) {
      if (EXCLUDED.some((p) => item.id.startsWith(p)) || !detectArchitecture(item.source)) continue;
      compared++;
      const ref = referenceVerdict(item.source);
      const hand = handWrittenVerdict(item.source);
      const v12 = captured.verdict(item, 'v12Header');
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
