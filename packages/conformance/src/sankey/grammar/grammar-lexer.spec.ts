import { describe, expect, it } from 'vitest';
import { capturedJisonLexer } from '../../capture/lexers.ts';
import { sankeyGateCorpus } from '../corpus.ts';
import { asJison, cutStall, grammarTokens } from './sankey-grammar.ts';

/**
 * Lexer modes first (parser-method §2): the `@lexer` section of `grammar/sankey.ebnf` emits
 * exactly mermaid\@12's jison token stream (names and images, as `asJison` reads them, with the
 * stall cut on both sides) on the text v12's lexer received, over the lexer gate's corpus.
 */
describe('sankey grammar lexer', () => {
  it('builds the lexer input v12 lexed', async () => {
    const oracle = capturedJisonLexer('sankey');
    const diffs: string[] = [];
    let compared = 0;
    for (const item of await sankeyGateCorpus()) {
      const v12 = await oracle.lexedText(item.source);
      if (v12 === undefined) continue;
      compared++;
      const ours = grammarTokens(item.source).input.text;
      if (ours !== v12)
        diffs.push(`${item.id}\n  v12 ${JSON.stringify(v12)}\n  ours ${JSON.stringify(ours)}`);
    }
    expect(compared).toBeGreaterThan(1000);
    expect(diffs.slice(0, 10)).toEqual([]);
  }, 120_000);

  it('emits the jison token stream', async () => {
    const oracle = capturedJisonLexer('sankey');
    const diffs: string[] = [];
    let compared = 0;
    let stalls = 0;
    for (const item of await sankeyGateCorpus()) {
      const tokens = await oracle.tokens(item.source);
      if (!tokens) continue;
      compared++;
      const v12 = cutStall(tokens);
      if (v12.length !== tokens.length) stalls++;
      const ours = asJison(grammarTokens(item.source));
      if (JSON.stringify(ours) === JSON.stringify(v12)) continue;
      let at = 0;
      while (JSON.stringify(ours[at]) === JSON.stringify(v12[at])) at++;
      const show = (x: [string, string][]) =>
        x
          .slice(Math.max(0, at - 2), at + 3)
          .map(([n, i]) => `${n}:${JSON.stringify(i)}`)
          .join(' ');
      diffs.push(`${item.id} @${at}\n  v12  ${show(v12)}\n  ours ${show(ours)}`);
    }
    expect(compared).toBeGreaterThan(1000);
    expect(stalls).toBeGreaterThan(30);
    expect(diffs.slice(0, 10)).toEqual([]);
  }, 120_000);
});
