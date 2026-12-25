/**
 * Value conversion for the block parser (parser-method §3): v12 `blockDB.ts`'s shape and edge
 * decoding and `addStyleClass`, and AST id escaping (D448).
 */
import { AT, CR, GT, HASH, isSpace, Kind, LF, PERCENT, TAB } from '@mermaid-js/core/parser-kit';
import type { AstNode, Range, TokenStream } from '@mermaid-js/core/parser-kit';
import { ID_CONTROL, ID_RESERVED, idEscaper } from '@mermaid-js/shared/parser/support';
import type { BlockArrowType, BlockType } from '../model.ts';

const SHAPES: Readonly<Record<string, BlockType>> = {
  '[]': 'square',
  '()': 'round',
  '(())': 'circle',
  '>]': 'rect_left_inv_arrow',
  '{}': 'diamond',
  '{{}}': 'hexagon',
  '([])': 'stadium',
  '[[]]': 'subroutine',
  '[()]': 'cylinder',
  '((()))': 'doublecircle',
  '[//]': 'lean_right',
  '[\\\\]': 'lean_left',
  '[/\\]': 'trapezoid',
  '[\\/]': 'inv_trapezoid',
  '<[]>': 'block_arrow',
};

/** v12 `typeStr2Type`: a shape's opener and closer; any other pair (or none) is `na`. */
export const shapeType = (typeStr: string | undefined): BlockType =>
  (typeStr !== undefined && Object.hasOwn(SHAPES, typeStr) ? SHAPES[typeStr] : undefined) ?? 'na';

const CODE_DASH = 45;
const CODE_DOT = 46;
const CODE_LT = 60;
const CODE_EQ = 61;
const CODE_GT = 62;
const CODE_O = 111;
const CODE_X = 120;

function arrowEndCode(c: number): BlockArrowType {
  if (c === CODE_GT) return 'arrow_point';
  if (c === CODE_X) return 'arrow_cross';
  if (c === CODE_O) return 'arrow_circle';
  return '';
}

function arrowStartCode(c: number): BlockArrowType {
  if (c === CODE_LT) return 'arrow_point';
  if (c === CODE_X) return 'arrow_cross';
  if (c === CODE_O) return 'arrow_circle';
  return 'arrow_open';
}

/** v12 `edgeStrToEdgeData`: the arrowhead at the end, from the link's last character. */
export function arrowEnd(link: string): BlockArrowType {
  let e = link.length;
  while (e > 0 && isSpace(link.charCodeAt(e - 1))) e--;
  return e > 0 ? arrowEndCode(link.charCodeAt(e - 1)) : '';
}

/** v12 `edgeStrToEdgeStartData`: the arrowhead at the start, from the link's first character. */
export function arrowStart(link: string): BlockArrowType {
  let s = 0;
  const n = link.length;
  while (s < n && isSpace(link.charCodeAt(s))) s++;
  return s < n ? arrowStartCode(link.charCodeAt(s)) : 'arrow_open';
}

/** Outer (`labelRange`, quotes included) and inner (`labelTextRange`) spans of a block label token (D887). */
export function labelSpan(
  t: TokenStream,
  tok: number,
  openKind: number,
  closeKind: number
): { labelRange: Range; labelTextRange: Range } {
  const textRange: Range = { start: t.start[tok] ?? 0, end: t.end[tok] ?? 0 };
  let open = tok - 1;
  while (open >= 0) {
    const k = t.kind[open] ?? 0;
    if (k === openKind) break;
    if (k !== Kind.Comment && k !== Kind.Directive && k !== Kind.Space) {
      open = -1;
      break;
    }
    open--;
  }
  let close = tok + 1;
  while (close < t.length) {
    const k = t.kind[close] ?? 0;
    if (k === closeKind) break;
    if (k !== Kind.Comment && k !== Kind.Directive && k !== Kind.Space) {
      close = -1;
      break;
    }
    close++;
  }
  const start = open >= 0 ? (t.start[open] ?? textRange.start) : textRange.start;
  const end = close >= 0 && close < t.length ? (t.end[close] ?? textRange.end) : textRange.end;
  return { labelRange: { start, end }, labelTextRange: textRange };
}

