import { describe, expect, it } from 'vitest';
import { detectKanban } from '@mermaid-js/diagram-kanban/testing';
import { grammarV12 } from '../../grammar-capture.ts';
import { kanbanGateCorpus } from '../corpus.ts';
import { handWrittenVerdict, referenceVerdict, v12Syntax } from './reference.ts';
import { grammarCapture } from './capture.ts';

/**
 * Grammar differential (R-PARSE-9, DESIGN §13): the reference parser generated from
 * `grammar/kanban.ebnf` and the hand-written parser agree on accept/reject and on the AST
 * shape (statement types and source ranges), and the grammar agrees with mermaid\@12 on
 * accept/reject, over the lexer gate's corpus and the parser cases. v12, which read an acc
 * statement as an item (D742), parses each source with them as placeholder items.
 */
describe('kanban grammar differential', () => {
  it('agrees with the hand-written parser and mermaid@12 over the corpus', async () => {
    const captured = grammarV12('kanban', grammarCapture.v12);
    const diffs: string[] = [];
    let compared = 0;
    for (const item of await kanbanGateCorpus()) {
      if (!detectKanban(item.source)) continue;
      compared++;
      const ref = referenceVerdict(item.source);
      const hand = handWrittenVerdict(item.source);
      // D742: v12 reads each acc statement as a placeholder item (`acc-divergence.ts`).
      const v12 = captured.verdict(item, 'placeholders');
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
});
