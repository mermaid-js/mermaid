/**
 * What the `tokens` capture holds for railroad (T2 #1608, `capture/tokens-sources.ts`): v12's
 * four notation lexers, one field each (`tokens@lexer=<row>`), which the gates read by notation
 * (`lexer-gate.ts`, `grammar/grammar-lexer.spec.ts`).
 */
import type { TokensCapture } from '../capture/tokens-sources.ts';

export const tokensCapture: TokensCapture = {
  lexers: ['railroad', 'railroadEbnf', 'railroadAbnf', 'railroadPeg'],
};