/** `prefix:key`, then `prefix:key@2`, `@3`, … (D448, pitfall 9): each mention's AST id. */
export class MentionIds {
  private readonly seen = new Map<string, number>();

  next(prefix: string, key: string): { id: string; n: number } {
    const id = `${prefix}:${key}`;
    const n = (this.seen.get(id) ?? 0) + 1;
    this.seen.set(id, n);
    return { id: n === 1 ? id : `${id}@${n}`, n };
  }
}

/** Track first block node per name and update `labelSource` on merged labeled mentions (D887). */
export function trackBlockLabel<N extends AstNode>(
  firsts: Map<string, N>,
  name: string,
  node: N,
  n: number,
  label: string | undefined,
  allowEmpty: boolean
): void {
  if (n === 1) firsts.set(name, node);
  else if (
    node.labelRange &&
    label !== undefined &&
    label !== name &&
    (allowEmpty || label !== '')
  ) {
    const first = firsts.get(name);
    if (first) first.labelSource = node.id;
  }
}

/** v12 `edgeStrToThickness`. */
export const thickness = (link: string): 'normal' | 'thick' =>
  link.includes('==') ? 'thick' : 'normal';

/** v12 `edgeStrToPattern`. */
export const pattern = (link: string): 'solid' | 'dotted' =>
  link.includes('.-') ? 'dotted' : 'solid';

/** Decoded arrowhead, thickness and pattern of an edge link. */
export interface DecodedLink {
  readonly arrowTypeStart: BlockArrowType;
  readonly arrowTypeEnd: BlockArrowType;
  readonly thickness: 'normal' | 'thick';
  readonly pattern: 'solid' | 'dotted';
}

const ARROW_NORMAL_POINT: DecodedLink = {
  arrowTypeStart: 'arrow_open',
  arrowTypeEnd: 'arrow_point',
  thickness: 'normal',
  pattern: 'solid',
};

const FLAG_THICK = 1;
const FLAG_DOTTED = 2;

function isNormalPoint(link: string, s: number, e: number): boolean {
  return (
    e - s === 3 &&
    link.charCodeAt(s) === CODE_DASH &&
    link.charCodeAt(s + 1) === CODE_DASH &&
    link.charCodeAt(s + 2) === CODE_GT
  );
}

function linkBodyFlags(link: string, s: number, e: number): number {
  let flags = 0;
  for (let i = s; i < e - 1; i++) {
    const c = link.charCodeAt(i);
    const next = link.charCodeAt(i + 1);
    if (c === CODE_EQ && next === CODE_EQ) flags |= FLAG_THICK;
    else if (c === CODE_DOT && next === CODE_DASH) flags |= FLAG_DOTTED;
  }
  return flags;
}

/** Decode start/end arrowheads, thickness and pattern of `link` in one pass with no trim copy. */
export function decodeLink(link: string): DecodedLink {
  let s = 0;
  let e = link.length;
  while (s < e && isSpace(link.charCodeAt(s))) s++;
  while (e > s && isSpace(link.charCodeAt(e - 1))) e--;
  if (isNormalPoint(link, s, e)) return ARROW_NORMAL_POINT;
  const flags = linkBodyFlags(link, s, e);
  return {
    arrowTypeStart: s < e ? arrowStartCode(link.charCodeAt(s)) : 'arrow_open',
    arrowTypeEnd: s < e ? arrowEndCode(link.charCodeAt(e - 1)) : '',
    thickness: (flags & FLAG_THICK) !== 0 ? 'thick' : 'normal',
    pattern: (flags & FLAG_DOTTED) !== 0 ? 'dotted' : 'solid',
  };
}

