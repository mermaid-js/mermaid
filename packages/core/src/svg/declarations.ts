/**
 * Mermaid style statements, loaded with the diagrams that read them. Theme variables use the
 * same value checks without pulling the declaration parser into the entry (R-PERF-8).
 */
import type { Attrs, Warn } from './types.ts';
import {
  BLEND_MODES,
  PROPERTIES,
  RE_LENGTH,
  RE_NUMBER,
  checkCssColor,
  checkLength,
  fontFamilyValue,
  declarationValue,
  isSafeStyleValue,
  type Kind,
  type Target,
} from './style.ts';

const FONT_SIZES: ReadonlySet<string> = new Set([
  'xx-small',
  'x-small',
  'small',
  'medium',
  'large',
  'x-large',
  'xx-large',
  'smaller',
  'larger',
]);
const WEIGHTS: ReadonlySet<string> = new Set([
  'normal',
  'bold',
  'bolder',
  'lighter',
  '100',
  '200',
  '300',
  '400',
  '500',
  '600',
  '700',
  '800',
  '900',
]);
const DECORATIONS: ReadonlySet<string> = new Set(['none', 'underline', 'overline', 'line-through']);

type ValueCheck = (v: string, lower: string) => string | undefined;

/** The lower-cased value when it is one of `set`. */
const oneOf =
  (set: ReadonlySet<string>): ValueCheck =>
  (_v, lower) =>
    set.has(lower) ? lower : undefined;

const FONT_STYLES: ReadonlySet<string> = new Set(['normal', 'italic', 'oblique']);
const LINE_CAPS: ReadonlySet<string> = new Set(['butt', 'round', 'square']);
const LINE_JOINS: ReadonlySet<string> = new Set(['miter', 'round', 'bevel']);

/** Each kind's check: the value as it may be written, or undefined when it is not allowed. */
const VALUE_CHECKS: Readonly<Record<Kind, ValueCheck>> = {
  blend: oneOf(BLEND_MODES),
  color: checkCssColor,
  length: checkLength,
  size: (v, lower) => (FONT_SIZES.has(lower) ? lower : checkLength(v)),
  spacing: (v, lower) => (lower === 'normal' ? lower : checkLength(v)),
  opacity: (v) => (RE_NUMBER.test(v) ? v : undefined),
  dash: (v, lower) => {
    if (lower === 'none') return lower;
    const parts = v.split(/[\s,]+/).filter((p) => p !== '');
    return parts.length > 0 && parts.length <= 32 && parts.every((p) => RE_LENGTH.test(p))
      ? parts.join(' ')
      : undefined;
  },
  weight: oneOf(WEIGHTS),
  fontStyle: oneOf(FONT_STYLES),
  family: fontFamilyValue,
  decoration: (_v, lower) => {
    const words = lower.split(/\s+/);
    return words.length <= 3 && words.every((w) => DECORATIONS.has(w))
      ? words.join(' ')
      : undefined;
  },
  cap: oneOf(LINE_CAPS),
  join: oneOf(LINE_JOINS),
};

function checkValue(kind: Kind, v: string): string | undefined {
  return VALUE_CHECKS[kind](v, v.toLowerCase());
}

/** Checked style declarations, split by what they apply to, as presentation attributes. */
export interface CheckedStyle {
  /**
   * For the shape or line: fill, stroke, stroke-*, opacity, and `style` holding only
   * `mix-blend-mode:normal|multiply` (D392). A renderer that writes its own `style` on the same
   * element passes this one as `styleText`'s `tail`, so neither replaces the other.
   */
  readonly shape: Attrs;
  /** For the label: `color` becomes `fill`, plus font-* and text-decoration. */
  readonly text: Attrs;
}

const EMPTY: CheckedStyle = Object.freeze({ shape: Object.freeze({}), text: Object.freeze({}) });

/** Whether `s` has a `(` that no `)` after it closes. */
function openParen(s: string): boolean {
  let depth = 0;
  for (const c of s) {
    if (c === '(') depth++;
    else if (c === ')' && depth > 0) depth--;
  }
  return depth > 0;
}

/**
 * The parsers split a statement on every comma, as v12 did. This joins a piece with no `:`
 * back onto the one before it when that one has an open parenthesis (`rgb(255, 200, 200)`) or
 * is a `font-family` list (D706). A piece with a `:` always starts a declaration, so an
 * unclosed parenthesis never swallows the ones after it. Give it one statement's pieces: a
 * caller that puts several statements in one list joins each first and tells `checkStyle`.
 */
export function joinStyle(declarations: readonly string[]): readonly string[] {
  if (declarations.length < 2) return declarations;
  const out: string[] = [];
  for (const piece of declarations) {
    const prev = out.at(-1);
    if (
      prev !== undefined &&
      !piece.includes(':') &&
      piece.trim() !== '' &&
      (openParen(prev) || /^\s*font-family\s*:/i.test(prev))
    ) {
      out[out.length - 1] = prev.trimEnd() + ', ' + piece.trim();
    } else out.push(piece);
  }
  return out;
}

type Attributes = Record<string, string>;

function setProperty(
  shape: Attributes,
  text: Attributes,
  prop: string,
  value: string,
  target: Target
): void {
  if (target === 'style') {
    shape.style = prop + ':' + value;
    return;
  }
  if (target !== 'text') shape[prop] = value;
  if (target !== 'shape') text[prop === 'color' ? 'fill' : prop] = value;
}

function applyDeclaration(decl: string, shape: Attributes, text: Attributes, warn?: Warn): boolean {
  const at = decl.indexOf(':');
  const prop = (at < 0 ? decl : decl.slice(0, at)).trim().toLowerCase();
  if (prop === '') return false;
  const entry = Object.hasOwn(PROPERTIES, prop) ? PROPERTIES[prop] : undefined;
  if (entry === undefined || at < 0) {
    warn?.({
      code: 'STYLE_PROPERTY_DROPPED',
      message: `Style property ${JSON.stringify(prop.slice(0, 60))} is not supported and was dropped.`,
    });
    return false;
  }
  const raw = declarationValue(decl.slice(at + 1));
  const value = isSafeStyleValue(raw) ? checkValue(entry[0], raw) : undefined;
  if (value === undefined) {
    warn?.({
      code: 'STYLE_VALUE_DROPPED',
      message: `Value ${JSON.stringify(raw.slice(0, 60))} for ${prop} is not allowed and was dropped.`,
    });
    return false;
  }
  setProperty(shape, text, prop, value, entry[1]);
  return true;
}

/**
 * Checks Mermaid style declarations (`['fill:#f9f', 'stroke-width:4px']`, as the parser
 * splits a `style`/`classDef`/`linkStyle` statement). Pieces of one value that the split cut
 * at a comma are joined first (D706), unless `joined` says `joinStyle` already did. Unknown
 * properties and unsafe values are dropped with a warning. Later declarations win.
 */
export function checkStyle(
  declarations: readonly string[],
  warn?: Warn,
  joined?: boolean
): CheckedStyle {
  if (declarations.length === 0) return EMPTY;
  const shape: Attributes = {};
  const text: Attributes = {};
  let any = false;
  for (const decl of joined ? declarations : joinStyle(declarations)) {
    if (applyDeclaration(decl, shape, text, warn)) any = true;
  }
  return any ? { shape: shape as Attrs, text: text as Attrs } : EMPTY;
}
