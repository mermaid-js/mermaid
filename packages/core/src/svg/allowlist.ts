/**
 * The security allow-list (R-SEC-2). The writer, the `SvgTree` view and `assertInert` all
 * derive from these tables, so what can be written and what is accepted start as the same list.
 * A new diagram type that needs another element or attribute adds it here and in
 * `types.ts`, with care.
 *
 * The writers' tables (`WRITABLE_TAGS`, `PLAIN_ATTRS`) are snapshots taken at module load,
 * while `assertInert` and the extension checks read the live `ALLOWED_TAGS` / `ALLOWED_ATTRS`.
 * Those two are exported as `Set`s, but mutating them after load is unsupported: the writers
 * would not see the change, so the lists would no longer agree.
 */
import { escAttr } from './escape.ts';
import type { AllowedAttr, AllowedTag, AttrTypes, GradientAttr, GradientTag } from './types.ts';

const words = (s: string): readonly string[] => s.split(' ');

/** Tags a diagram can emit directly, in writer order. */
export const WRITABLE_TAGS: ReadonlySet<string> = new Set<AllowedTag>([
  'svg',
  'g',
  'path',
  'rect',
  'circle',
  'ellipse',
  'polygon',
  'polyline',
  'line',
  'text',
  'tspan',
  'a',
  'title',
  'desc',
  'image',
  'animate',
]);
/** The gradients' elements: only the writer itself emits them (D182, D391). */
export const GRADIENT_TAGS: ReadonlySet<string> = new Set<GradientTag>([
  'defs',
  'linearGradient',
  'stop',
]);
export const ALLOWED_TAGS: ReadonlySet<string> = new Set([...WRITABLE_TAGS, ...GRADIENT_TAGS]);
/** The gradient's attributes, by the one element each belongs on. */
export const GRADIENT_ATTRS: ReadonlyMap<string, GradientTag> = new Map<GradientAttr, GradientTag>([
  ['offset', 'stop'],
  ['stop-color', 'stop'],
  ['stop-opacity', 'stop'],
  ['gradientUnits', 'linearGradient'],
]);
/**
 * The render's gradient (D182): `linearGradient`'s attributes other than `id`, with
 * their only values. A horizontal gradient over each outline's bounding box (v12 insertLookDefs'
 * 0% → 100%, as the fractions objectBoundingBox units take).
 */
export const GRADIENT_FIXED: Readonly<Record<string, string>> = {
  gradientUnits: 'objectBoundingBox',
  x1: '0',
  y1: '0',
  x2: '1',
  y2: '0',
};
/** A gradient id: a style scope (`styleScope`) and `-gradient`. */
export const RE_GRADIENT_ID = /^[A-Za-z_][\w-]{0,63}-gradient$/;
/** A user-space gradient id (D391): a style scope, `-g-` and a base-36 hash. */
export const RE_USER_GRADIENT_ID = /^([A-Za-z_][\w-]{0,63})-g-[0-9a-z]{1,7}$/;
/** Elements that may hold character data. */
export const TEXT_HOLDERS: ReadonlySet<string> = new Set(words('text tspan title desc'));
/** Attributes whose value must be a number. */
export const NUMERIC_ATTRS: ReadonlySet<string> = new Set(
  words('x y x1 y1 x2 y2 cx cy r dx dy stroke-miterlimit from to dur')
);
/** Elements that may carry `href`. */
export const HREF_TAGS: ReadonlySet<string> = new Set(['a', 'image']);
const TARGET_KEYWORDS = ['_self', '_blank', '_parent', '_top'] as const;
/** Link targets that are kept (D62). */
export const LINK_TARGETS: ReadonlySet<string> = new Set(TARGET_KEYWORDS);
/** The value of `rel` written on every `_blank` link. */
export const BLANK_REL = 'noopener noreferrer';
export const SVG_NS = 'http://www.w3.org/2000/svg';

const PAINT_KEYWORDS = ['none', 'currentColor', 'transparent'] as const;
const RULE_KEYWORDS = ['nonzero', 'evenodd'] as const;

/**
 * Keyword values the attribute types spell out (`AttrTypes`), such as `text-anchor="middle"` or
 * `fill="none"`. Each is a code constant, checked at module load to escape to itself, so the
 * stream writer writes an attribute value equal to one of them without testing it again.
 */
