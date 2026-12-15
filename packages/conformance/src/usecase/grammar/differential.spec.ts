import { describe, expect, it } from 'vitest';
import { detectUsecase } from '@mermaid-js/diagram-usecase/testing';
import { grammarV12 } from '../../grammar-capture.ts';
import { usecaseGateCorpus } from '../corpus.ts';
import { EXCLUDED, handWrittenVerdict, referenceVerdict, v12Syntax } from './reference.ts';

/**
 * Grammar differential (R-PARSE-9, DESIGN §13): the reference parser generated from
 * `grammar/usecase.ebnf` and the hand-written parser agree on accept/reject and on the AST
 * shape (statement types and source ranges, and the elements of each relation and boundary),
 * and the grammar agrees with mermaid\@12 on accept/reject, over the lexer gate's corpus. The
 * parity exclusion is left out ({@link EXCLUDED}): core reads its `%%{` as closed by a later
 * directive. The unclosed directives are compared (D884).
 */
describe('usecase grammar differential', () => {
  it('agrees with the hand-written parser and mermaid@12 over the corpus', async () => {
    const captured = grammarV12('usecase');
    const diffs: string[] = [];
    let compared = 0;
    for (const item of await usecaseGateCorpus()) {
      if (item.id === EXCLUDED || !detectUsecase(item.source)) continue;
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
    expect(compared).toBeGreaterThan(1500);
    expect(diffs.slice(0, 20)).toEqual([]);
  }, 600_000);
});
