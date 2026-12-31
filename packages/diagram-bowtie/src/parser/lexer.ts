import { Kind, TokenWriter, isDigit, isLetter, lineEnd } from '@mermaid-js/core/parser-kit';
import type { Range, TokenStream } from '@mermaid-js/core/parser-kit';
import { KEYWORDS, T } from './tokens.ts';

interface Lexeme {
  readonly kind: number;
  readonly end: number;
}

/** Consume one quoted JSON string without normalising source offsets. */
function quoted(src: string, from: number): Lexeme {
  let escaped = false;
  for (let at = from + 1; at < src.length; at++) {
    const ch = src[at];
    if (ch === '\r' || ch === '\n') return { kind: Kind.Error, end: at };
    if (!escaped && ch === '"') return { kind: T.String, end: at + 1 };
    if (!escaped && ch === '\\') escaped = true;
    else escaped = false;
  }
  return { kind: Kind.Error, end: src.length };
}

/** A comment outside quotes ends a single-line title or description. */
function textEnd(src: string, from: number): number {
  const end = lineEnd(src, from);
  let inQuotes = false;
  let escaped = false;
  for (let at = from; at < end; at++) {
    const ch = src[at];
    if (!escaped && ch === '"') inQuotes = !inQuotes;
    if (!inQuotes && src.startsWith('%%', at)) return at;
    if (!escaped && ch === '\\') escaped = true;
    else escaped = false;
  }
  return end;
}

function textStatement(src: string, from: number): Lexeme | undefined {
  const description = punctuationAfter(src, from, 'accDescr');
  if (description === '{') {
    const end = src.indexOf('}', from);
    return { kind: end < 0 ? Kind.Error : T.AccDescr, end: end < 0 ? src.length : end + 1 };
  }
  if (description === ':') return { kind: T.AccDescr, end: textEnd(src, from) };
  if (punctuationAfter(src, from, 'accTitle') === ':')
    return { kind: T.AccTitle, end: textEnd(src, from) };
  const afterTitle = src[from + 'title'.length];
  if (src.startsWith('title', from) && (afterTitle === ' ' || afterTitle === '\t')) {
    return { kind: T.Title, end: textEnd(src, from) };
  }
  return undefined;
}

function punctuationAfter(src: string, from: number, keyword: string): string | undefined {
  if (!src.startsWith(keyword, from)) return undefined;
  let at = from + keyword.length;
  while (src[at] === ' ' || src[at] === '\t') at++;
  return src[at];
}

function wordEnd(src: string, from: number): number {
  let at = from;
  while (at < src.length) {
    const code = src.charCodeAt(at);
    if (!isLetter(code) && !isDigit(code) && src[at] !== '_' && src[at] !== '-') break;
    at++;
  }
  return at;
}

function trivia(src: string, from: number): Lexeme | undefined {
  const ch = src[from];
  if (ch === '\r' || ch === '\n') {
    return { kind: Kind.Newline, end: from + (src.startsWith('\r\n', from) ? 2 : 1) };
  }
  if (ch === ' ' || ch === '\t') {
    let end = from + 1;
    while (src[end] === ' ' || src[end] === '\t') end++;
    return { kind: Kind.Space, end };
  }
  if (src.startsWith('%%{', from)) {
    const end = src.indexOf('}%%', from + 3);
    return { kind: Kind.Directive, end: end < 0 ? src.length : end + 3 };
  }
  if (src.startsWith('%%', from)) return { kind: Kind.Comment, end: lineEnd(src, from) };
  return undefined;
}

function next(src: string, from: number): Lexeme {
  const prefix = trivia(src, from) ?? textStatement(src, from);
  if (prefix) return prefix;
  const ch = src[from];
  if (ch === '"') return quoted(src, from);
  if (src.startsWith('-->', from)) return { kind: T.Arrow, end: from + 3 };
  if (isLetter(src.charCodeAt(from))) {
    const end = wordEnd(src, from);
    const value = src.slice(from, end);
    const kind = Object.hasOwn(KEYWORDS, value) ? KEYWORDS[value] : T.Id;
    return { kind: kind ?? T.Id, end };
  }
  return { kind: Kind.Error, end: from + 1 };
}

/** The original text is retained; CRLF is one token and offsets stay unchanged. */
export function lexBowtie(src: string, from = 0, directives: readonly Range[] = []): TokenStream {
  const writer = new TokenWriter();
  let dir = 0;
  for (let at = from; at < src.length; ) {
    while (dir < directives.length && directives[dir]!.end <= at) dir++;
    const directive = directives[dir];
    const token =
      directive && directive.start === at
        ? { kind: Kind.Directive, end: directive.end }
        : next(src, at);
    writer.push(token.kind, at, token.end);
    at = token.end;
  }
  return writer.finish(src);
}
