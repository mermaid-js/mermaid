import { describe, expect, it } from 'vitest';
import { detectXyChart } from '@mermaid-js/diagram-xychart/testing';
import { grammarV12 } from '../../grammar-capture.ts';
import { xyChartGateCorpus } from '../corpus.ts';
import { handWrittenVerdict, referenceVerdict, v12Syntax } from './reference.ts';

/**
 * Grammar differential (R-PARSE-9, DESIGN §13): the reference parser generated from
 * `grammar/xychart.ebnf` and the hand-written parser agree on accept/reject and on the AST
 * shape (statement types, the axis end label and source ranges), and the grammar agrees with
 * mermaid\@12 on accept/reject, over the lexer gate's corpus. A source whose only error is having no
 * plot (v12 found it at render, not in its grammar) is compared on accept/reject only. Nothing is
 * left out: both sides lex the text v12's preprocessing left (an unclosed `%%{` cut as v12 cut
 * it, D884).
 */
describe('xychart grammar differential', () => {
  it('agrees with the hand-written parser and mermaid@12 over the corpus', async () => {
    const captured = grammarV12('xychart');
    const diffs: string[] = [];
    let compared = 0;
    for (const item of await xyChartGateCorpus()) {
      if (!detectXyChart(item.source)) continue;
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
      } else if (!hand.semanticError && JSON.stringify(ref.ast) !== JSON.stringify(hand.ast)) {
        diffs.push(
          `${item.id}: AST differs\n  grammar ${JSON.stringify(ref.ast)}\n  parser  ${JSON.stringify(hand.ast)}`
        );
      }
    }
    expect(compared).toBeGreaterThan(1400);
    expect(diffs.slice(0, 20)).toEqual([]);
  }, 300_000);

  it.each([
    'xychart\n bar [1]\n errorbar: [1]',
    'xychart\n bar [5, 6] errorbar: [1, 2 --> 9];line [1]',
    'xychart\n errorbar: [1]\n bar [1]',
    'xychart\n bar [1]\n errorbar: [1, 2]',
    'xychart\n bar [1]\n errorbar: [-1]',
    'xychart\n bar [1]\n errorbar: [1]\n errorbar: [1]',
  ])('agrees on %j, where only the grammar is checked', (source) => {
    const ref = referenceVerdict(source);
    const hand = handWrittenVerdict(source);
    expect(ref.accepted).toBe(true);
    expect(hand.accepted).toBe(true);
    if (!hand.semanticError) expect(hand.ast).toEqual(ref.ast);
  });
});