const KEYWORDS: { readonly [K in AllowedAttr]: readonly Extract<AttrTypes[K], string>[] } = {
  xmlns: [],
  viewBox: [],
  width: [],
  height: [],
  preserveAspectRatio: ['none', 'xMidYMid meet', 'xMinYMin meet'],
  class: [],
  id: [],
  role: ['img', 'graphics-document', 'math', 'presentation'],
  'aria-roledescription': [],
  'aria-labelledby': [],
  'aria-describedby': [],
  'aria-label': [],
  'aria-hidden': ['true', 'false'],
  'data-id': [],
  'data-ast': [],
  'data-mermaid-version': [],
  'data-p': [],
  'data-color-id': [],
  'data-venn-sets': [],
  style: [],
  transform: [],
  'pointer-events': ['none', 'all', 'visiblePainted'],
  cursor: ['pointer'],
  x: [],
  y: [],
  x1: [],
  y1: [],
  x2: [],
  y2: [],
  cx: [],
  cy: [],
  r: [],
  rx: [],
  ry: [],
  dx: [],
  dy: [],
  d: [],
  points: [],
  'shape-rendering': ['crispEdges'],
  fill: PAINT_KEYWORDS,
  'fill-opacity': [],
  'fill-rule': RULE_KEYWORDS,
  'clip-rule': RULE_KEYWORDS,
  stroke: PAINT_KEYWORDS,
  'stroke-width': [],
  'stroke-dasharray': ['none'],
  'stroke-dashoffset': [],
  'stroke-linecap': ['butt', 'round', 'square'],
  'stroke-linejoin': ['miter', 'round', 'bevel'],
  'stroke-miterlimit': [],
  'stroke-opacity': [],
  opacity: [],
  filter: [],
  color: PAINT_KEYWORDS,
  'font-family': [],
  'font-size': [],
  'font-weight': ['normal', 'bold'],
  'font-style': ['normal', 'italic'],
  'text-anchor': ['start', 'middle', 'end'],
  'dominant-baseline': ['auto', 'middle', 'central', 'hanging', 'alphabetic', 'text-before-edge'],
  'text-decoration': ['underline', 'line-through', 'underline line-through', 'none'],
  'letter-spacing': [],
  textLength: [],
  lengthAdjust: ['spacing'],
  'xml:space': ['preserve'],
  href: [],
  target: TARGET_KEYWORDS,
  rel: [BLANK_REL],
  attributeName: ['stroke-dashoffset'],
  from: [],
  to: [],
  dur: [],
  repeatCount: ['indefinite'],
};

/** Include gradient-only attributes without permitting the writer to set them. */
export const ALLOWED_ATTRS: ReadonlySet<string> = new Set([
  ...Object.keys(KEYWORDS),
  ...GRADIENT_ATTRS.keys(),
]);

/**
 * Attributes whose name check does not depend on the element, each with its keyword values
 * (often none): every allowed attribute except the gradient's (only the writer writes those)
 * and `href` and `xmlns` (allowed on some elements only). A name found here passes every name
 * check `formatValue` makes, on any element; any other name takes those checks one by one.
 * Derived from the tables above once, at module load.
 */
const plain = new Map<string, ReadonlySet<string>>();
for (const [name, values] of Object.entries(KEYWORDS)) {
  if (name === 'href' || name === 'xmlns') continue;
  for (const value of values)
    if (escAttr(value) !== value) throw new Error(`${value} needs escaping`);
  plain.set(name, new Set<string>(values));
}
export const PLAIN_ATTRS: ReadonlyMap<string, ReadonlySet<string>> = plain;

/** A tag renderers and hooks may write (the gradient's are the writer's own). */
export function isAllowedTag(tag: string): tag is AllowedTag {
  return ALLOWED_TAGS.has(tag) && !GRADIENT_TAGS.has(tag);
}

/** An attribute renderers and hooks may write (the gradient's are the writer's own). */
export function isAllowedAttr(name: string): name is AllowedAttr {
  return ALLOWED_ATTRS.has(name) && !GRADIENT_ATTRS.has(name);
}
