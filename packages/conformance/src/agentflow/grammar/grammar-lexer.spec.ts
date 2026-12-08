import { describe, expect, it } from 'vitest';
import { LEXICAL_ERROR } from '../../jison/oracle.ts';
import { capturedJisonLexer } from '../../capture/lexers.ts';
import { escapedQuotesAsApostrophes } from '../../escaped-quote.ts';
import { agentflowCases, agentflowCorpus, HEADER_COMMENT_CASE } from '../corpus.ts';
import { agentflowEscapedQuoteSource } from '../lexer-capture.ts';
import { asJison, grammarTokens } from './agentflow-grammar.ts';

/** D463: the cases with a lone `%` in a label, which mermaid\@12.2.0 failed to lex. */
const LONE_PERCENT = [
  'diamond',
  'pipe',
  'round',
  'text',
  'text-end',
  'text-start',
  'trap',
  'two',
].map((c) => `agentflow-cases/percent-${c}`);

/**
 * Lexer modes first (notes/07): the `@lexer` section of `grammar/agentflow.ebnf` emits exactly
 * mermaid\@12's jison token stream (names and images, unnormalised) on the text v12's lexer
 * received, over the e2e fixtures, the v12 spec strings and the cases, but for D463's lone `%`
 * in a label (12.2.0 stops there with a lexical error; the grammar reads it as label text),
 * D691's comments before the header (12.2.0 reads a `direction` or a link id there), and `\"` in
 * a YAML double-quoted shape-data value, an escaped quote to the grammar where v12 ended the
 * value (`escaped-quote.ts`): such a source matches v12's stream for the same source with those
 * quotes written `'`.
 */
describe('agentflow grammar lexer', () => {
  it('builds the lexer input v12 lexed', async () => {
    const oracle = capturedJisonLexer('agentflow');
    const diffs: string[] = [];
    for (const item of [...(await agentflowCorpus()), ...agentflowCases()]) {
      const v12 = await oracle.lexedText(item.source);
      if (v12 === undefined) continue;
      const ours = grammarTokens(item.source).input.text;
      if (ours !== v12)
        diffs.push(`${item.id}\n  v12 ${JSON.stringify(v12)}\n  ours ${JSON.stringify(ours)}`);
    }
    expect(diffs).toEqual([]);
  }, 120_000);

  it('emits the jison token stream', async () => {
    const oracle = capturedJisonLexer('agentflow');
    const diffs: string[] = [];
    const percent: string[] = [];
    const headerComments: string[] = [];
    const escaped: string[] = [];
    let compared = 0;
    const v12Tokens = async (source: string) =>
      (await oracle.tokens(source, { keepAppendedNewline: true }))?.map(
        ([n, i]): [string, string] => [n === LEXICAL_ERROR ? 'INVALID' : n, i]
      );
    for (const item of [...(await agentflowCorpus()), ...agentflowCases()]) {
      const v12 = await v12Tokens(item.source);
      if (!v12) continue;
      compared++;
      const ours = asJison(grammarTokens(item.source));
      if (JSON.stringify(ours) === JSON.stringify(v12)) continue;
      if (LONE_PERCENT.includes(item.id) && v12.at(-1)?.[0] === 'INVALID') {
        percent.push(item.id);
        continue;
      }
      if (HEADER_COMMENT_CASE.test(item.id) && ours.some(([n]) => n === 'GRAPH')) {
        headerComments.push(item.id);
        continue;
      }
      const swapped = agentflowEscapedQuoteSource(item.source);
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
    expect(compared).toBeGreaterThan(390);
    expect(diffs).toEqual([]);
    expect(percent.sort()).toEqual(LONE_PERCENT);
    expect(headerComments).toHaveLength(3);
    expect(escaped).toEqual(['agentflow-cases/shape data quotes: escaped quote before a brace']);
  }, 120_000);
});
