/**
 * What the `tokens` capture adds for agentflow (`capture/tokens-sources.ts`): the copies of the
 * gate corpus the lexer gate lexes for its exclusions (`lexer-parity.spec.ts`), and the grammar
 * lexer's corpus.
 */
import { agentflowTokens, AgentflowTokenKind } from '@mermaid-js/diagram-agentflow';
import type { TokensCapture } from '../capture/tokens-sources.ts';
import { escapedQuoteSource } from '../escaped-quote.ts';
import {
  agentflowCases,
  agentflowCorpus,
  agentflowGateCorpus,
  HEADER_COMMENT_CASE,
  splitAtHeader,
} from './corpus.ts';

/** A `%` that is not part of a `%%` (a directive next to it is removed first). */
export const LONE_PERCENT = /(?<!%)%(?!%)|(?<!%)%(?=%%\{)|(?<=\}%%)%(?!%)/g;

/** D463: `source` with every lone `%` written as `!`. */
export const percentAsBang = (source: string): string => source.replace(LONE_PERCENT, '!');

/** D691: `source` with every comment line before its header cut down to the `%%`. */
export function cutHeaderComments(source: string): string {
  const [head, rest] = splitAtHeader(source);
  return head.replace(/%%(?!\{)[^\r\n]*/g, '%%') + rest;
}

/** `source` with the escaped quotes of its quoted shape-data values written `'`. */
export const agentflowEscapedQuoteSource = (source: string): string =>
  escapedQuoteSource(source, agentflowTokens(source), AgentflowTokenKind.ShapeData);

export const tokensCapture: TokensCapture = {
  async sources() {
    const gate = await agentflowGateCorpus();
    const grammar = [...(await agentflowCorpus()), ...agentflowCases()].map((item) => item.source);
    return [
      ...gate.map((item) => percentAsBang(item.source)),
      ...gate
        .filter((item) => HEADER_COMMENT_CASE.test(item.id))
        .map((item) => cutHeaderComments(item.source)),
      ...grammar,
      ...[...gate.map((item) => item.source), ...grammar].map(agentflowEscapedQuoteSource),
    ];
  },
};
