/**
 * `assertInert`: the output allow-list check (R-SEC-2). Tests run it over every rendered
 * output, and the pipeline re-runs it after `postRender` hooks, so a hook cannot bring in
 * `<script>`, `on*`, `<style>`, `foreignObject` or a script-capable URL.
 *
 * A linear hand-written scanner: the input may be hostile, so no backtracking regexes.
 * Structure follows the reference implementation's test oracle, tests/support/inert.ts @ 3a2f075.
 */
import {
  ALLOWED_ATTRS,
  ALLOWED_TAGS,
  BLANK_REL,
  GRADIENT_ATTRS,
  GRADIENT_FIXED,
  GRADIENT_TAGS,
  HREF_TAGS,
  NUMERIC_ATTRS,
  PLAIN_ATTRS,
  RE_GRADIENT_ID,
  RE_USER_GRADIENT_ID,
  SVG_NS,
} from './allowlist.ts';
import { RE_INVALID_XML } from './escape.ts';
import {
  BLEND,
  BLEND_MODES,
  RE_UNSAFE_STYLE,
  STYLE_TEXT_PROPERTIES,
  checkColor,
  checkFilter,
  checkLength,
  isReducedMotionStyle,
  styleSheetProblem,
} from './style.ts';
import type { EmbeddedSvg } from './types.ts';
import {
  DEFAULT_SCHEMES,
  RE_NETWORK_PATH,
  RE_SCHEME,
  decodePercent,
  isImageDataUrl,
  type SecurityLevel,
} from './url-policy.ts';

export interface InertOptions {
  readonly securityLevel?: SecurityLevel;
  /** The integrator's link schemes, when not the default http, https and mailto. */
  readonly linkSchemes?: readonly string[];
  /**
   * Accept one `<style>` directly under the root `<svg>` holding a `theme: 'auto'` sheet
   * (R-THEME-8): custom properties only, as `themeStyleSheet()` builds it. Any other
   * `<style>` is still rejected.
   */
  readonly themeStyle?: boolean;
  /**
   * The render's gradient (D182): its id, or `false` when the render has none, so no such
   * gradient is accepted. Left out, the id is the one the document's gradient declares, which
   * must look like `<scope>-gradient`.
   */
  readonly gradient?: string | false;
  /**
   * The render's style scope: every user-space gradient (D391) must be `<scope>-g-<hash>`. Left
   * out, it is the render's gradient's (`<scope>-gradient`, given or found first), else the
   * first user-space gradient's, and the others must share it. The pipeline always gives it.
   */
  readonly scope?: string;
}

const RE_FRACTION = /^(?:0|1|0?\.\d{1,6})$/;
const RE_PERCENT_STOP = /^(?:\d{1,2}(?:\.\d{1,6})?|100)%$/;

