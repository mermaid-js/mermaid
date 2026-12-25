/** Small naming helpers of the state parser. */
import {
  COLON,
  CR,
  DQUOTE,
  labelRanges,
  LF,
  setLabel,
  trimmedRange,
} from '@mermaid-js/core/parser-kit';
import type { AstNode, Range } from '@mermaid-js/core/parser-kit';

/** The composite state a document is the body of. */
export interface Scope {
  name: string;
  depth: number;
}

/** The name a mention's AST id is built from: `[*]` is scoped to its composite. */
export function keyOf(name: string, scope: Scope | undefined, end: boolean | undefined): string {
  if (name !== '[*]') return name;
  return `${scope ? `${scope.name}/` : ''}[*]${end ? 'end' : 'start'}`;
}

/** How a message names the blank (or the end) at `at`. */
export function blankAt(src: string, at: number): string {
  const c = src.charCodeAt(at);
  if (Number.isNaN(c)) return 'end of the text';
  return c === LF || c === CR ? 'line break' : 'space';
}

/** v12's `trimColon`: a description without its `:`. */
export function trimColon(s: string): string {
  return s.startsWith(':') ? s.slice(1).trim() : s.trim();
}

/** The error for `state a b {` (v12's lexer threw "State name must be a single word"). */
export function multiWordMessage(name: string): string {
  const id = name.replace(/\s+/g, '_');
  return `A state name must be a single word, got \`${name}\`: write \`state "${name}" as ${id} {\` to show the words.`;
}

/** Set `labelRange` after an optional leading `:` (D887). */
export function setColonLabel(node: AstNode, src: string, r: Range): void {
  const start = r.start < r.end && src.charCodeAt(r.start) === COLON ? r.start + 1 : r.start;
  const lr = trimmedRange(src, { start, end: r.end });
  if (lr) setLabel(node, lr);
}

/** Set `labelRange`/`labelTextRange` for a state description/note token whose own range excludes `"` (D887). */
export function setQuotedLabel(node: AstNode, src: string, inner: Range): void {
  const hasQuotes =
    inner.start > 0 &&
    inner.end < src.length &&
    src.charCodeAt(inner.start - 1) === DQUOTE &&
    src.charCodeAt(inner.end) === DQUOTE;
  const outer: Range = hasQuotes ? { start: inner.start - 1, end: inner.end + 1 } : inner;
  setLabel(node, labelRanges(src, outer, { quotes: 'double', markdown: true }));
}

/** Record the first node per key and point its `labelSource` to later labeled mentions (D887). */
export function trackLabel<N extends AstNode>(firsts: Map<string, N>, key: string, node: N): void {
  const first = firsts.get(key);
  if (!first) firsts.set(key, node);
  else if (node.labelRange && first !== node) first.labelSource = node.id;
}

/** Set `labelRange`/`labelTextRange` from a `[…]` embed title token range (D887). */
export function setBracketLabel(node: AstNode, src: string, r: Range): void {
  const inner: Range = { start: r.start + 1, end: Math.max(r.start + 1, r.end - 1) };
  const res = labelRanges(src, inner, { quotes: 'double', markdown: true, trim: true });
  if (res.labelRange.end > res.labelRange.start) setLabel(node, res);
}

/** Tracks first AST nodes per state and composite key so later labels set `labelSource` (D887). */
export class StateLabels {
  readonly states = new Map<string, AstNode>();
  readonly composites = new Map<string, AstNode>();

  state(key: string, node: AstNode): void {
    trackLabel(this.states, key, node);
  }

  composite(key: string, node: AstNode, src?: string, descrRange?: Range): void {
    if (src !== undefined && descrRange !== undefined) setQuotedLabel(node, src, descrRange);
    trackLabel(this.composites, key, node);
  }

  embed(key: string, node: AstNode, src: string, titleRange: Range | undefined): void {
    if (titleRange) setBracketLabel(node, src, titleRange);
    this.state(key, node);
  }

  colonState(node: AstNode, src: string, r: Range, key: string): void {
    setColonLabel(node, src, r);
    this.state(key, node);
  }

  quotedState(node: AstNode, src: string, r: Range, key: string): void {
    setQuotedLabel(node, src, r);
    this.state(key, node);
  }
}
