import { describe, expect, it } from 'vitest';
import { grammarV12, sentenceItem } from '../../grammar-capture.ts';
import { checkSentences, v12Differs } from '../../grammar-sentences.ts';
import type { FlowSnapshot } from '../v12.ts';
import { bridgeFlowchartV12, flowchartV13Snapshot, parseFlowchartForParity } from '../v13.ts';
import { grammarCapture, REGRESSIONS } from './capture.ts';
import { handWrittenVerdict, referenceVerdict, v12Syntax } from './reference.ts';

/**
 * Grammar differential over generated sentences (R-PARSE-9): random derivations of
 * `grammar/flowchart.ebnf`, weighted by how often the corpus uses each rule, with token texts
 * drawn from the corpus (`capture.ts`). The hand-written parser must agree with the reference
 * parser on accept/reject and AST shape, and mermaid@12, as captured, on accept/reject, with
 * 12.3.0's LINK_ID rule in its lexer (D621).
 */
describe('flowchart grammar differential (generated sentences)', () => {
  const v12 = grammarV12('flowchart', grammarCapture.v12);

  it.each(REGRESSIONS)('agrees on %s', (_id, text) => {
    const ref = referenceVerdict(text);
    const hand = handWrittenVerdict(text);
    expect(hand.accepted).toBe(ref.accepted);
    if (!hand.semanticError) expect(hand.ast).toEqual(ref.ast);
    const item = sentenceItem(text);
    const parsed = v12.parse(item);
    const syntax = v12Syntax(parsed);
    if (syntax !== undefined) expect(syntax).toBe(ref.accepted);
    // Where v12 accepted, the model matches too.
    if (parsed.accepted) {
      expect(flowchartV13Snapshot(parseFlowchartForParity(text))).toEqual(
        bridgeFlowchartV12(v12.ask(item, 'model') as FlowSnapshot, text)
      );
    }
  });

  it('agrees on generated sentences', async () => {
    const verdict = (text: string) => v12.verdict(sentenceItem(text), 'd621');
    for (const run of await grammarCapture.sentences())
      await checkSentences({ ...run, v12: v12Differs(verdict, v12Syntax) });
  }, 600_000);
});
