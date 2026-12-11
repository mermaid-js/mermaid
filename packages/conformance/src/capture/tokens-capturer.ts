/**
 * The `tokens` capturer (T2 #1608, D863): runs v12's lexer for a type on one source and records
 * what the lexer gates compare (`format.ts`'s `CapturedTokens`). The lexer oracles it drives,
 * `jison/oracle.ts`, `langium-lexer.ts` and `usecase/lexer-oracle.ts`, load `mermaid-v12` and
 * `mermaid-parser-v12` (usecase's resolves chevrotain from inside `mermaid-v12`): only the
 * capture command (`cli.ts`) calls this module, never a spec. The gates read the result through
 * `lexers.ts`.
 *
 * A type's lexer is its row of `JISON_TYPES`, else its row of `LANGIUM_LEXERS` (by name,
 * ignoring case: gitGraph), else usecase's own; `src/<type>/lexer-capture.ts` adds settings
 * (`tokens-sources.ts`).
 */
import { inputHash } from '../divergences.ts';
import { loadJisonLexerOracle } from '../jison/oracle.ts';
import type { JisonLexerOracle, JisonRule } from '../jison/oracle.ts';
import type { JisonToken } from './lexers.ts';
import { loadLangiumLexerOracle } from '../langium-lexer.ts';
import type { LangiumLex } from '../langium-lexer.ts';
import { JISON_TYPES, LANGIUM_LEXERS } from '../tables.ts';
import { loadUsecaseLexerOracle } from '../usecase/lexer-oracle.ts';
import { BySetting } from './capture.ts';
import { HASHED_OVER, tokensDigest } from './format.ts';
import type { CapturedToken, CapturedTokens, HashedTokens, Setting } from './format.ts';
import { v12TokenText } from '../v12-entities.ts';
import { tokensCaptureOf } from './tokens-sources.ts';
import type { TokensCapture } from './tokens-sources.ts';

type Lexed = NonNullable<CapturedTokens>;

const sameToken = (a: CapturedToken, b: CapturedToken): boolean => a[0] === b[0] && a[1] === b[1];
const clippedNewline = (a: CapturedToken, b: CapturedToken): boolean =>
  a[0] === b[0] && a[1] === `${b[1]}\n`;

function clipMismatch(): Error {
  return new Error('the clipped stream differs from the kept one by more than one `\\n`');
}

function checkClipAt(
  kept: CapturedToken,
  clipped: CapturedToken,
  index: number,
  at: number | undefined
): number | undefined {
  if (sameToken(kept, clipped)) return at;
  if (at === undefined && clippedNewline(kept, clipped)) return index;
  throw clipMismatch();
}

/**
 * The index where `clipped` took v12's appended `\n` off an image of `kept`, or undefined when
 * it took none. Throws when the two streams differ otherwise: both lex one text.
 */
function clipIndex(kept: readonly CapturedToken[], clipped: readonly CapturedToken[]) {
  if (kept.length !== clipped.length) throw clipMismatch();
  let at: number | undefined;
  for (let i = 0; i < kept.length; i++) at = checkClipAt(kept[i]!, clipped[i]!, i, at);
  return at;
}

function hashedTokens(
  kept: readonly CapturedToken[],
  clipped: readonly CapturedToken[],
  extra: TokensCapture
): HashedTokens {
  // Too large to keep: the digest of the stream as the gate compares it (`format.ts`).
  const form = extra.compareForm ? extra.compareForm(kept, clipped) : decoded(clipped);
  return { digest: tokensDigest(form), count: form.length, last: form.at(-1) ?? null };
}

function jisonLexed(
  oracle: JisonLexerOracle,
  text: string,
  extra: TokensCapture,
  rules?: Readonly<Record<number, JisonRule>>
): Lexed | HashedTokens {
  const ruleOpt = rules ? { rules } : undefined;
  const kept = oracle.tokensOf(text, { keepAppendedNewline: true, ...ruleOpt });
  const clipped = oracle.tokensOf(text, ruleOpt);
  const clip = clipIndex(kept, clipped);
  const lexed: Lexed = { text, tokens: kept, ...(clip !== undefined && { clip }) };
  return JSON.stringify(lexed).length <= HASHED_OVER ? lexed : hashedTokens(kept, clipped, extra);
}

const decoded = (tokens: readonly CapturedToken[]): CapturedToken[] =>
  tokens.map(([name, image]): CapturedToken => [name, v12TokenText(image)]);

async function pulledSetting(
  oracle: JisonLexerOracle,
  source: string,
  text: string | undefined
): Promise<[Setting, CapturedTokens]> {
  const pulled: JisonToken[] | undefined = await oracle.pulledTokens(source);
  // The parser's stream as `pulledTokens` gives it: already clipped.
  return [{ yy: 'parser' }, text !== undefined && pulled ? { text, tokens: pulled } : null];
}

