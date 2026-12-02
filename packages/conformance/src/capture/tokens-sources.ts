/**
 * What the `tokens` kind (T2 #1608) captures for a type beyond its lexer's plain stream: a
 * type's `src/<type>/lexer-capture.ts`, when it has one, exports `tokensCapture` (a
 * {@link TokensCapture}). A port adds that file; no shared list names its type.
 */
import type { JisonRule } from '../jison/oracle.ts';
import type { CapturedToken } from './format.ts';
import { typeExport } from '../type-files.ts';

export interface TokensCapture {
  /**
   * Sources the type's lexer gates lex that no other capture source yields: a gate's own
   * corpus, its copies (CRLF, comment lines, placeholders), its quirks. Each is captured under
   * `source/<hash>` unless another source already holds it (`sources.ts`).
   */
  sources?(): Promise<readonly string[]>;
  /** jison: v12's rules replaced as a decision says, each captured as `tokens@rules=<name>`. */
  rules?: Readonly<Record<string, Readonly<Record<number, JisonRule>>>>;
  /** jison: the tokens v12's parser itself pulled, captured as `tokens@yy=parser`. */
  pulled?: true;
  /** Chevrotain: sources also lexed as given, with no v12 preprocessing (`tokens@input=raw`). */
  raw?(): Promise<readonly string[]>;
  /**
   * Langium: the type's lexers (rows of `LANGIUM_LEXERS`), each captured as
   * `tokens@lexer=<row>`, in place of one lexer named as the type (railroad's notations).
   */
  lexers?: readonly string[];
  /**
   * jison: the stream as the type's gate compares it with v13's, from v12's stream with the
   * appended `\n` kept (`kept`) and taken off (`clipped`). A stream too large to keep is
   * captured as the digest of this form (`HashedTokens`, `format.ts`), which the gate checks its
   * own stream against. Default: `clipped`, its images decoded (`v12TokenText`).
   */
  compareForm?(kept: readonly CapturedToken[], clipped: readonly CapturedToken[]): CapturedToken[];
}

/** `type`'s {@link TokensCapture}, or an empty one when it has no `lexer-capture.ts`. */
export async function tokensCaptureOf(type: string): Promise<TokensCapture> {
  return (await typeExport<TokensCapture>(type, 'lexer-capture.ts', 'tokensCapture')) ?? {};
}
