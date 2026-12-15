/** What the `tokens` capture adds for journey (`capture/tokens-sources.ts`): the quirks' sources. */
import type { TokensCapture } from '../capture/tokens-sources.ts';
import { QUIRKS } from './quirks.ts';

export const tokensCapture: TokensCapture = {
  sources: () => Promise.resolve(QUIRKS.map((quirk) => quirk.source)),
};
