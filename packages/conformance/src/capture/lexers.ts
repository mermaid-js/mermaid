/**
 * v12's lexers as the lexer gates read them (T2 #1608, D863): the `tokens` kind of the capture
 * (`format.ts`), served in the shape of the live lexer oracles the gates used before
 * (`jison/oracle.ts`, `langium-lexer.ts`, `usecase/lexer-oracle.ts`), which only the capture
 * command runs now (`tokens-capturer.ts`).
 *
 * A gate asks by source text, as it asked the live oracle, and the source is found by its hash
 * (`inputHash`, the key of every capture line): a gate lexes copies of its corpus (CRLF,
 * comment lines, placeholders) that are captured under `source/<hash>` ids
 * (`sources.ts`). A source no line holds, or a field the line lacks, fails as stale and names
 * the command. Loads no v12.
 */
import { inputHash } from '../divergences.ts';
import { holdsKind, settingField, sourceId, tokensDigest } from './format.ts';
import type {
  CapturedToken,
  CapturedTokens,
  CaptureLine,
  HashedTokens,
  SameTokens,
  Setting,
} from './format.ts';
import { CAPTURED_V12_DIR, loadCapture, recaptureHint, StaleCaptureError } from './reader.ts';
import type { RuleSet } from './tokens-sources.ts';

/** A jison token: its terminal name and the text it matched (`yytext` after the rule's action). */
export type JisonToken = CapturedToken;
export type { CapturedToken } from './format.ts';

/** Where a captured lexer reads from: `captured/v12/` unless `dir` names another folder. */
export interface CapturedLexerOptions {
  dir?: string;
}

/** A type's capture, looked up by source. */
interface Lookup {
  /**
   * The `tokens` field (under `setting`, if given) of the line for `source`. Throws on a stream
   * kept as a digest ({@link stored} reads it).
   */
  tokens(source: string, setting?: Setting): CapturedTokens;
  /** The `tokens` field as stored: a stream, or a digest ({@link HashedTokens}). */
  stored(source: string, setting?: Setting): CapturedTokens | HashedTokens;
  /** The line for `source`. */
  line(source: string): CaptureLine;
  /** Every line, for a lookup by the text v12 lexed. */
  lines: readonly CaptureLine[];
  /** A line's `tokens` field `name`, a shared stream resolved; undefined when it has none. */
  field(line: CaptureLine, name: string): CapturedTokens | HashedTokens | undefined;
  hint: string;
}

function lookup(type: string, dir: string): Lookup {
  const capture = loadCapture(type, { dir });
  const hint = recaptureHint(type);
  const byId = new Map(capture.lines.map((l) => [l.id, l]));
  // Only lines with tokens: a generated grammar sentence (`kindApplies`) may share a text.
  const byHash = new Map(
    capture.lines.filter((l) => holdsKind(l, 'tokens')).map((l) => [l.hash, l])
  );
  const line = (source: string): CaptureLine => {
    const hash = inputHash(source);
    // A text whose hash another text shares has a line under its own `sourceId`.
    const found = byId.get(sourceId(source)) ?? byHash.get(hash);
    if (!found)
      throw new StaleCaptureError(`${type}.jsonl has no line for the source ${hash}: ${hint}`);
    return found;
  };
  /** `line`'s field `name`, read through a reference to an earlier line (`shareTokens`). */
  const field = (found: CaptureLine, name: string): CapturedTokens | HashedTokens | undefined => {
    const value = (found as Record<string, unknown>)[name];
    if (value === null || typeof value !== 'object' || !('same' in value))
      return value as CapturedTokens | HashedTokens | undefined;
    const { same, field: at = name } = value as SameTokens;
    const shared = (byId.get(same) as Record<string, unknown> | undefined)?.[at];
    if (shared === undefined)
      throw new StaleCaptureError(`"${found.id}" refers to a missing "${same}" ${at}: ${hint}`);
    return shared as CapturedTokens | HashedTokens;
  };
  const stored = (source: string, setting?: Setting): CapturedTokens | HashedTokens => {
    const found = line(source);
    const name = setting ? settingField('tokens', setting) : 'tokens';
    const value = field(found, name);
    if (value === undefined)
      throw new StaleCaptureError(`"${found.id}" has no "${name}" in ${type}.jsonl: ${hint}`);
    return value;
  };
  return {
    hint,
    lines: capture.lines,
    line,
    field,
    stored,
    tokens(source, setting) {
      const value = stored(source, setting);
      if (value !== null && isHashed(value))
        throw new Error(
          `${type}.jsonl keeps the stream of ${inputHash(source)} as a digest: read it with hashedTokens`
        );
      return value;
    },
  };
}