const RE_NUMBER = /^-?\d{1,21}(?:\.\d{1,16})?(?:e[-+]?\d{1,3})?$/;
const RE_PERCENT = /^\d{1,15}(?:\.\d{1,15})?%$/;
const RE_NUMBER_LIST = /^[\d\s,.eE+-]*$/;
// cspell:disable-next-line
const RE_PATH = /^[MLHVCSQTAZmlhvcsqtaz\d\s,.eE+-]*$/;
const RE_ALIAS_REF = /^var\(--_[A-Za-z0-9_-]{1,64}\)$/;
// A palette slot as `AllowedAttr['data-color-id']` types it, `color-<n>`.
const RE_COLOR_ID = /^color-\d{1,3}$/;
const RE_POS_INT = /^[1-9]\d{0,15}$/;
const ANIM_TAGS: ReadonlySet<string> = new Set(['animate', 'animateMotion']);
const RE_TRANSFORM_CHARS = /^[a-zA-Z(),.\d\s+-]*$/;
const TRANSFORMS: ReadonlySet<string> = new Set(
  'translate rotate scale matrix skewX skewY e'.split(' ')
);
const RE_WORD = /[a-zA-Z]+/g;
const RE_ENTITY = /^&(?:amp|lt|gt|quot|apos|#\d{1,8}|#x[0-9a-fA-F]{1,8});/;
const PAINT_LIKE: ReadonlySet<string> = new Set(
  'fill stroke color font-family font-size font-weight font-style text-decoration letter-spacing opacity fill-opacity stroke-opacity stroke-width stroke-dasharray stroke-dashoffset'.split(
    ' '
  )
);

const XML_NAMED: Readonly<Record<string, string>> = {
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  amp: '&',
};

function decodeAttr(value: string): string {
  if (!value.includes('&')) return value;
  return value.replace(
    /&(?:#x([0-9a-fA-F]{1,8})|#(\d{1,8})|(quot|apos|lt|gt|amp));/g,
    (_all, hex?: string, dec?: string, named?: string) => {
      if (named) return XML_NAMED[named] as string;
      return String.fromCodePoint(Math.min(hex ? parseInt(hex, 16) : Number(dec), 0x10ffff));
    }
  );
}

// Every `&` must start a well-formed reference.
function badAmp(text: string): boolean {
  for (let i = text.indexOf('&'); i !== -1; i = text.indexOf('&', i + 1)) {
    if (!RE_ENTITY.test(text.slice(i, i + 12))) return true;
  }
  return false;
}

// What a browser makes of an href: tabs and line breaks dropped, then leading spaces and controls.
// eslint-disable-next-line no-control-regex -- C0 controls are what browsers strip
const RE_LEADING_CTRL = /^[\u0000-\u0020]+/;
function browserView(value: string): string {
  return value.replace(/[\t\n\r]/g, '').replace(RE_LEADING_CTRL, '');
}

function hrefProblem(tag: string, value: string, options: InertOptions): string | undefined {
  const stricter = options.securityLevel === 'stricter';
  const image = tag === 'image';
  const seen = browserView(value);
  // An image source follows checkImageUrl: raster data URLs, and no mail or link schemes.
  if (image && isImageDataUrl(seen) && isImageDataUrl(decodePercent(seen))) return undefined;
  let schemes: readonly string[] = options.linkSchemes ?? DEFAULT_SCHEMES;
  if (stricter) schemes = [];
  else if (image) schemes = ['http', 'https'];
  for (const form of [seen, browserView(decodePercent(seen))]) {
    if (RE_NETWORK_PATH.test(form)) return `href="${value}" is a network path`;
    const scheme = RE_SCHEME.exec(form);
    if (scheme && !schemes.includes((scheme[1] as string).toLowerCase()))
      return `href="${value}" has a scheme that is not allowed`;
  }
  return undefined;
}

/** Why a value is not allowed for an attribute of this name on this tag, or undefined. */
type AttrRule = (
  tag: string,
  name: string,
  value: string,
  options: InertOptions
) => string | undefined;

const shown = (name: string, value: string): string => `${name}="${value}"`;

/** The value must match `re`. */
const matching =
  (re: RegExp): AttrRule =>
  (_tag, name, value) =>
    re.test(value) ? undefined : shown(name, value);

const sizeRule: AttrRule = (_tag, name, value) =>
  RE_NUMBER.test(value) || RE_PERCENT.test(value)
    ? undefined
    : `${shown(name, value)} is not a size`;
const radiusRule: AttrRule = (_tag, name, value) =>
  RE_NUMBER.test(value) || checkLength(value) !== undefined
    ? undefined
    : `${shown(name, value)} is not a length`;

/** Semicolon-separated finite numbers, optionally bounded to `[0, 1]` and monotonic from `0`. */
function numListRule(unit: boolean, monotonic: boolean, tags: ReadonlySet<string>): AttrRule {
  return (tag, name, value) => {
    if (!tags.has(tag)) return `${name} on <${tag}>`;
    const parts = value.split(';');
    let prev = -Infinity;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]!;
      if (!RE_NUMBER.test(part)) return shown(name, value);
      const n = Number(part);
      if (unit && (n < 0 || n > 1)) return shown(name, value);
      if (monotonic && (i === 0 ? n !== 0 : n < prev)) return shown(name, value);
      prev = n;
    }
    return undefined;
  };
}

const MOTION_ONLY: ReadonlySet<string> = new Set(['animateMotion']);
const ANIMATE_ONLY: ReadonlySet<string> = new Set(['animate']);

