import { describe, expect, it } from 'vitest';
import { LEXICAL_ERROR } from '../../jison/oracle.ts';
import { capturedJisonLexer } from '../../capture/lexers.ts';
import {
  agentflowCases,
  agentflowCorpus,
  BARE_KEYWORD_CASE,
  HEADER_COMMENT_CASE,
  underBareKeyword,
} from '../corpus.ts';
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
 * in a label (12.2.0 stops there with a lexical error; the grammar reads it as label text) and
 * D691's comments before the header (12.2.0 reads a `direction` or a link id there), and the
 * cases under mermaid 12.4.0's bare `agentflow` header, which the grammar does not know until
 * mermaid-js/mermaid-v13#1640 ports it.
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
    const bareKeyword: string[] = [];
    let compared = 0;
    for (const item of [...(await agentflowCorpus()), ...agentflowCases()]) {
      const v12 = (await oracle.tokens(item.source, { keepAppendedNewline: true }))?.map(
        ([n, i]): [string, string] => [n === LEXICAL_ERROR ? 'INVALID' : n, i]
      );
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
      if (BARE_KEYWORD_CASE.test(item.id) && underBareKeyword(v12)) {
        bareKeyword.push(item.id);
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
    // #1640: the nine cases under the bare `agentflow` header.
    expect(bareKeyword).toHaveLength(9);
  }, 120_000);
});