const isHashed = (value: NonNullable<CapturedTokens> | HashedTokens): value is HashedTokens =>
  'digest' in value;

/** `tokens` with the `\n` v12 appended taken off the image at `at`. */
function clipped(tokens: readonly CapturedToken[], at: number | undefined): CapturedToken[] {
  return tokens.map(
    ([name, image], i): CapturedToken => [name, i === at ? image.slice(0, -1) : image]
  );
}

export interface CapturedJisonOptions {
  /** Keep the `\n` v12 appended on the image of the token that matched it. Default false. */
  keepAppendedNewline?: boolean;
  /**
   * The stream with v12's rules replaced as a decision says, read under the rule set's setting
   * (`tokens@def=…;rules=<name>`, e.g. flowchart's `D621`, requirement's `D431`, `D432` and
   * `D431+D432`).
   */
  rules?: RuleSet;
}

/** v12's jison lexer for `type`, as captured (`jison/oracle.ts` is the live one). */
export interface CapturedJisonLexer {
  /** The text v12's lexer received for `source`, or undefined when v12 never lexed it. */
  lexedText(source: string): Promise<string | undefined>;
  /**
   * v12's tokens for `source`, the trailing `$end` dropped, a lexical error ending the list with
   * `[LEXICAL_ERROR, '']`; undefined when v12 never ran this type's lexer on it.
   */
  tokens(source: string, options?: CapturedJisonOptions): Promise<JisonToken[] | undefined>;
  /** The tokens v12's parser itself pulled while it parsed `source` (`tokens@yy=parser`). */
  pulledTokens(source: string): Promise<JisonToken[] | undefined>;
  /**
   * The digest the capture keeps in place of a stream too large to keep (`HashedTokens`), or
   * undefined when it keeps the stream itself ({@link tokens} reads it) or v12 never lexed it.
   */
  hashedTokens(source: string, options?: { rules?: RuleSet }): HashedTokens | undefined;
  /**
   * Checks `stream`, in the form the type's gate compares (its `compareForm`), against the
   * digest kept for `source`: undefined when it is v12's,
   * else a message that names the command to capture again.
   */
  hashMismatch(
    source: string,
    stream: readonly JisonToken[],
    options?: { rules?: RuleSet }
  ): string | undefined;
}

export function capturedJisonLexer(
  type: string,
  { dir = CAPTURED_V12_DIR }: CapturedLexerOptions = {}
): CapturedJisonLexer {
  const capture = lookup(type, dir);
  return {
    lexedText: (source) => Promise.resolve(capture.tokens(source)?.text ?? undefined),
    tokens(source, { keepAppendedNewline = false, rules } = {}) {
      const lexed = capture.tokens(source, rules?.setting);
      if (!lexed?.tokens) return Promise.resolve(undefined);
      return Promise.resolve(
        keepAppendedNewline
          ? lexed.tokens.map((t): JisonToken => [...t])
          : clipped(lexed.tokens, lexed.clip)
      );
    },
    hashedTokens(source, { rules } = {}) {
      const value = capture.stored(source, rules?.setting);
      return value !== null && isHashed(value) ? value : undefined;
    },
    hashMismatch(source, stream, { rules } = {}) {
      const value = capture.stored(source, rules?.setting);
      if (value === null || !isHashed(value)) throw new Error(`${inputHash(source)}: no digest`);
      if (tokensDigest(stream) === value.digest) return undefined;
      return (
        `the stream (${stream.length} tokens) differs from the captured digest ${value.digest} ` +
        `(${value.count} tokens): ${capture.hint}`
      );
    },
    pulledTokens(source) {
      const pulled = capture.tokens(source, { yy: 'parser' });
      return Promise.resolve(pulled?.tokens ? clipped(pulled.tokens, pulled.clip) : undefined);
    },
  };
}