const motionPathRule: AttrRule = (tag, name, value) =>
  tag === 'animateMotion' && RE_PATH.test(value) ? undefined : shown(name, value);

const CALC_MODES = PLAIN_ATTRS.get('calcMode')!;
const calcModeRule: AttrRule = (tag, name, value) => {
  if (!ANIM_TAGS.has(tag)) return `${name} on <${tag}>`;
  return CALC_MODES.has(value) ? undefined : shown(name, value);
};

// Safe to index as a plain object: `attrProblem` checks `ALLOWED_ATTRS.has(name)` first.
const ATTR_RULES: Record<string, AttrRule> = {
  width: sizeRule,
  height: sizeRule,
  rx: radiusRule,
  ry: radiusRule,
  xmlns: (tag, _name, value) =>
    tag === 'svg' && value === SVG_NS ? undefined : `xmlns="${value}" on <${tag}>`,
  href: (tag, _name, value, options) =>
    HREF_TAGS.has(tag) ? hrefProblem(tag, value, options) : `href on <${tag}>`,
  d: matching(RE_PATH),
  path: motionPathRule,
  points: matching(RE_NUMBER_LIST),
  viewBox: matching(RE_NUMBER_LIST),
  transform: (_tag, name, value) =>
    !RE_TRANSFORM_CHARS.test(value) ||
    (value.match(RE_WORD) ?? []).some((word) => !TRANSFORMS.has(word))
      ? shown(name, value)
      : undefined,
  'data-color-id': matching(RE_COLOR_ID),
  'data-step': matching(RE_POS_INT),
  // Animated edges (D606, D948): dash offset, opacity, or path motion only; never `href` or events.
  values: numListRule(false, false, ANIMATE_ONLY),
  keyTimes: numListRule(true, true, ANIM_TAGS),
  keyPoints: numListRule(true, false, MOTION_ONLY),
  calcMode: calcModeRule,
  // A theme alias, or a drop-shadow list: never url(), which could load or reference.
  filter: (_tag, name, value) =>
    RE_ALIAS_REF.test(value) || checkFilter(value) !== undefined ? undefined : shown(name, value),
  style: (_tag, name, value) => {
    for (const decl of value.split(';')) {
      if (decl.trim() === '') continue;
      const at = decl.indexOf(':');
      const prop = (at < 0 ? decl : decl.slice(0, at)).trim();
      if (at < 0 || (!prop.startsWith('--') && !STYLE_TEXT_PROPERTIES.has(prop)))
        return `style property ${prop}`;
      const v = decl.slice(at + 1);
      if (RE_UNSAFE_STYLE.test(v) || (prop === BLEND && !BLEND_MODES.has(v.trim())))
        return shown(name, value);
    }
    return undefined;
  },
  // Plain keyword allowlist attributes checked directly against `PLAIN_ATTRS` (incl. `<animate>` `attributeName`/`repeatCount`, D606, D948).
  'fill-rule': plainAttrRule,
  'clip-rule': plainAttrRule,
  cursor: plainAttrRule,
  attributeName: plainAttrRule,
  repeatCount: plainAttrRule,
  target: plainAttrRule,
  rel: plainAttrRule,
};

function plainAttrRule(_tag: string, name: string, value: string): string | undefined {
  return PLAIN_ATTRS.get(name)!.has(value) ? undefined : shown(name, value);
}

function attrProblem(
  tag: string,
  name: string,
  value: string,
  options: InertOptions
): string | undefined {
  if (!ALLOWED_ATTRS.has(name)) return `attribute ${name} on <${tag}>`;
  if (NUMERIC_ATTRS.has(name))
    return RE_NUMBER.test(value) && Number.isFinite(Number(value))
      ? undefined
      : `${shown(name, value)} is not a number`;
  const rule = ATTR_RULES[name];
  if (rule !== undefined) return rule(tag, name, value, options);
  if (PAINT_LIKE.has(name) && RE_UNSAFE_STYLE.test(value)) return shown(name, value);
  return undefined;
}

