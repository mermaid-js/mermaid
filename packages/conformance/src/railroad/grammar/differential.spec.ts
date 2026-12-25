import { describe, expect, it } from 'vitest';
import { grammarV12 } from '../../grammar-capture.ts';
import { notationOf, railroadGateCorpus } from '../corpus.ts';
import { d952Explains, grammarCapture } from './capture.ts';
import { NOTATIONS } from './railroad-grammar.ts';
import { handWrittenVerdict, referenceVerdict, v12Syntax } from './reference.ts';

/**
 * Grammar differential (R-PARSE-9, DESIGN §13), per notation: the reference parser generated
 * from the notation's grammar file and its hand-written parser agree on accept/reject and on the
 * AST shape (statement types and source ranges), and the grammar agrees with mermaid\@12 on
 * accept/reject, over the lexer gates' corpus routed to the notation, unclosed directives
 * included (D884). The grammar may accept what v12 rejected only where v12 accepts the text
 * with each `title` after the first `=` read as a name, as the grammar reads it (D967).
 */
describe.each(NOTATIONS)('railroad grammar differential (%s)', (notation) => {
  it('agrees with the hand-written parser and mermaid@12 over the corpus', async () => {
    const captured = grammarV12('railroad', grammarCapture.v12);
    const diffs: string[] = [];
    let compared = 0;
    for (const item of await railroadGateCorpus()) {
      if (notationOf(item.source) !== notation) continue;
      compared++;
      const ref = referenceVerdict(notation, item.source);
      const hand = handWrittenVerdict(notation, item.source);
      const v12 = captured.parse(item);
      const d952 = ref.accepted && d952Explains(item, (i) => captured.verdict(i, 'titleAsName'));
      if (v12Syntax(v12) === !ref.accepted && !d952) {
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
    expect(compared).toBeGreaterThan(150);
    expect(diffs.slice(0, 20)).toEqual([]);
  }, 300_000);
});
