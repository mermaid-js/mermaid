import { describe, expect, it } from 'vitest';
import { capturedJisonLexer } from '../../capture/lexers.ts';
import { escapedQuotesAsApostrophes } from '../../escaped-quote.ts';
import { LEXICAL_ERROR } from '../../jison/oracle.ts';
import { flowchartEscapedQuoteSource } from '../lexer-capture.ts';
import { flowchartCorpus } from './corpus.ts';
import { asJison, grammarTokens } from './flowchart-grammar.ts';

/**
 * Lexer modes first (notes/07): the `@lexer` section of `grammar/flowchart.ebnf` emits
 * exactly mermaid@12's jison token stream (names and images, unnormalised) on the text
 * v12's lexer received, over the e2e fixtures and the v12 spec strings. A source where the
 * grammar reads `\"` in a YAML double-quoted shape-data value as an escaped quote, and v12 ended
 * the value there (a deliberate divergence, `escaped-quote.ts`), must instead match v12's stream
 * for the same source with those quotes written `'`; those sources are listed.
 */
describe('flowchart grammar lexer', () => {
  it('builds the lexer input v12 lexed', async () => {
    const oracle = capturedJisonLexer('flowchart');
    const diffs: string[] = [];
    for (const item of await flowchartCorpus()) {
      const v12 = await oracle.lexedText(item.source);
      if (v12 === undefined) continue;
      const ours = grammarTokens(item.source).input.text;
      if (ours !== v12)
        diffs.push(`${item.id}\n  v12 ${JSON.stringify(v12)}\n  ours ${JSON.stringify(ours)}`);
    }
    expect(diffs).toEqual([]);
  }, 120_000);

  it('emits the jison token stream', async () => {
    const oracle = capturedJisonLexer('flowchart');
    const diffs: string[] = [];
    const escaped: string[] = [];
    let compared = 0;
    const v12Tokens = async (source: string) =>
      (await oracle.tokens(source, { keepAppendedNewline: true }))?.map(
        ([n, i]): [string, string] => [n === LEXICAL_ERROR ? 'INVALID' : n, i]
      );
    for (const item of await flowchartCorpus()) {
      const v12 = await v12Tokens(item.source);
      if (!v12) continue;
      compared++;
      const ours = asJison(grammarTokens(item.source));
      if (JSON.stringify(ours) === JSON.stringify(v12)) continue;
      const swapped = flowchartEscapedQuoteSource(item.source);
      const read = ours.map(([n, i]) => [
        n,
        n === 'SHAPE_DATA' ? escapedQuotesAsApostrophes(i) : i,
      ]);
      if (
        swapped !== item.source &&
        JSON.stringify(read) === JSON.stringify(await v12Tokens(swapped))
      ) {
        escaped.push(item.id);
        continue;
      }
      let at = 0;
      while (JSON.stringify(ours[at]) === JSON.stringify(v12[at])) at++;
      const show = (t: [string, string][]) =>
        t
          .slice(Math.max(0, at - 2), at + 3)
          .map(([n, i]) => `${n}:${JSON.stringify(i)}`)
          .join(' ');
      diffs.push(`${item.id} @${at}\n  v12  ${show(v12)}\n  ours ${show(ours)}`);
    }
    expect(compared).toBeGreaterThan(700);
    expect(diffs).toEqual([]);
    expect(escaped).toEqual(['e2e/nightly-check/html-dropped-links.mmd']);
  }, 120_000);
});