/** A Chevrotain lex as the gates compare it (`langium-lexer.ts`'s `LangiumLex`). */
export interface CapturedLex {
  /** The text that was lexed. */
  input: string;
  /** The tokens before the first lexer error, in order. */
  tokens: CapturedToken[];
  /** The hidden-group tokens before the first lexer error, in order. */
  hidden: CapturedToken[];
  /** Offset into {@link input} of the first lexer error, when there is one. */
  errorAt?: number;
}

/** What v12 did with one source of the type (`langium-lexer.ts`'s `LangiumTrace`). */
export interface CapturedTrace {
  parsed?: string;
  lexed?: string;
  error?: string;
}

/** v12's Langium (or usecase's Chevrotain) lexer, as captured (`langium-lexer.ts`). */
export interface CapturedLangiumLexer {
  /** What v12 did with `source`: the texts its parsers received, and its error. */
  trace(source: string): Promise<CapturedTrace>;
  /** The exact text v12's lexer read for `source`, or undefined when v12 never reached it. */
  input(source: string): Promise<string | undefined>;
  /** The lex of {@link input}, the `\n` v12 appended taken off; undefined when it is. */
  lex(source: string): Promise<CapturedLex | undefined>;
  /**
   * The lex of `text` as given, nothing clipped: a text v12's lexer read for some captured
   * source, or a source captured as given (`tokens@input=raw`).
   */
  lexText(text: string): CapturedLex;
}

export interface CapturedLangiumOptions extends CapturedLexerOptions {
  /** One of several lexers of the type (railroad's notations): `tokens@lexer=<lexer>`. */
  lexer?: string;
}

const asLex = (lexed: NonNullable<CapturedTokens>, input: string, clip: boolean): CapturedLex => {
  const out: CapturedLex = {
    input,
    tokens: clip ? clipped(lexed.tokens ?? [], lexed.clip) : clipped(lexed.tokens ?? [], -1),
    hidden: clip ? clipped(lexed.hidden ?? [], lexed.clipHidden) : clipped(lexed.hidden ?? [], -1),
  };
  if (lexed.errorAt !== undefined) out.errorAt = lexed.errorAt;
  return out;
};

export function capturedLangiumLexer(
  type: string,
  { dir = CAPTURED_V12_DIR, lexer }: CapturedLangiumOptions = {}
): CapturedLangiumLexer {
  const capture = lookup(type, dir);
  const setting = lexer === undefined ? undefined : { lexer };
  const field = lexer === undefined ? 'tokens' : settingField('tokens', { lexer });
  const raw = settingField('tokens', { input: 'raw' });
  /** The lexes of each text, from every line: what v12 lexed, and the sources lexed raw. */
  let byText: Map<string, NonNullable<CapturedTokens>> | undefined;
  const texts = () => {
    if (byText) return byText;
    byText = new Map();
    for (const l of capture.lines) {
      for (const name of [field, raw]) {
        const value = capture.field(l, name);
        const lexed = value && !isHashed(value) ? value : undefined;
        if (typeof lexed?.text === 'string' && lexed.tokens) byText.set(lexed.text, lexed);
      }
    }
    return byText;
  };
  const trace = (source: string): CapturedTrace => {
    const lexed = capture.tokens(source, setting);
    const parse = capture.line(source).parse;
    const out: CapturedTrace = {};
    const parsed = lexed?.parsed ?? lexed?.text ?? undefined;
    if (parsed !== undefined) out.parsed = parsed;
    if (typeof lexed?.text === 'string') out.lexed = lexed.text;
    if (parse && !parse.accepted) out.error = parse.error;
    return out;
  };
  return {
    trace: (source) => Promise.resolve(trace(source)),
    input: (source) => Promise.resolve(capture.tokens(source, setting)?.text ?? undefined),
    lex(source) {
      const lexed = capture.tokens(source, setting);
      return Promise.resolve(
        typeof lexed?.text === 'string' ? asLex(lexed, lexed.text, true) : undefined
      );
    },
    lexText(text) {
      const lexed = texts().get(text);
      if (!lexed)
        throw new StaleCaptureError(
          `${type}.jsonl has no captured lex of the text ${JSON.stringify(text.slice(0, 40))}: ${capture.hint}`
        );
      return asLex(lexed, text, false);
    },
  };
}