const STYLE_OPEN = '<style>';
const STYLE_CLOSE = '</style>';

type Scope = [
  base: number,
  options: InertOptions,
  id: string | undefined,
  scope: string | undefined,
  rootChildren: number,
  defs: number,
  box: number,
  ids: Set<string>,
  attrs: Record<string, string>,
  user: boolean,
  stops: number,
  sheets: number,
  dataP: string | undefined,
];

function newScope(base: number, options: InertOptions): Scope {
  const g = typeof options.gradient === 'string' ? options.gradient : undefined;
  return [
    base,
    options,
    g,
    options.scope ?? g?.slice(0, -9),
    0,
    0,
    0,
    new Set(),
    {},
    false,
    0,
    0,
    undefined,
  ];
}

type Scan = [
  svg: string,
  n: number,
  options: InertOptions,
  i: number,
  lt: number,
  stack: string[],
  frames: Scope[],
  f: Scope,
  attrs: Map<string, string>,
  selfClosing: boolean,
];

function gradientPlace(s: Scan, tag: string): string | undefined {
  const f = s[7];
  const parent = s[5][s[5].length - 1];
  const depth = s[5].length - f[0];
  if (depth === 1) f[4]++;
  switch (tag) {
    case 'defs':
      if (depth !== 1 || parent !== 'svg' || f[4] !== 1 || ++f[5] > 1)
        return '<defs> that is not the first child of <svg>';
      return undefined;
    case 'linearGradient':
      if (parent !== 'defs') return '<linearGradient> out of place';
      f[8] = {};
      f[10] = 0;
      return undefined;
    case 'stop':
      return parent === 'linearGradient' && ++f[10] <= 2 ? undefined : '<stop> out of place';
  }
  return parent !== undefined && GRADIENT_TAGS.has(parent) ? `<${tag}> in <${parent}>` : undefined;
}

function gradientAttrProblem(
  tag: string,
  name: string,
  value: string,
  f: Scope
): string | undefined {
  const owner = GRADIENT_ATTRS.get(name);
  if (owner !== undefined && owner !== tag) return `${name} on <${tag}>`;
  if (tag === 'linearGradient') {
    f[8][name] = value;
    return undefined;
  }
  if (tag === 'stop') {
    if (name === 'offset')
      return RE_FRACTION.test(value) || RE_PERCENT_STOP.test(value)
        ? undefined
        : shown(name, value);
    if (name === 'stop-color') return checkColor(value) ? undefined : shown(name, value);
    if (name === 'stop-opacity')
      return !f[9] && RE_FRACTION.test(value) ? undefined : shown(name, value);
    return `${name} on <stop>`;
  }
  if (tag === 'defs') return `${name} on <defs>`;
  if (name === 'id' && (value === f[2] || f[7].has(value))) return `id="${value}" is a gradient's`;
  return undefined;
}

function gradientShape(f: Scope): string | undefined {
  const a = f[8];
  const id = a.id ?? '';
  const n = Object.keys(a).length;
  f[9] = a.gradientUnits === 'userSpaceOnUse';
  if (f[9]) {
    const scope = RE_USER_GRADIENT_ID.exec(id)?.[1];
    f[3] ??= scope;
    if (scope === undefined || scope !== f[3]) return `gradient id="${id}" is not this SVG's`;
    if (n !== 6 || a.x1 === undefined || a.x2 === undefined || a.y1 === undefined || a.y1 !== a.y2)
      return `<linearGradient id="${id}"> that is not horizontal in user space`;
  } else {
    if (f[1].gradient === false) return '<defs> holds a gradient this render does not have';
    if (f[2] === undefined && RE_GRADIENT_ID.test(id)) f[2] = id;
    if (id !== f[2] || ++f[6] > 1) return `gradient id="${id}" is not this SVG's`;
    f[3] ??= id.slice(0, -9);
    if (n !== Object.keys(GRADIENT_FIXED).length + 1)
      return '<linearGradient> without its id, units and direction';
    for (const k in GRADIENT_FIXED)
      if (a[k] !== GRADIENT_FIXED[k]) return `${k}="${a[k]}" on <linearGradient>`;
  }
  if (f[7].has(id)) return `a second gradient id="${id}"`;
  f[7].add(id);
  return undefined;
}

