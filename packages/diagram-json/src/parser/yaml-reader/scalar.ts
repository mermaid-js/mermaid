/**
 * Scalar helpers (plain numbers, quoted/block scalars) for the YAML diagram reader.
 */
import { CR, LF, SPACE, TAB } from '@mermaid-js/core/parser-kit';
import type { YamlValue } from './nodes.ts';
import { ESCAPES, HEX_ESCAPE_LENGTH, fold, leading, lf } from './text.ts';

const RE_INT = /^[-+]?(?:0|[1-9][0-9]*)$/;
const RE_HEX = /^[-+]?0x[0-9a-fA-F]+$/;
const RE_OCT = /^[-+]?0o[0-7]+$/;
const RE_BIN = /^[-+]?0b[01]+$/;
const RE_FLOAT = /^[-+]?(?:[0-9][0-9]*(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][-+]?[0-9]+)?$/;
const RE_INF = /^[-+]?\.(?:inf|Inf|INF)$/;
const RE_NAN = /^\.(?:nan|NaN|NAN)$/;
const RE_LEADING_BLANK = /^[ \t]/;
const RE_INDENT_DIGIT = /[1-9]/;

/** The number a plain scalar spells (YAML 1.2 core schema ints, floats, .inf, .nan), if any. */
export function plainNumber(s: string): number | undefined {
  if (RE_INT.test(s) || RE_FLOAT.test(s)) return Number(s);
  if (RE_HEX.test(s) || RE_OCT.test(s) || RE_BIN.test(s)) {
    const neg = s.startsWith('-');
    const v = Number(neg || s.startsWith('+') ? s.slice(1) : s);
    return neg ? -v : v;
  }
  if (RE_INF.test(s)) return s.startsWith('-') ? -Infinity : Infinity;
  if (RE_NAN.test(s)) return NaN;
  return undefined;
}

/** The value of a double-quoted scalar's body: folded, with escapes resolved. */
export function unescapeDouble(body: string, fail: (message: string) => never): string {
  if (!body.includes('\\')) return fold(body);
  let out = '';
  const s = fold(lf(body).replace(/\\\n[ \t]*/g, ''));
  for (let i = 0; i < s.length; i++) {
    const ch = s[i] ?? '';
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const e = s[++i] ?? '';
    if (e === 'x' || e === 'u' || e === 'U') {
      const len = HEX_ESCAPE_LENGTH[e];
      const hex = s.slice(i + 1, i + 1 + len);
      const code = /^[0-9a-fA-F]+$/.test(hex) && hex.length === len ? parseInt(hex, 16) : NaN;
      if (!(code <= 0x10ffff)) fail('invalid escape sequence in a double quoted value');
      out += String.fromCodePoint(code);
      i += len;
    } else if (e in ESCAPES) {
      out += ESCAPES[e];
    } else {
      fail('unknown escape sequence in a double quoted value');
    }
  }
  return out;
}

function formatBlockScalar(
  out: string[],
  trailing: number,
  folded: boolean,
  chomp: string
): string {
  let text: string;
  if (folded) {
    text = '';
    for (let i = 0; i < out.length; i++) {
      const cur = out[i] ?? '';
      if (i > 0) {
        const prev = out[i - 1] ?? '';
        if (cur === '') text += '\n';
        else if (prev !== '') {
          text += RE_LEADING_BLANK.test(prev) || RE_LEADING_BLANK.test(cur) ? '\n' : ' ';
        }
      }
      text += cur;
    }
  } else {
    text = out.join('\n');
  }
  if (out.length === 0) return chomp === '+' ? '\n'.repeat(trailing) : '';
  if (chomp === '-') return text;
  if (chomp === '+') return text + '\n'.repeat(trailing + 1);
  return text + '\n';
}

/** Read a literal (`|`) or folded (`>`) block scalar starting at line `from`. */
export function readBlockScalar(
  lines: readonly string[],
  at: readonly number[],
  from: number,
  header: string,
  parentIndent: number,
  printable: (start: number, end: number) => void
): [string, number] {
  const folded = header.startsWith('>');
  let chomp = '';
  if (header.includes('-')) chomp = '-';
  else if (header.includes('+')) chomp = '+';
  const explicit = RE_INDENT_DIGIT.exec(header);
  let indent = explicit ? parentIndent + Number(explicit[0]) : -1;
  const out: string[] = [];
  let idx = from;
  while (idx < lines.length) {
    const line = lines[idx] ?? '';
    if (line.trim() === '') {
      out.push('');
      idx++;
      continue;
    }
    const k = leading(line);
    if (indent === -1) {
      if (k <= parentIndent) break;
      indent = k;
    }
    if (k < indent) break;
    const lineAt = at[idx] ?? 0;
    printable(lineAt, lineAt + line.length);
    out.push(line.slice(indent));
    idx++;
  }
  let trailing = 0;
  while (out.at(-1) === '') {
    out.pop();
    trailing++;
  }
  return [formatBlockScalar(out, trailing, folded, chomp), idx];
}

/** Value of a trimmed plain scalar, failing on reserved or unsupported leading indicators. */
export function plainScalarValue(
  raw: string,
  noAnchors: string,
  fail: (message: string) => never
): YamlValue {
  const s = raw.trim();
  if (s === '' || s === '~' || s === 'null' || s === 'Null' || s === 'NULL') return null;
  if (s === 'true' || s === 'True' || s === 'TRUE') return true;
  if (s === 'false' || s === 'False' || s === 'FALSE') return false;
  const c = s[0] ?? '';
  if (c === '!' || c === '&' || c === '*') fail(noAnchors);
  if (c === '@' || c === '`') fail(`\`${c}\` is reserved and cannot start a plain value`);
  if (c !== '-' && c !== '+' && c !== '.' && (c < '0' || c > '9')) return s;
  return plainNumber(s) ?? s;
}

function checkQuotedChars(
  s: string,
  start: number,
  end: number,
  fail: (message: string, at: number) => never
): void {
  for (let i = start; i < end; i++) {
    const c = s.charCodeAt(i);
    if (c < SPACE && c !== TAB && c !== LF && c !== CR) fail('expected valid JSON character', i);
  }
}

/** Read a double-quoted scalar starting at `open` up to `limit`, returning `[value, nextOffset]`. */
export function readDoubleQuoted(
  s: string,
  open: number,
  limit: number,
  fail: (message: string, at: number) => never
): [string, number] {
  let end = open + 1;
  while (end < limit && s[end] !== '"') end += s[end] === '\\' ? 2 : 1;
  if (end >= limit) fail('this double quoted value is never closed', open);
  checkQuotedChars(s, open + 1, end, fail);
  return [unescapeDouble(s.slice(open + 1, end), (msg) => fail(msg, open)), end + 1];
}

/** Read a single-quoted scalar starting at `open` up to `limit`, returning `[value, nextOffset]`. */
export function readSingleQuoted(
  s: string,
  open: number,
  limit: number,
  fail: (message: string, at: number) => never
): [string, number] {
  let end = open + 1;
  while (end < limit) {
    if (s[end] === "'") {
      if (s[end + 1] !== "'") break;
      end++;
    }
    end++;
  }
  if (end >= limit) fail('this single quoted value is never closed', open);
  checkQuotedChars(s, open + 1, end, fail);
  return [fold(s.slice(open + 1, end)).replace(/''/g, "'"), end + 1];
}
