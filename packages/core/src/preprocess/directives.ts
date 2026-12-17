/**
 * `%%{name: args}%%` directives (DESIGN §4.1). They are located and read here and left in
 * place; lexers skip them as `Directive` trivia. Merging `init` arguments into config, moving
 * `config` to the diagram's section and the secure-key filter belong to config resolution.
 *
 * v12 (`utils.ts` `directiveRegex`, `detectDirective`) finds directives anywhere in the text
 * after the front matter, ends each at the first `}%%`, takes a bare word as a string argument
 * and otherwise `JSON.parse`s the argument after swapping every `'` for `"`. The reader below
 * gives the same values without the swap and with ranges.
 *
 * `}%%` is optional in that regex. A directive that no later `}%%` closes takes the word after
 * its name, or else the rest of the text, and v12 removed that much (D884). So does this scan,
 * with a warning.
 */
import {
  BACKSLASH,
  COLON,
  CR,
  DIGIT_0,
  DIGIT_9,
  DQUOTE,
  LF,
  SPACE,
  APOSTROPHE,
} from '../parser-kit/char-codes.ts';
import { isSpace, isWord } from '../parser-kit/word-space.ts';
import type { Diagnostics } from '../parser-kit/diagnostics.ts';
import type { Range } from '../parser-kit/positions.ts';
import { UNSAFE_KEYS } from './yaml-nodes.ts';

export type DirectiveKind = 'init' | 'wrap' | 'other';

export interface Directive {
  /** `init` for `init` and `initialize`, `wrap`, or `other` for any other name. */
  kind: DirectiveKind;
  /** The name as written; a `%%{` with no word after it is not a directive (v12). */
  name: string;
  /** From `%%{` to the end of `}%%`; an unclosed directive ends where v12's regex ended it. */
  range: Range;
  /** The argument text after the name and optional `:`, trimmed. */
  argsRange?: Range;
  /** The parsed argument: a JSON value, or a string for a bare word. Absent when invalid. */
  args?: unknown;
}

/** Maximum nesting of arrays and objects in a directive argument. */
export const MAX_DIRECTIVE_DEPTH = 64;

function directiveKind(name: string): DirectiveKind {
  if (name === 'init' || name === 'initialize') return 'init';
  return name === 'wrap' ? 'wrap' : 'other';
}

function isJsonSpace(c: number): boolean {
  return c === 32 || c === 9 || c === 10 || c === 13;
}

/** Find and read every directive in `src` from `from` on, adding each to `out`. */
export function scanDirectives(
  src: string,
  from: number,
  diagnostics: Diagnostics,
  out: Directive[]
): void {
  // Each search result is kept while later openers are still before it, and once a search for
  // `}%%` fails (`close` is -1) no later opener can close either: the scan stays linear.
  let close = 0;
  let at = src.indexOf('%%{', from);
  while (at !== -1) {
    if (close >= 0 && close < at + 3) close = src.indexOf('}%%', at + 3);
    const directive = read(src, at, close, diagnostics);
    if (directive) out.push(directive);
    at = src.indexOf('%%{', directive ? directive.range.end : at + 3);
  }
}

/** The offset after the whitespace (regex `\s*`) at `i`. */
function spaces(src: string, i: number): number {
  while (isSpace(src.charCodeAt(i))) i++;
  return i;
}

/** The offset after the word characters (regex `\w*`) at `i`. */
function wordEnd(src: string, i: number): number {
  while (isWord(src.charCodeAt(i))) i++;
  return i;
}

/**
 * Read the directive opened at `open`, if it has a name: v12's `directiveRegex` needs a word
 * after `%%{` and blanks, and anything else stays text. A `}%%` is neither blank nor a word, so
 * no run below passes one.
 *
 * `close` is the offset of the directive's `}%%`, or -1 when nothing closes it. Then it ends
 * where v12's regex ended it: after the word that follows the name, or else at a line or
 * paragraph separator (U+2028, U+2029: the only line ends `.` stops at, once v12's `cleanupText`
 * has made every other one `\n`) or the end of the text, and in both cases after the whitespace
 * behind that.
 */
