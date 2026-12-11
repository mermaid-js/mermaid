/**
 * What the `tokens` capture adds for agentflow (`capture/tokens-sources.ts`): the copies of the
 * gate corpus the lexer gate lexes for its exclusions (`lexer-parity.spec.ts`), and the grammar
 * lexer's corpus.
 */
import type { TokensCapture } from '../capture/tokens-sources.ts';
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
export const percentAsBang = (source: string): string => source.replaceAll(LONE_PERCENT, '!');

/** D691: `source` with every comment line before its header cut down to the `%%`. */
export function cutHeaderComments(source: string): string {
  const [head, rest] = splitAtHeader(source);
  return head.replaceAll(/%%(?!\{)[^\r\n]*/g, '%%') + rest;
}

export const tokensCapture: TokensCapture = {
  async sources() {
    const gate = await agentflowGateCorpus();
    return [
      ...gate.map((item) => percentAsBang(item.source)),
      ...gate
        .filter((item) => HEADER_COMMENT_CASE.test(item.id))
        .map((item) => cutHeaderComments(item.source)),
      ...[...(await agentflowCorpus()), ...agentflowCases()].map((item) => item.source),
    ];
  },
};