async function captureJison(type: string, source: string, extra: TokensCapture) {
  const oracle = await loadJisonLexerOracle(type);
  const text = await oracle.lexedText(source);
  const lex = (rules?: Readonly<Record<number, JisonRule>>) =>
    text === undefined ? null : jisonLexed(oracle, text, extra, rules);
  const settings: [Setting, CapturedTokens | HashedTokens][] = (extra.rules ?? []).map(
    ({ setting, rules }) => [setting, lex(rules)]
  );
  if (extra.pulled) settings.push(await pulledSetting(oracle, source, text));
  return new BySetting<CapturedTokens | HashedTokens>(lex(), settings);
}

function chevrotainClips(kept: LangiumLex, clipped: LangiumLex) {
  const clip = clipIndex(kept.tokens, clipped.tokens);
  const clipHidden = clipIndex(kept.hidden, clipped.hidden);
  return {
    ...(clip !== undefined && { clip }),
    ...(clipHidden !== undefined && { clipHidden }),
  };
}

/** A Chevrotain lex: unclipped, with where the clipped one took the appended `\n` off. */
function chevrotainLexed(text: string, lexText: (text: string, clip: boolean) => LangiumLex) {
  const kept = lexText(text, false);
  const clipped = lexText(text, true);
  return {
    tokens: kept.tokens,
    ...chevrotainClips(kept, clipped),
    ...(kept.hidden.length > 0 && { hidden: kept.hidden }),
    ...(kept.errorAt !== undefined && { errorAt: kept.errorAt }),
  };
}

/** The row of `LANGIUM_LEXERS` named as `type`, ignoring case (`gitgraph`: `gitGraph`). */
const langiumRow = (type: string): string | undefined =>
  Object.keys(LANGIUM_LEXERS).find((row) => row.toLowerCase() === type.toLowerCase());

const parsedField = (parsed: string | undefined, lexed: string | undefined) =>
  parsed !== undefined && parsed !== lexed ? { parsed } : undefined;

async function captureLangium(row: string, source: string): Promise<CapturedTokens> {
  const oracle = await loadLangiumLexerOracle(row);
  const { parsed, lexed } = await oracle.trace(source);
  if (lexed === undefined) return parsed === undefined ? null : { text: null, parsed };
  return {
    text: lexed,
    ...parsedField(parsed, lexed),
    ...chevrotainLexed(lexed, (t, clip) => oracle.lexText(t, clip)),
  };
}

async function captureUsecase(source: string): Promise<CapturedTokens> {
  const oracle = await loadUsecaseLexerOracle();
  const text = await oracle.input(source);
  if (text === undefined) return null;
  return {
    text,
    ...chevrotainLexed(text, (t, clip) => ({ hidden: [], ...oracle.lexText(t, clip) })),
  };
}

/** The raw lexes of a Chevrotain type: `source` as given, when it is one of `raw`. */
async function captureRaw(type: string, source: string): Promise<CapturedTokens> {
  const row = langiumRow(type);
  if (row === undefined) throw new Error(`${type}: \`raw\` is for a Langium type`);
  const oracle = await loadLangiumLexerOracle(row);
  return { text: source, ...chevrotainLexed(source, (t, clip) => oracle.lexText(t, clip)) };
}

/** Per type: its `lexer-capture.ts`, and the hashes of its raw sources. */
const extras = new Map<string, Promise<{ extra: TokensCapture; raw: Set<string> }>>();

function extraOf(type: string) {
  let found = extras.get(type);
  if (!found) {
    found = (async () => {
      const extra = await tokensCaptureOf(type);
      const raw = new Set(((await extra.raw?.()) ?? []).map(inputHash));
      return { extra, raw };
    })();
    extras.set(type, found);
  }
  return found;
}

function captureDefaultChevrotain(type: string, source: string): Promise<CapturedTokens> {
  const row = langiumRow(type);
  if (row !== undefined) return captureLangium(row, source);
  if (type === 'usecase') return captureUsecase(source);
  return Promise.reject(
    new Error(`${type}: no v12 lexer (no row of JISON_TYPES or LANGIUM_LEXERS)`)
  );
}

async function captureChevrotain(
  type: string,
  source: string,
  extra: TokensCapture,
  settings: [Setting, CapturedTokens][]
): Promise<BySetting<CapturedTokens>> {
  if (!extra.lexers) return new BySetting(await captureDefaultChevrotain(type, source), settings);
  for (const lexer of extra.lexers) settings.push([{ lexer }, await captureLangium(lexer, source)]);
  return new BySetting<CapturedTokens>(undefined, settings);
}

/** v12's `tokens` for `source`, a source of `type`'s capture. */
export async function captureTokens(
  type: string,
  source: string
): Promise<BySetting<CapturedTokens | HashedTokens>> {
  const { extra, raw } = await extraOf(type);
  if (Object.hasOwn(JISON_TYPES, type)) return captureJison(type, source, extra);
  const settings: [Setting, CapturedTokens][] = [];
  if (raw.has(inputHash(source))) settings.push([{ input: 'raw' }, await captureRaw(type, source)]);
  return captureChevrotain(type, source, extra, settings);
}
