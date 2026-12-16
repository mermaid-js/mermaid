import { Kind, lineEnd, newlineAt, TokenWriter } from '@mermaid-js/core/parser-kit';
import type { TokenStream } from '@mermaid-js/core/parser-kit';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';
import { T } from './tokens.ts';

function commentStart(src: string, start: number, end: number): number {
  let quoted = false;
  let bracketed = false;
  for (let i = start; i < end; i++) {
    if (src[i] === '"') quoted = !quoted;
    else if (!quoted && src[i] === '[') bracketed = true;
    else if (!quoted && src[i] === ']') bracketed = false;
    else if (!quoted && !bracketed && src[i] === '%' && src[i + 1] === '%') return i;
  }
  return end;
}

function lineKind(text: string): number {
  if (text === 'orgchart-beta') return T.Header;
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

export function lexOrgChart(src: string, pre: PreprocessResult): TokenStream {
  const out = new TokenWriter();
  let p = pre.bodyStart;
  let directive = 0;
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
    const start = p;
    const end = lineEnd(src, p);
    while (p < end && (src[p] === ' ' || src[p] === '\t')) p++;
    if (p > start) out.push(Kind.Space, start, p);
    if (p === end) continue;
    if (range && p >= range.start && p < range.end) continue;
    if (src.startsWith('%%', p)) {
      out.push(Kind.Comment, p, end);
      p = end;
      continue;
    }
    const line = src.slice(p, end);
    if (/^accDescr[\t ]*\{/.test(line)) {
      const close = src.indexOf('}', p);
      const blockEnd = close < 0 ? src.length : close + 1;
      out.push(T.AccDescr, p, blockEnd);
      p = blockEnd;
      continue;
    }
    const comment = commentStart(src, p, end);
    const content = src.slice(p, comment).trimEnd();
    const tokenEnd = p + content.length;
    const kind = lineKind(content);
    writeLine(out, src, p, tokenEnd, kind);
    if (comment < end) out.push(Kind.Comment, comment, end);
    p = end;
  }
  return out.finish(src);
}