function skipSpace(s: Scan): void {
  while (s[3] < s[1] && /\s/.test(s[0][s[3]] as string)) s[3]++;
}

function readName(s: Scan): string {
  const start = s[3];
  while (s[3] < s[1] && /[\w:.-]/.test(s[0][s[3]] as string)) s[3]++;
  return s[0].slice(start, s[3]);
}

/** A `<style>` under the root: `theme: 'auto'` custom properties and/or reduced-motion (D948). */
function styleProblem(s: Scan): string | undefined {
  const svg = s[0];
  const f = s[7];
  const allowTheme = Boolean(s[2].themeStyle);
  if (svg.slice(s[4], s[4] + STYLE_OPEN.length) !== STYLE_OPEN)
    return allowTheme ? '<style> with attributes' : 'element <style>';
  if (s[5].length !== f[0] + 1 || s[5][f[0]] !== 'svg')
    return allowTheme ? '<style> that is not a child of <svg>' : 'element <style>';
  if (++f[11] > 1) return 'a second <style>';
  f[4]++;
  const end = svg.indexOf(STYLE_CLOSE, s[4]);
  if (end === -1) return 'unclosed <style>';
  const css = svg.slice(s[4] + STYLE_OPEN.length, end);
  if (css.includes('<') || css.includes('&')) return 'markup in <style>';
  const expectedScope = f[12] ?? '';
  if (!allowTheme && !isReducedMotionStyle(css, expectedScope)) return 'element <style>';
  const problem = styleSheetProblem(css, allowTheme, expectedScope);
  if (problem !== undefined) return `<style> holds ${problem}`;
  s[3] = end + STYLE_CLOSE.length;
  return undefined;
}

function closingProblem(s: Scan, tag: string): string | undefined {
  skipSpace(s);
  if (s[0][s[3]] !== '>') return `malformed </${tag}>`;
  s[3]++;
  const open = s[5].pop();
  if (open !== tag) return `</${tag}> closes <${open ?? 'nothing'}>`;
  if (tag === 'linearGradient' && s[7][10] !== 2) return '<linearGradient> without two stops';
  if (tag === 'defs' && s[7][7].size === 0) return '<defs> without a gradient';
  if (tag === 'svg' && s[6].length > 1 && s[5].length === s[7][0]) {
    s[6].pop();
    s[7] = s[6][s[6].length - 1]!;
  }
  return undefined;
}

function attributeProblem(s: Scan, tag: string): string | undefined {
  const svg = s[0];
  const name = readName(s);
  if (name === '' || svg[s[3]] !== '=' || svg[s[3] + 1] !== '"')
    return `malformed attribute on <${tag}>`;
  s[3] += 2;
  const end = svg.indexOf('"', s[3]);
  if (end === -1) return `unterminated attribute ${name} on <${tag}>`;
  const raw = svg.slice(s[3], end);
  s[3] = end + 1;
  if (raw.includes('<')) return `"<" in attribute ${name} on <${tag}>`;
  if (badAmp(raw)) return `unescaped "&" in attribute ${name} on <${tag}>`;
  if (s[8].has(name)) return `<${tag}> has ${name} twice`;
  const value = decodeAttr(raw);
  const f = s[7];
  const isGradRef =
    (name === 'fill' || name === 'stroke') &&
    value.startsWith('url(#') &&
    value.endsWith(')') &&
    f[7].has(value.slice(5, -1));
  const problem =
    gradientAttrProblem(tag, name, value, f) ??
    (isGradRef ? undefined : attrProblem(tag, name, value, s[2]));
  if (problem !== undefined) return problem;
  s[8].set(name, value);
  return undefined;
}

function attributesProblem(s: Scan, tag: string): string | undefined {
  s[8] = new Map();
  s[9] = false;
  for (;;) {
    const before = s[3];
    skipSpace(s);
    if (s[0][s[3]] === '>') {
      s[3]++;
      return undefined;
    }
    if (s[0][s[3]] === '/' && s[0][s[3] + 1] === '>') {
      s[3] += 2;
      s[9] = true;
      return undefined;
    }
    if (s[3] === before) return `malformed <${tag}>`;
    const problem = attributeProblem(s, tag);
    if (problem !== undefined) return problem;
  }
}