function read(
  src: string,
  open: number,
  close: number,
  diagnostics: Diagnostics
): Directive | undefined {
  const nameStart = spaces(src, open + 3);
  const nameEnd = wordEnd(src, nameStart);
  if (nameEnd === nameStart) return undefined;
  let a = spaces(src, nameEnd);
  if (src.charCodeAt(a) === COLON) a = spaces(src, a + 1);
  let b = close;
  let end = close + 3;
  if (close < 0) {
    diagnostics.warning(
      'UNCLOSED_DIRECTIVE',
      'This directive is never closed, so it takes the text after it. Add `}%%`.',
      { start: open, end: open + 3 }
    );
    b = wordEnd(src, a);
    if (b === a) while (b < src.length && src.charCodeAt(b) >>> 1 !== 0x1014) b++;
    end = spaces(src, b);
  }
  const name = src.slice(nameStart, nameEnd);
  const directive: Directive = { kind: directiveKind(name), name, range: { start: open, end } };

  while (b > a && isSpace(src.charCodeAt(b - 1))) b--;
  if (b <= a) return directive;
  directive.argsRange = { start: a, end: b };

  // A bare word is a string. Past the trimmed argument comes a blank or `}%%`, never a word.
  if (wordEnd(src, a) === b) {
    directive.args = src.slice(a, b);
    return directive;
  }
  try {
    directive.args = new JsonReader(src, b, name, diagnostics).parse(a);
  } catch (err) {
    if (!(err instanceof JsonError)) throw err;
    // An unclosed directive has its warning already, and what it took is rarely JSON.
    if (close >= 0) diagnostics.warning(err.code, err.message, { start: err.at, end: err.at + 1 });
  }
  return directive;
}

// Thrown inside the reader and turned into a warning. Not an Error: no stack trace.
class JsonError {
  constructor(
    readonly code: string,
    readonly message: string,
    readonly at: number
  ) {}
}

const ESCAPES: Record<string, string> = {
  '"': '"',
  // v12 swaps `'` for `"` before JSON.parse, so `\'` reads as `"`.
  "'": '"',
  '\\': '\\',
  '/': '/',
  b: '\b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
};

/**
 * Strict JSON, with one v12 quirk kept: `'` and `"` are the same quote character, so a string
 * may open and close with either. Duplicate keys keep the last value, as `JSON.parse` does.
 */
class JsonReader {
  readonly #unsafe: [string, number][] = [];
  readonly #src: string;
  readonly #end: number;
  readonly #name: string;
  readonly #diagnostics: Diagnostics;
  #at = 0;

  constructor(src: string, end: number, name: string, diagnostics: Diagnostics) {
    this.#src = src;
    this.#end = end;
    this.#name = name;
    this.#diagnostics = diagnostics;
  }

  parse(a: number): unknown {
    this.#at = a;
    const value = this.value(1);
    this.#skip();
    if (this.#at < this.#end) this.#fail('unexpected text after the value');
    for (const [key, at] of this.#unsafe) {
      this.#diagnostics.warning(
        'DIRECTIVE_UNSAFE_KEY',
        `The key \`${key}\` is not allowed and was ignored.`,
        { start: at, end: at + key.length + 2 }
      );
    }
    return value;
  }

