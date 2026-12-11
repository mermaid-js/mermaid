/**
 * Finds skipped, conditional-skip, todo, expected-to-fail and runtime-skipped tests in a spec
 * file (#695, #1506).
 *
 * Declaration forms matched at line start:
 * - `(describe|it|test).(skip|todo|fails)(...)`
 * - `(describe|it|test).(skipIf|runIf)(cond)(...)`
 * - chained `.each(...)` (or tagged-template `.each`), `.for(...)`, `.concurrent` and `.sequential`
 *
 * Runtime forms matched anywhere outside strings and comments:
 * - `ctx.skip(...)` and `context.skip(...)`, keyed by the enclosing test or suite title
 *   (falling back to `'ctx.skip()'` outside any test or suite).
 */

const TEST_HEAD = /^\s*(describe|it|test)\b/;
const MODIFIER = /^\.(skipIf|runIf|skip|todo|fails|each|for|concurrent|sequential)\b/;
const RUNTIME_SKIP = /\b(?:ctx|context)\.skip\s*\(/g;
const BLOCK_BOUNDARY =
  /^(?:[})]|\b(?:function|async\s+function|beforeEach|beforeAll|afterEach|afterAll|class|export)\b)/;

interface TestHeader {
  readonly skipped: boolean;
  readonly title: string;
}

interface LineInfo {
  readonly indent: number;
  readonly code: string;
  readonly header: TestHeader | undefined;
}

const isQuote = (ch: string | undefined): boolean => ch === "'" || ch === '"' || ch === '`';

function skipSpaces(text: string, from: number): number {
  let i = from;
  while (i < text.length && /\s/.test(text[i]!)) i += 1;
  return i;
}

/** Index just past the quoted or template string starting at `from`. */
function skipString(text: string, from: number): number {
  const quote = text[from];
  let i = from + 1;
  while (i < text.length) {
    if (text[i] === '\\') i += 2;
    else if (text[i] === quote) return i + 1;
    else i += 1;
  }
  return i;
}

function skipLineComment(text: string, from: number): number {
  const nl = text.indexOf('\n', from + 2);
  return nl < 0 ? text.length : nl + 1;
}

function bracketDelta(text: string, i: number, open: '(' | '<', close: ')' | '>'): number {
  const ch = text[i];
  if (ch === open) return 1;
  if (ch !== close) return 0;
  return close === '>' && text[i - 1] === '=' ? 0 : -1;
}

function skipTrivial(text: string, i: number): number | undefined {
  if (isQuote(text[i])) return skipString(text, i);
  if (text[i] === '/' && text[i + 1] === '/') return skipLineComment(text, i);
  return undefined;
}

/** Index just past balanced `(...)` or `<...>` starting at `from`, or -1 if unmatched. */
function skipBalanced(text: string, from: number, open: '(' | '<', close: ')' | '>'): number {
  let depth = 0;
  let i = from;
  while (i < text.length) {
    const next = skipTrivial(text, i);
    if (next !== undefined) {
      i = next;
      continue;
    }
    depth += bracketDelta(text, i, open, close);
    i += 1;
    if (depth === 0) return i;
  }
  return -1;
}

const skipParens = (text: string, from: number): number =>
  text[from] === '(' ? skipBalanced(text, from, '(', ')') : -1;

const skipTypeArgs = (text: string, from: number): number =>
  text[from] === '<' ? skipBalanced(text, from, '<', '>') : from;

/** The string literal at `from`, unescaped enough to name a test. */
function titleAt(text: string, from: number): string {
  const quote = text[from];
  if (!isQuote(quote)) return text.slice(from, from + 40);
  let end = from + 1;
  while (end < text.length && text[end] !== quote) end += text[end] === '\\' ? 2 : 1;
  return text.slice(from + 1, end).replaceAll(/\\(.)/g, '$1');
}

/** Advance past `.each`/`.for` optional type arguments and table argument. */
function skipEachArg(text: string, from: number): number {
  const afterTypes = skipTypeArgs(text, from);
  if (afterTypes < 0) return -1;
  const pos = skipSpaces(text, afterTypes);
  return text[pos] === '`' ? skipString(text, pos) : skipParens(text, pos);
}

const SKIP_MODS = new Set(['skip', 'todo', 'fails']);
const COND_MODS = new Set(['skipIf', 'runIf']);
const TABLE_MODS = new Set(['each', 'for']);

