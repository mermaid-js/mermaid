/**
 * venn's `tokens` capture (`../capture/tokens-sources.ts`): the tokens v12's parser itself
 * pulled (`tokens@yy=parser`), which `yy-emulation.spec.ts` checks the `yy` builder against,
 * and that spec's own two sources.
 */
import type { TokensCapture } from '../capture/tokens-sources.ts';

/** A parse that ends with indent mode on, and one that would read INDENT_TEXT if it leaked. */
export const DB_LEAK_SOURCES = ['venn-beta\n  set A', 'venn-beta\n  text A x'] as const;

export const tokensCapture: TokensCapture = {
  pulled: true,
  sources: () => Promise.resolve(DB_LEAK_SOURCES),
};