function openingProblem(s: Scan, tag: string): string | undefined {
  const problem = gradientPlace(s, tag) ?? attributesProblem(s, tag);
  if (problem !== undefined) return problem;
  if (s[8].get('target') === '_blank' && s[8].get('rel') !== BLANK_REL)
    return `<${tag} target="_blank"> without rel="${BLANK_REL}"`;
  if (tag === 'linearGradient') {
    const shape = gradientShape(s[7]);
    if (shape !== undefined) return shape;
  }
  if (s[9] && (tag === 'defs' || tag === 'linearGradient')) return `an empty <${tag}>`;
  if (tag === 'stop' && !s[8].has('offset')) return '<stop> without an offset';
  if (!s[9]) {
    if (tag === 'svg' && s[5].length > 0) {
      s[7] = newScope(s[5].length, { ...s[2], gradient: undefined, scope: undefined });
      s[6].push(s[7]);
    }
    if (tag === 'svg') s[7][12] = s[8].get('data-p');
    s[5].push(tag);
  }
  return undefined;
}

function markupProblem(s: Scan): string | undefined {
  const svg = s[0];
  s[3] = s[4] + 1;
  const closing = svg[s[3]] === '/';
  if (closing) s[3]++;
  const tag = readName(s);
  if (tag === '' || !/^[A-Za-z]/.test(tag))
    return `markup ${JSON.stringify(svg.slice(s[4], s[4] + 20))}`;
  if (tag === 'style' && !closing) return styleProblem(s);
  if (!ALLOWED_TAGS.has(tag)) return `element <${tag}>`;
  return closing ? closingProblem(s, tag) : openingProblem(s, tag);
}

/**
 * The first thing about the markup that is not inert, or undefined when there is none. A
 * nested `<svg>` (an embedded diagram, ADR-15) is checked as a root of its own: one `<style>`
 * and one `<defs>` directly under it, its own gradient scope.
 */
export function inertProblem(svg: string, options: InertOptions = {}): string | undefined {
  const bad = RE_INVALID_XML.exec(svg);
  if (bad) return `character U+${bad[0].charCodeAt(0).toString(16).toUpperCase()} at ${bad.index}`;
  const root = newScope(0, options);
  const s: Scan = [svg, svg.length, options, 0, -1, [], [root], root, new Map(), false];
  while (s[3] < s[1]) {
    s[4] = svg.indexOf('<', s[3]);
    const text = svg.slice(s[3], s[4] === -1 ? s[1] : s[4]);
    let badChar = '';
    if (text.includes('>')) badChar = '>';
    else if (badAmp(text)) badChar = '&';
    if (badChar) return `unescaped "${badChar}" in text near ${JSON.stringify(text.slice(0, 40))}`;
    if (s[4] === -1) break;
    const problem = markupProblem(s);
    if (problem !== undefined) return problem;
  }
  if (s[5].length > 0) return `unclosed <${s[5][s[5].length - 1]}>`;
  return undefined;
}

/** Throws when the markup is not inert. */
export function assertInert(svg: string, options?: InertOptions): void {
  const problem = inertProblem(svg, options);
  if (problem !== undefined) throw new Error(`SVG output is not inert: ${problem}`);
}

/**
 * `svg`, a finished diagram's root `<svg>`, as markup a host may splice in with
 * `SvgWriter.embed()` (ADR-15). Throws unless it is one root element and inert under `options`
 * (its `theme: 'auto'` sheet allowed).
 */
export function embeddedSvg(svg: string, options: InertOptions = {}): EmbeddedSvg {
  if (!svg.startsWith('<svg') || !svg.endsWith('</svg>'))
    throw new Error('An embedded diagram must be one root <svg>');
  const problem = inertProblem(svg, { ...options, themeStyle: true });
  if (problem !== undefined) throw new Error(`Embedded SVG is not inert: ${problem}`);
  return svg as EmbeddedSvg;
}