function stepModifier(text: string, mod: string, pos: number): { skipped: boolean; pos: number } {
  if (SKIP_MODS.has(mod)) return { skipped: true, pos };
  if (COND_MODS.has(mod)) return { skipped: true, pos: skipParens(text, pos) };
  if (TABLE_MODS.has(mod)) return { skipped: false, pos: skipEachArg(text, pos) };
  return { skipped: false, pos };
}

/** Parse a `describe|it|test` call header starting right after its keyword. */
function parseTestHeader(text: string, from: number): TestHeader | undefined {
  let pos = from;
  let skipped = false;
  for (;;) {
    pos = skipSpaces(text, pos);
    const m = MODIFIER.exec(text.slice(pos, pos + 20));
    if (m === null) break;
    const step = stepModifier(text, m[1]!, skipSpaces(text, pos + m[0].length));
    if (step.pos < 0) return undefined;
    skipped ||= step.skipped;
    pos = step.pos;
  }
  if (text[pos] !== '(') return undefined;
  return { skipped, title: titleAt(text, skipSpaces(text, pos + 1)) };
}

function stripBlockTail(line: string, from: number): { end: number; inBlock: boolean } {
  const close = line.indexOf('*/', from);
  return close < 0 ? { end: line.length, inBlock: true } : { end: close + 2, inBlock: false };
}

function noiseSpan(line: string, i: number): { end: number; opensBlock: boolean } | undefined {
  if (line[i] === '/' && line[i + 1] === '*' && line[i - 1] !== '\\')
    return { end: i + 2, opensBlock: true };
  if (isQuote(line[i])) return { end: skipString(line, i), opensBlock: false };
  return undefined;
}

/** Replace string literals and comments on `line` with spaces, tracking block-comment state. */
function stripLineNoise(line: string, inBlock: boolean): { code: string; inBlock: boolean } {
  let out = '';
  let i = 0;
  let block = inBlock;
  while (i < line.length) {
    if (block) {
      const tail = stripBlockTail(line, i);
      out += ' '.repeat(tail.end - i);
      i = tail.end;
      block = tail.inBlock;
      continue;
    }
    if (line[i] === '/' && line[i + 1] === '/') break;
    const span = noiseSpan(line, i);
    if (span !== undefined) {
      out += ' '.repeat(span.end - i);
      i = span.end;
      block = span.opensBlock;
      continue;
    }
    out += line[i]!;
    i += 1;
  }
  return { code: out, inBlock: block };
}

/** The title of the innermost `describe|it|test` call enclosing line `lineIdx`. */
function enclosingTitle(lines: readonly LineInfo[], lineIdx: number): string {
  const here = lines[lineIdx]!;
  if (here.header !== undefined) return here.header.title;
  let minIndent = here.indent;
  for (let i = lineIdx - 1; i >= 0; i -= 1) {
    const prev = lines[i]!;
    if (prev.indent >= minIndent) continue;
    if (prev.header !== undefined) return prev.header.title;
    if (BLOCK_BOUNDARY.test(prev.code.trimStart())) minIndent = prev.indent;
  }
  return 'ctx.skip()';
}

function scanLines(text: string): LineInfo[] {
  const rawLines = text.split('\n');
  const infos: LineInfo[] = [];
  let offset = 0;
  let inBlock = false;
  for (const raw of rawLines) {
    const { code, inBlock: nextBlock } = stripLineNoise(raw, inBlock);
    const match = TEST_HEAD.exec(code);
    const header = match ? parseTestHeader(text, offset + match[0].length) : undefined;
    const indent = raw.length - raw.trimStart().length;
    infos.push({ indent, code, header });
    offset += raw.length + 1;
    inBlock = nextBlock;
  }
  return infos;
}

/**
 * Every skipped, conditional-skip, todo, expected-to-fail and runtime-skipped test of a spec,
 * keyed `<title>` (`<title> #2` for a repeat).
 */
export function skipsIn(text: string): string[] {
  const lines = scanLines(text);
  const seen = new Map<string, number>();
  const record = (title: string): string => {
    const n = (seen.get(title) ?? 0) + 1;
    seen.set(title, n);
    return n === 1 ? title : `${title} #${n}`;
  };
  const titles: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (line.header?.skipped) titles.push(record(line.header.title));
    for (const _ of line.code.matchAll(RUNTIME_SKIP)) titles.push(record(enclosingTitle(lines, i)));
  }
  return titles;
}
