import { Kind, lineEnd, newlineAt, TokenWriter } from '@mermaid-js/core/parser-kit';
import type { Range, TokenStream } from '@mermaid-js/core/parser-kit';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';
import { T } from './tokens.ts';

function commentStart(src: string, start: number, end: number): number {
  let quoted = false;
  let bracketed = false;
  for (let i = start; i < end; i++) {
    if (bracketed) {
      if (src[i] === ']') bracketed = false;
    } else if (src[i] === '"') quoted = !quoted;
    else if (!quoted && src[i] === '[') bracketed = true;
    else if (!quoted && src[i] === '%' && src[i + 1] === '%') return i;
  }
  return end;
}

function lineKind(text: string, state: { headerSeen: boolean }): number {
  if (text === 'orgchart-beta' || (text === 'orgchart' && !state.headerSeen)) {
    state.headerSeen = true;
    return T.Header;
  }
  if (/^title[\t ]+/.test(text)) return T.Title;
  if (/^accTitle[\t ]*:/.test(text)) return T.AccTitle;
  if (/^accDescr[\t ]*:/.test(text)) return T.AccDescr;
  return T.Node;
}

function writeLine(out: TokenWriter, src: string, start: number, end: number, kind: number): void {
  const content = src.slice(start, end);
  if (kind !== T.Node || !/^staff(?:[\t ]|$)/.test(content)) {
    if (end > start) out.push(kind, start, end);
    return;
  }
  out.push(T.Staff, start, start + 5);
  let labelStart = start + 5;
  while (labelStart < end && (src[labelStart] === ' ' || src[labelStart] === '\t')) labelStart++;
  if (labelStart > start + 5) out.push(Kind.Space, start + 5, labelStart);
  if (labelStart < end) out.push(T.Node, labelStart, end);
}

function startsDescriptionBlock(src: string, start: number, end: number): boolean {
  if (!src.startsWith('accDescr', start)) return false;
  let next = start + 'accDescr'.length;
  while (next < end && (src[next] === ' ' || src[next] === '\t')) next++;
  return src[next] === '{';
}

function writeContent(
  out: TokenWriter,
  src: string,
  start: number,
  end: number,
  state: { headerSeen: boolean }
): number {
  if (src.startsWith('%%', start)) {
    out.push(Kind.Comment, start, end);
    return end;
  }
  if (startsDescriptionBlock(src, start, end)) {
    const close = src.indexOf('}', start);
    const blockEnd = close < 0 ? src.length : close + 1;
    out.push(T.AccDescr, start, blockEnd);
    return blockEnd;
  }
  const line = src.slice(start, end);
  if (/^(?:title[\t ]+|accTitle[\t ]*:|accDescr[\t ]*:)/.test(line)) {
    const content = line.trimEnd();
    const kind = lineKind(line, state);
    const length = kind === T.Title && content === 'title' ? 'title '.length : content.length;
    writeLine(out, src, start, start + length, kind);
    return end;
  }
  const comment = commentStart(src, start, end);
  const content = src.slice(start, comment).trimEnd();
  writeLine(out, src, start, start + content.length, lineKind(content, state));
  if (comment < end) out.push(Kind.Comment, comment, end);
  return end;
}

function writeIndentedLine(
  out: TokenWriter,
  src: string,
  start: number,
  end: number,
  directive: Range | undefined,
  state: { headerSeen: boolean }
): number {
  let p = start;
  while (p < end && (src[p] === ' ' || src[p] === '\t')) p++;
  if (p > start) out.push(Kind.Space, start, p);
  if (p === end || (directive && p >= directive.start && p < directive.end)) return p;
  return writeContent(out, src, p, end, state);
}

export function lexOrgChart(src: string, pre: PreprocessResult): TokenStream {
  const out = new TokenWriter();
  let p = pre.bodyStart;
  let end = p;
  let directive = 0;
  const state = { headerSeen: false };
  while (p < src.length) {
    const range = pre.directives[directive]?.range;
    if (range && range.end <= p) {
      directive++;
      continue;
    }
    if (range && p >= range.start && p < range.end) {
      out.push(Kind.Directive, p, range.end);
      p = range.end;
      continue;
    }
    const newline = newlineAt(src, p);
    if (newline) {
      out.push(Kind.Newline, p, p + newline);
      p += newline;
      continue;
    }
    if (p >= end) end = lineEnd(src, p);
    p = writeIndentedLine(out, src, p, end, range, state);
  }
  return out.finish(src);
}
