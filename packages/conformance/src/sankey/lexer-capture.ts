/** sankey's `tokens` capture (`../capture/tokens-sources.ts`). */
import type { TokensCapture } from '../capture/tokens-sources.ts';

/** The source whose lexed text `lexer-parity.spec.ts` checks against sankey's own rewrite. */
export const PREPARED_SOURCE = '---\ntitle: T\n---\nsankey\n\n a,b,1 \n%% c\n\nb,c,2\n';

export const tokensCapture: TokensCapture = {
  sources: () => Promise.resolve([PREPARED_SOURCE]),
};
