/**
 * What the `tokens` capture adds for kanban (`capture/tokens-sources.ts`): the copies of the
 * gate corpus with each accessibility value written as a placeholder (`acc-divergence.ts`),
 * which the lexer gates lex where v12 and v13 read those values differently.
 */
import type { TokensCapture } from '../capture/tokens-sources.ts';
import { accRanges, withPlaceholders } from './acc-divergence.ts';
import { kanbanGateCorpus } from './corpus.ts';

export const tokensCapture: TokensCapture = {
  async sources() {
    const copies: string[] = [];
    for (const { source } of await kanbanGateCorpus()) {
      const ranges = accRanges(source);
      if (ranges.length > 0) copies.push(withPlaceholders(source, ranges));
    }
    return copies;
  },
};