  #fail(detail: string, at = this.#at, code = 'INVALID_DIRECTIVE'): never {
    throw new JsonError(code, `The \`${this.#name}\` directive is not valid JSON: ${detail}.`, at);
  }

  #got(): string {
    return this.#at >= this.#end ? 'the end of the directive' : `\`${this.#src[this.#at] ?? ''}\``;
  }

  #skip(): void {
    while (this.#at < this.#end && isJsonSpace(this.#src.charCodeAt(this.#at))) this.#at++;
  }

  #isQuote(): boolean {
    const c = this.#src.charCodeAt(this.#at);
    return this.#at < this.#end && (c === DQUOTE || c === APOSTROPHE);
  }

  private value(depth: number): unknown {
    this.#skip();
    const s = this.#src;
    const at = this.#at;
    const c = s[at];
    if (at < this.#end && (c === '{' || c === '[')) {
      if (depth > MAX_DIRECTIVE_DEPTH)
        this.#fail(
          `nesting is deeper than ${MAX_DIRECTIVE_DEPTH} levels`,
          at,
          'DIRECTIVE_TOO_DEEP'
        );
      this.#at++;
      return c === '{' ? this.#object(depth) : this.#array(depth);
    }
    if (this.#isQuote()) return this.#string();
    for (const [word, value] of [
      ['true', true],
      ['false', false],
      ['null', null],
    ] as const) {
      if (s.startsWith(word, at) && at + word.length <= this.#end) {
        this.#at += word.length;
        return value;
      }
    }
    if (c === '-' || (c !== undefined && c >= '0' && c <= '9')) return this.number();
    return this.#fail(`expected a value, got ${this.#got()}`);
  }

  #step(close: '}' | ']'): boolean {
    this.#skip();
    const c = this.#at < this.#end ? this.#src[this.#at] : undefined;
    if (c === close) {
      this.#at++;
      return false;
    }
    if (c !== ',') this.#fail(`expected \`,\` or \`${close}\`, got ${this.#got()}`);
    this.#at++;
    return true;
  }

  #object(depth: number): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    this.#skip();
    if (this.#at < this.#end && this.#src[this.#at] === '}') {
      this.#at++;
      return out;
    }
    do {
      this.#skip();
      if (!this.#isQuote()) this.#fail(`expected a string key, got ${this.#got()}`);
      const keyAt = this.#at;
      const key = this.#string();
      this.#skip();
      if (this.#at >= this.#end || this.#src[this.#at] !== ':')
        this.#fail(`expected \`:\`, got ${this.#got()}`);
      this.#at++;
      const value = this.value(depth + 1);
      if (UNSAFE_KEYS.has(key)) this.#unsafe.push([key, keyAt]);
      else out[key] = value;
    } while (this.#step('}'));
    return out;
  }

  #array(depth: number): unknown[] {
    const out: unknown[] = [];
    this.#skip();
    if (this.#at < this.#end && this.#src[this.#at] === ']') {
      this.#at++;
      return out;
    }
    do {
      out.push(this.value(depth + 1));
    } while (this.#step(']'));
    return out;
  }

  #escape(): string {
    const s = this.#src;
    const at = this.#at;
    const e = s[at + 1] ?? '';
    if (e === 'u') {
      const hex = s.slice(at + 2, at + 6);
      if (at + 6 > this.#end || !/^[0-9a-fA-F]{4}$/.test(hex))
        this.#fail('`\\u` needs four hex digits');
      this.#at = at + 6;
      return String.fromCharCode(parseInt(hex, 16));
    }
    if (e in ESCAPES && at + 1 < this.#end) {
      this.#at = at + 2;
      return ESCAPES[e]!;
    }
    this.#fail('unknown escape sequence');
  }

  #string(): string {
    const s = this.#src;
    const open = this.#at++;
    let out = '';
    let run = this.#at;
    for (;;) {
      const at = this.#at;
      if (at >= this.#end) this.#fail('the string is never closed', open);
      const c = s.charCodeAt(at);
      if (c === DQUOTE || c === APOSTROPHE) {
        this.#at = at + 1;
        return out + s.slice(run, at);
      }
      if (c === LF || c === CR) this.#fail('line breaks in strings must be written as `\\n`');
      if (c < SPACE) this.#fail('control characters in strings must be escaped');
      if (c !== BACKSLASH) {
        this.#at++;
        continue;
      }
      out += s.slice(run, at) + this.#escape();
      run = this.#at;
    }
  }

  #digits(): void {
    const start = this.#at;
    while (this.#at < this.#end) {
      const c = this.#src.charCodeAt(this.#at);
      if (c < DIGIT_0 || c > DIGIT_9) break;
      this.#at++;
    }
    if (this.#at === start) this.#fail('expected a digit');
  }

  private number(): number {
    const s = this.#src;
    const start = this.#at;
    if (s[this.#at] === '-') this.#at++;
    if (this.#at < this.#end && s[this.#at] === '0') this.#at++;
    else this.#digits();
    if (this.#at < this.#end && s[this.#at] === '.') {
      this.#at++;
      this.#digits();
    }
    if (this.#at < this.#end && (s[this.#at] === 'e' || s[this.#at] === 'E')) {
      this.#at++;
      if (this.#at < this.#end && (s[this.#at] === '+' || s[this.#at] === '-')) this.#at++;
      this.#digits();
    }
    return Number(s.slice(start, this.#at));
  }
}
