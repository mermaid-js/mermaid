import { describe, expect, it } from 'vitest';
import { LEXICAL_ERROR } from '../../jison/oracle.ts';
import { capturedJisonLexer } from '../../capture/lexers.ts';
import { asV12Orientation, orientationAsText, xyChartGateCorpus } from '../corpus.ts';
import { asJison, grammarTokens } from './xychart-grammar.ts';

/**
 * Lexer modes first (parser-method.md §2): the `@lexer` section of `grammar/xychart.ebnf` emits
 * exactly mermaid\@12's jison token stream (names and images, unnormalised) on the text v12's
 * lexer received, over the lexer gate's corpus. A source with `vertical` or `horizontal` outside the header
 * ({@link orientationAsText}, #8529) must differ from it, and is compared with those words as
 * v12 split them ({@link asV12Orientation}).
 */
describe('xychart grammar lexer', () => {
  it('builds the lexer input v12 lexed', async () => {
    const oracle = capturedJisonLexer('xychart');
    const diffs: string[] = [];
    for (const item of await xyChartGateCorpus()) {
      const v12 = await oracle.lexedText(item.source);
      if (v12 === undefined) continue;
      const ours = grammarTokens(item.source).input.text;
      if (ours !== v12)
        diffs.push(`${item.id}\n  v12 ${JSON.stringify(v12)}\n  ours ${JSON.stringify(ours)}`);
    }
    expect(diffs).toEqual([]);
  }, 120_000);

  it('emits the jison token stream', async () => {
    const oracle = capturedJisonLexer('xychart');
    const diffs: string[] = [];
    let compared = 0;
    for (const item of await xyChartGateCorpus()) {
      const v12 = (await oracle.tokens(item.source, { keepAppendedNewline: true }))?.map(
        ([n, i]): [string, string] => [n === LEXICAL_ERROR ? 'INVALID' : n, i]
      );
      if (!v12) continue;
      compared++;
      const lexed = asJison(grammarTokens(item.source));
      const asText = orientationAsText(item.source);
      if (asText && JSON.stringify(lexed) === JSON.stringify(v12))
        diffs.push(`${item.id}: lexes vertical|horizontal as text, as v12 did`);
      const ours = asText ? asV12Orientation(lexed) : lexed;
      if (JSON.stringify(ours) === JSON.stringify(v12)) continue;
      let at = 0;
      while (JSON.stringify(ours[at]) === JSON.stringify(v12[at])) at++;
      const show = (t: [string, string][]) =>
        t
          .slice(Math.max(0, at - 2), at + 3)
          .map(([n, i]) => `${n}:${JSON.stringify(i)}`)
          .join(' ');
      diffs.push(`${item.id} @${at}\n  v12  ${show(v12)}\n  ours ${show(ours)}`);
    }
    expect(compared).toBeGreaterThan(1900);
    expect(diffs.slice(0, 20)).toEqual([]);
  }, 120_000);
});