/**
 * v12 `addStyleClass`'s reading of a `classDef`'s styles: split at `,`, the first `;` of each
 * removed and trimmed; one with `color` in it is also a text style, `fill` → `bgFill` and then
 * `color` → `fill` (first occurrences, as v12's `replace`).
 */
export function classStyles(css: string): { styles: string[]; textStyles: string[] } {
  const styles: string[] = [];
  const textStyles: string[] = [];
  for (const attrib of css.split(',')) {
    const semi = attrib.indexOf(';');
    const fixed = (semi === -1 ? attrib : attrib.slice(0, semi) + attrib.slice(semi + 1)).trim();
    if (attrib.includes('color'))
      textStyles.push(fixed.replace('fill', 'bgFill').replace('color', 'fill'));
    styles.push(fixed);
  }
  return { styles, textStyles };
}

/**
 * `%`, `>`, `@` and `#` percent-encoded (the separators of block AST ids), and so are the
 * characters XML 1.0 cannot hold (C0 controls but tab, LF and CR; DEL; lone surrogates; U+FFFE,
 * U+FFFF). Two hex digits up to U+007F, four above, so the encoding stays one-to-one.
 */
const SPACE_CODE = 0x20;
const DEL = 0x7f;
const SURROGATE_FIRST = 0xd800;
const SURROGATE_LAST = 0xdfff;
const NON_CHAR_FIRST = 0xfffe;

const slowEsc = /* @__PURE__ */ idEscaper(`${ID_RESERVED}${ID_CONTROL}`);

const isReserved = (c: number): boolean => c === PERCENT || c === GT || c === AT || c === HASH;

function isEscapedChar(c: number): boolean {
  if (c >= SPACE_CODE && c < DEL) return isReserved(c);
  if (c < SPACE_CODE) return c !== TAB && c !== LF && c !== CR;
  return c === DEL || (c >= SURROGATE_FIRST && c <= SURROGATE_LAST) || c >= NON_CHAR_FIRST;
}

function needsEsc(name: string): boolean {
  for (let i = 0; i < name.length; i++) {
    if (isEscapedChar(name.charCodeAt(i))) return true;
  }
  return false;
}

/** An id as it goes into an AST id. */
export function esc(name: string): string {
  return needsEsc(name) ? slowEsc(name) : name;
}

/** Outer (`labelRange`, quotes included) and inner (`labelTextRange`) spans of a block label token (D887). */
export function labelSpan(
  t: TokenStream,
  tok: number,
  openKind: number,
  closeKind: number
): { labelRange: Range; labelTextRange: Range } {
  const textRange: Range = { start: t.start[tok] ?? 0, end: t.end[tok] ?? 0 };
  let open = tok - 1;
  while (open >= 0) {
    const k = t.kind[open] ?? 0;
    if (k === openKind) break;
    if (k !== Kind.Comment && k !== Kind.Directive && k !== Kind.Space) {
      open = -1;
      break;
    }
    open--;
  }
  let close = tok + 1;
  while (close < t.length) {
    const k = t.kind[close] ?? 0;
    if (k === closeKind) break;
    if (k !== Kind.Comment && k !== Kind.Directive && k !== Kind.Space) {
      close = -1;
      break;
    }
    close++;
  }
  const start = open >= 0 ? (t.start[open] ?? textRange.start) : textRange.start;
  const end = close >= 0 && close < t.length ? (t.end[close] ?? textRange.end) : textRange.end;
  return { labelRange: { start, end }, labelTextRange: textRange };
}

/** Track first block node per name and update `labelSource` on merged labeled mentions (D887). */
export function trackBlockLabel<N extends AstNode>(
  firsts: Map<string, N>,
  name: string,
  node: N,
  isFirst: boolean,
  label: string | undefined,
  allowEmpty: boolean
): void {
  if (isFirst) firsts.set(name, node);
  else if (
    node.labelRange &&
    label !== undefined &&
    label !== name &&
    (allowEmpty || label !== '')
  ) {
    const first = firsts.get(name);
    if (first) first.labelSource = node.id;
  }
}
