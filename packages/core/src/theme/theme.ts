/**
 * Building a render's theme from a `ThemeSpec` and the author's `themeVariables`
 * (DESIGN §8.1, ADR-4).
 *
 * Every variable a renderer asks for is referenced through a short private alias (`var(--_p)`, from
 * the reference implementation's alias layer). The root declares only the aliases used, each as
 * `var(--mermaid-<v12 name>, <fallback>)`: the fallback is the theme value, the author's explicit
 * `themeVariables` value, or the derivation rule compiled to `color-mix(in srgb …)` over other
 * aliases. A host page re-themes by setting `--mermaid-*` and derived colours follow (R-THEME-3,
 * -4). With `cssVariables: false` the same values are written as literals for renderers that do not
 * resolve CSS variables.
 */
import { checkColor, noteRootText, styleScope, styleText, type NotedText } from '../svg/style.ts';
import type {
  GradientRef,
  Length,
  OutlinePaint,
  Paint,
  SafeColor,
  SafeFilter,
  SafeValue,
  StopColor,
  StyleText,
  ThemeRef,
} from '../svg/types.ts';
import { dataKey } from '../config/data-key.ts';
import { keptLeaf, kept, type KeptLevel } from './kept.ts';
import { num } from '../svg/escape.ts';
import {
  adjustChannels,
  composite,
  contrastRatio,
  hslToRgb,
  invertColor,
  lumRatio,
  luminance,
  mixColors,
  parseColor,
  rgbToHsl,
  shiftHsl,
  type Rgba,
} from './color.ts';
import type { DiagramThemeTable } from './diagram.ts';
import { contrastCss } from './contrast-css.ts';
import type { Expr, Fn } from './dsl.ts';
import type { ThemeRuleTable, ThemeSpec } from './spec.ts';
import {
  RE_PADDING,
  RE_SIZE,
  asLiteral,
  authoredBy,
  checkValue,
  contrastSource,
  derived,
  flatten,
  makeLayer,
  mergeBaseEntries,
  rgbChannels,
  rule,
  signed,
  type MergedBase,
  type Resolved,
  type SpecLayer,
} from './overrides.ts';
import { BASE_SERIES } from './specs/palettes.ts';
import { NO_PALETTES, paletteSource, type PaletteSource } from './palette-source.ts';
import { THEME_VARIABLE_TABLE } from './generated/variables.ts';
import {
  PALETTE_SLOT,
  PALETTE_VARIABLES,
  type PaletteVariable,
  type ThemeVarEntry,
  type ThemeVarKind,
} from './vocabulary.ts';

export interface ThemeWarning {
  readonly code: 'THEME_VARIABLE_DROPPED' | 'THEME_UNAVAILABLE';
  readonly message: string;
}

export interface ThemeOptions {
  /** The resolved `themeVariables`. Unknown names are ignored (R-CONF-5). */
  readonly themeVariables?: Readonly<Record<string, unknown>>;
  /** `output.cssVariables` (integrator option). `false` writes literal values. Default true. */
  readonly cssVariables?: boolean;
  /**
   * The registered plugin fragments' derived colours (DESIGN §12.1 `themeVariables`). A name the
   * diagram's own table defines keeps the table's (D337).
   */
  readonly rules?: ThemeRuleTable;
  /** The diagram's own theme table (`DiagramPlugin.theme`, D331); none for core's own output. */
  readonly diagram?: DiagramThemeTable;
  /**
   * `theme: 'auto'` (R-THEME-8): the spec used under `prefers-color-scheme: dark`. Colour
   * aliases then move from the root `style` into `styleSheet()`.
   */
  readonly dark?: ThemeSpec;
  readonly warn?: (warning: ThemeWarning) => void;
  /**
   * The render's id prefix, read only when the gradient is on (the pipeline computes it
   * lazily). Default `mermaid`.
   */
  readonly idPrefix?: () => string;
}

/** The render's gradient (D182), for the writer to emit as `<defs>`. */
export interface ThemeGradient {
  /** `<scope>-gradient`, the scope being the id prefix as an XML name (`styleScope`). */
  readonly id: string;
  readonly start: StopColor;
  readonly stop: StopColor;
}

/** A custom property name for the root `style`. */
export type AliasName = `--_${string}`;

/** One render's theme. It records which variables were used, so it is not shared. */
export interface Theme {
  readonly name: string;
  readonly dark: boolean;
  readonly cssVariables: boolean;
  /** A colour variable as paint: `var(--_x)`, or the literal colour. */
  color(name: string): Paint;
  /**
   * The paint for an outline (D182): the render's gradient when `useGradient` is on, else
   * {@link color}. Renderers call it where v12 neo strokes with the gradient.
   */
  outline(name: string): OutlinePaint;
  /** The gradient an {@link outline} refers to; undefined while `useGradient` is off. */
  gradient(): ThemeGradient | undefined;
  /** A length variable (stroke width, font size, token) for an attribute. */
  length(name: string): Length;
  /** A length or size variable as a number, for geometry and measuring. */
  number(name: string): number;
  /**
   * A `padding` variable as a number (D152): a px value as is, or a multiple of the diagram's
   * own `padding` config, which the caller passes.
   */
  padding(name: string, padding: number): number;
  /** The font family, for `font-family`. */
  font(name?: string): SafeValue | ThemeRef;
  /** A filter variable (`dropShadow`) for the `filter` attribute: `var(--_x)` or the literal. */
  filter(name: string): SafeFilter | ThemeRef;
  /** The variable's computed value as written in literal mode. */
  value(name: string): string;
  /** A colour, palette slot or list whose resolved value uses an author override (D931). */
  authorColor?(name: string): string | undefined;
  /** The variable's colour channels, when JS can compute them. */
  rgba(name: string): Rgba | undefined;
  /**
   * Ink for text on a fill the author chose (R-THEME-12): undefined when the theme's node
   * text reads on it, else a colour that does. Unknown and mostly transparent fills keep
   * the theme ink.
   */
  ink(fill: string): SafeColor | undefined;
  /** Declarations for the root `style`: the aliases used so far and what they depend on. */
  rootStyle(): Readonly<Record<AliasName, ThemeRef>>;
  /** {@link rootStyle} as checked `style` text, to pass as the tail of `styleText`. */
  rootStyleText(): StyleText;
  /** The colour aliases for light and dark, for `theme: 'auto'`; undefined otherwise. */
  autoDeclarations(): AutoDeclarations | undefined;
  /**
   * A palette as literal colours (D151, D152): the author's `themeVariables` list if valid,
   * else the theme's; empty when the theme carries none. `name` is a shared palette
   * (`PALETTE_VARIABLES`) or a `palette` variable of the diagram's table, which reads the shared
   * palette its rule names unless the author lists its own (D545).
   */
  palette(name: PaletteVariable | (string & {})): readonly SafeColor[];
  /** {@link palette}'s entries as colour channels, where JS can compute them. */
  paletteRgba(name: PaletteVariable | (string & {})): readonly (Rgba | undefined)[];
}

export type ResolvedTheme = Theme & Required<Pick<Theme, 'authorColor'>>;

export interface AutoDeclarations {
  readonly light: Readonly<Record<AliasName, ThemeRef>>;
  readonly dark: Readonly<Record<AliasName, ThemeRef>>;
}

const WHITE: Rgba = [255, 255, 255, 1];
const AA = 4.5;

const own = (o: object, k: string): boolean => Object.hasOwn(o, k);
function syntax(msg: string): never {
  throw new SyntaxError(msg);
}

/** A call of a colour function; `literal()`, `inline()` and `slot()` are handled by `#evaluate`. */
type Call = Expr & { k: 'call'; fn: Exclude<Fn, 'literal' | 'inline' | 'slot'> };

/** `[get, palette, opaque]` for one spec under one set of overrides. */
type Resolver = readonly [
  get: (name: string) => Resolved,
  palette: {
    (p: string): SafeColor[];
    (p: string, rgba: true): (Rgba | undefined)[];
  },
  opaque: (c: Rgba | undefined, under?: Rgba) => Rgba | undefined,
];

function hslStep(a: Resolved, dh: number, dl: number, css: string): Resolved {
  if (!a[2]) return derived(a, css, undefined);
  const hsl = shiftHsl(a[5] ?? rgbToHsl(a[2]), dh, dl);
  return derived(a, css, hslToRgb(hsl, a[2][3]), hsl);
}

function mixResolved(a: Resolved, b: Resolved, p: number): Resolved {
  const rgba = a[2] && b[2] && mixColors(a[2], b[2], 1 - p / 100);
  const d = derived(a, `color-mix(in srgb,${a[0]} ${num(100 - p)}%,${b[0]})`, rgba);
  return [d[0], d[1], d[2], [...a[3], ...b[3]], authoredBy(a, b)];
}

function contrastResolved(
  [x, y, z]: readonly [Expr, Expr | undefined, Expr | undefined],
  evaluate: (expr: Expr) => Resolved,
  opaque: Resolver[2]
): Resolved {
  const on = evaluate(x);
  const bg = opaque(on[2]);
  const a = evaluate(y as Expr);
  const b = evaluate(z as Expr);
  if (!bg || !a[2] || !b[2])
    return [a[0], a[1], a[2], a[3], contrastSource(on, a, b, a), a[5], a[6]];
  const oa = opaque(a[2], bg) as Rgba;
  const ob = opaque(b[2], bg) as Rgba;
  const ra = contrastRatio(oa, bg);
  const rb = contrastRatio(ob, bg);
  const pick = ra >= AA || ra >= rb ? a : b;
  const { css, plan } = contrastCss(
    on[0],
    [1, a[2], luminance(oa)],
    [1, b[2], luminance(ob)],
    a[6],
    b[6]
  );
  return [css, pick[1], pick[2], on[3], contrastSource(on, a, b, pick), undefined, plan];
}

function literalResolved(
  defs: Readonly<Record<string, ThemeVarEntry>>,
  name: string,
  text: string,
  authored = false
): Resolved {
  const kind = defs[name]?.kind ?? 'color';
  const padding = kind === 'padding' && RE_PADDING.exec(text);
  let lit = text;
  let css = text;
  if (padding) lit = css = `${num(Number(padding[1] ?? 1))}*padding`;
  else if (kind === 'length' || kind === 'padding') {
    lit = num(Number(RE_SIZE.exec(text)?.[1] ?? 0));
    css = lit + 'px';
  }
  const rgba = kind === 'color' ? parseColor(text) : undefined;
  return [css, lit, rgba, [], authored && (kind === 'color' && !rgba ? text : true)];
}

function callExpr(
  e: Call,
  evaluate: (expr: Expr) => Resolved,
  literal: (name: string, text: string, authored?: boolean) => Resolved,
  opaque: Resolver[2],
  ifSet: (v: Expr, fallback: Expr) => Resolved
): Resolved {
  const pct = (x: Expr | undefined): number =>
    x?.k === 'pct' && x.value <= 100 ? x.value : syntax(`${e.fn} needs a percentage`);
  const [x, y, z] = e.args as [Expr, Expr | undefined, Expr | undefined];
  switch (e.fn) {
    case 'mix':
      return mixResolved(evaluate(x), evaluate(y as Expr), pct(z));
    case 'lighten':
      return mixResolved(evaluate(x), literal('', 'white'), pct(y));
    case 'darken':
      return mixResolved(evaluate(x), literal('', 'black'), pct(y));
    case 'lightenHsl':
    case 'darkenHsl': {
      const a = evaluate(x);
      const d = e.fn === 'lightenHsl' ? pct(y) : -pct(y);
      return hslStep(a, 0, d, `hsl(from ${a[0]} h s clamp(0, l ${signed(d)}, 100) / alpha)`);
    }
    case 'adjustHue': {
      const a = evaluate(x);
      const h = y?.k === 'num' ? y.value : NaN;
      if (!(Math.abs(h) <= 360)) syntax('adjustHue needs degrees, ±360');
      return h === 0 ? a : hslStep(a, h, 0, `hsl(from ${a[0]} calc(h ${signed(h)}) s l / alpha)`);
    }
    case 'ifSet':
      return ifSet(x, y as Expr);
    case 'alpha': {
      const a = evaluate(x);
      const p = pct(y);
      const rgba = a[2] && mixColors(a[2], [0, 0, 0, 0], p / 100);
      return derived(a, `color-mix(in srgb,${a[0]} ${num(p)}%,transparent)`, rgba);
    }
    case 'invert': {
      const a = evaluate(x);
      const from = rgbChannels(a);
      return derived(
        a,
        `color(from ${a[0]} srgb calc(1 - r) calc(1 - g) calc(1 - b) / alpha)`,
        from && invertColor(from)
      );
    }
    case 'adjust': {
      const a = evaluate(x);
      const [r, g, b] = e.args
        .slice(1)
        .map((arg) =>
          arg.k === 'num' && Math.abs(arg.value) <= 255
            ? arg.value
            : syntax('adjust needs a number from -255 to 255')
        ) as [number, number, number];
      const from = rgbChannels(a);
      const ch = (c: string, d: number) => `clamp(0, ${c} ${signed(d)}, 255)`;
      const css = `rgb(from ${a[0]} ${ch('r', r)} ${ch('g', g)} ${ch('b', b)} / alpha)`;
      return derived(a, css, from && adjustChannels(from, r, g, b));
    }
    case 'contrast':
      return contrastResolved([x, y, z], evaluate, opaque);
  }
}

function sourceOf(spec: ThemeSpec, layer: SpecLayer, name: string): string | undefined {
  if (own(spec.base, name)) return (spec.base as Record<string, string>)[name];
  if (own(spec.tokens, name))
    return String((spec.tokens as Record<string, number | string | boolean>)[name]);
  if (spec.values && own(spec.values, name)) return spec.values[name];
  return own(layer[1], name) ? String(layer[1][name]) : undefined;
}

/** Resolves every variable of one spec under one set of overrides. */
function makeResolver(
  spec: ThemeSpec,
  layer: SpecLayer,
  overrides: ReadonlyMap<string, string>,
  defs: Readonly<Record<string, ThemeVarEntry>>,
  palettes: PaletteSource = NO_PALETTES
): Resolver {
  const memo = new Map<string, Resolved>();
  const active = new Set<string>();
  const slots = new Map<string, Resolved | undefined>();

  const slot = (p: string, i: number): Resolved | undefined => {
    const key = `${p}${i}`;
    if (slots.has(key)) return slots.get(key);
    const user = palettes.slots.get(key) ?? palettes.user[p]?.[i];
    let r: Resolved | undefined;
    if (user !== undefined) r = literal('', user, true);
    else {
      const entry =
        palettes.spec[p]?.[i] ?? (p === 'seriesColorArray' ? BASE_SERIES[i] : undefined);
      if (entry !== undefined) r = evaluate(rule(entry));
    }
    slots.set(key, r);
    return r;
  };
  const paletteOf = (p: string): string | undefined => {
    if ((PALETTE_VARIABLES as readonly string[]).includes(p)) return p;
    if (defs[p]?.kind !== 'palette') return undefined;
    const reads = !palettes.user[p] && layer[0][p];
    return reads && (PALETTE_VARIABLES as readonly string[]).includes(reads) ? reads : p;
  };
  function palette(p: string): SafeColor[];
  function palette(p: string, rgba: true): (Rgba | undefined)[];
  function palette(p: string, rgba?: true): (SafeColor | Rgba | undefined)[] {
    const src = paletteOf(p) ?? p;
    const n = (palettes.user[src] ?? palettes.spec[src] ?? []).length;
    return Array.from({ length: n }, (_, i) => {
      const r = slot(src, i);
      return rgba ? r?.[2] : ((checkColor(r?.[1] ?? '') ?? 'currentColor') as SafeColor);
    });
  }
  const source = (name: string): string | undefined => sourceOf(spec, layer, name);
  const get = (name: string): Resolved => memo.get(name) ?? once(name, name, false);
  const once = (key: string, name: string, isWritten: boolean): Resolved => {
    if (active.has(key)) throw new Error(`Theme rule cycle through ${name}`);
    active.add(key);
    const r = isWritten ? (fromSpec(name) ?? unset(name)) : compute(name);
    active.delete(key);
    memo.set(key, r);
    return r;
  };
  const unset = (name: string): Resolved => {
    const fb = defs[name]?.kind === 'filter' ? 'none' : 'currentColor';
    return [fb, fb, undefined, []];
  };
  const literal = (name: string, text: string, authored = false): Resolved =>
    literalResolved(defs, name, text, authored);
  const compute = (name: string): Resolved => {
    if (defs[name]?.kind === 'palette') {
      const lit = palette(name).join(',');
      return [lit, lit, undefined, [], !!palettes.user[paletteOf(name) ?? name]];
    }
    const user = overrides.get(name);
    if (user !== undefined) {
      const r = literal(name, user, true);
      if (r[2] !== undefined || defs[name]?.kind !== 'color') return r;
      return [r[0], r[1], fromSpec(name)?.[2], r[3], r[4]];
    }
    return fromSpec(name) ?? unset(name);
  };
  const fromSpec = (name: string): Resolved | undefined => {
    const text = source(name);
    if (text !== undefined)
      return own(spec.base, name) && defs[name]?.kind === 'color' && !checkColor(text)
        ? evaluate(rule(text))
        : literal(name, text);
    if (own(layer[0], name)) return evaluate(rule(layer[0][name]!));
    const m = !own(defs, name) && PALETTE_SLOT.exec(name);
    return m ? entry(m[1]!, +m[2]!) : undefined;
  };
  const entry = (p: string, i: number): Resolved => {
    const r = slot(p, i);
    if (!r) return literal('', 'currentColor');
    return p === 'seriesColorArray' ? r : asLiteral(r);
  };
  const slotCall = (x: Expr, n: Expr, b: Expr): Resolved => {
    const p = x.k === 'ref' ? paletteOf(x.name) : undefined;
    if (p === undefined) syntax('slot needs a palette');
    if (n.k !== 'num' || !Number.isInteger(n.value) || n.value < 0)
      syntax('slot needs a slot number');
    const list = palettes.user[p] ?? palettes.spec[p];
    return list?.length ? entry(p, n.value) : evaluate(b);
  };
  const ifSet = (v: Expr, fallback: Expr): Resolved => {
    const m = v.k === 'ref' && !own(defs, v.name) ? PALETTE_SLOT.exec(v.name) : null;
    if (v.k !== 'ref' || (!m && !own(defs, v.name))) syntax('ifSet needs a variable');
    const set = m
      ? palettes.slots.has(v.name) || palettes.user[m[1]!]?.[+m[2]!] !== undefined
      : overrides.has(v.name);
    if (set) return evaluate(v);
    const b = evaluate(fallback);
    return m ? b : [`var(--mermaid-${v.name},${b[0]})`, b[1], b[2], b[3], b[4], b[5], b[6]];
  };
  const evalCall = (e: Expr & { k: 'call' }): Resolved => {
    const [x, y, z] = e.args as [Expr, Expr | undefined, Expr | undefined];
    if (e.fn === 'inline') {
      if (x.k !== 'ref' || !own(defs, x.name)) syntax('inline needs a variable');
      if (y !== undefined && source(x.name) === undefined && !layer[2].has(x.name))
        return evaluate(y);
      const key = ' ' + x.name;
      return memo.get(key) ?? once(key, x.name, true);
    }
    if (e.fn === 'slot') return slotCall(x, y as Expr, z as Expr);
    return e.fn !== 'literal'
      ? callExpr(e as Call, evaluate, literal, opaque, ifSet)
      : asLiteral(evaluate(x));
  };
  const evaluate = (e: Expr): Resolved => {
    switch (e.k) {
      case 'pct':
        return syntax(
          'A percentage is only an argument of mix, lighten, darken, lightenHsl, darkenHsl or alpha'
        );
      case 'num':
        return syntax('A plain number is only an argument of adjust or adjustHue');
      case 'lit':
        return literal('', e.text);
      case 'ref': {
        if (own(defs, e.name)) {
          const g = get(e.name);
          return [`var(--_${defs[e.name]!.alias})`, g[1], g[2], [e.name], g[4], g[5], g[6]];
        }
        const s = fromSpec(e.name);
        if (s) return s;
        if (parseColor(e.name) === undefined) syntax(`Unknown colour ${e.name}`);
        return literal('', e.name);
      }
      case 'call':
        return evalCall(e);
    }
  };
  const opaque = (c: Rgba | undefined, under?: Rgba): Rgba | undefined => {
    if (!c || c[3] >= 1) return c;
    const bg = under ?? opaque(get('background')[2], WHITE) ?? WHITE;
    return composite(c, bg);
  };
  return [get, palette, opaque];
}

function checkOverrides(
  vars: Readonly<Record<string, unknown>> | undefined,
  defs: Readonly<Record<string, ThemeVarEntry>>,
  warn: ThemeOptions['warn']
): Map<string, string> {
  const out = new Map<string, string>();
  if (!vars) return out;
  for (const name of Object.keys(vars)) {
    const def = own(defs, name) ? defs[name] : undefined;
    const raw = vars[name];
    // A palette variable is a list, checked with the palettes (`paletteSource`).
    if (!def || def.kind === 'palette' || raw === undefined || raw === null || raw === '') continue;
    const v = checkValue(def.kind, raw);
    if (v === undefined) {
      warn?.({
        code: 'THEME_VARIABLE_DROPPED',
        message: `themeVariables.${name} value ${JSON.stringify(String(raw).slice(0, 60))} is not allowed and was dropped.`,
      });
      continue;
    }
    out.set(name, v);
  }
  return out;
}

// `[alias, kind, ref]`
type VarInfo = readonly [alias: string, kind: ThemeVarKind, ref: ThemeRef];

/** `rootStyleText()` by the names used: one step per name, in the order they were first used. */
type RootTexts = [NotedText | undefined, Map<string, RootTexts>];

function declsOf(
  defVar: (name: string) => VarInfo,
  get: Resolver[0],
  names: Iterable<string>,
  colours: boolean | undefined
): Record<AliasName, ThemeRef> {
  const out: Record<AliasName, ThemeRef> = {};
  const seen = new Set<string>();
  const visit = (name: string): void => {
    if (seen.has(name)) return;
    seen.add(name);
    const res = get(name);
    const d = defVar(name);
    if (colours === undefined || (d[1] === 'color') === colours)
      out[`--_${d[0]}`] = `var(--mermaid-${name},${res[0]})` as ThemeRef;
    for (const dep of res[3]) visit(dep);
  };
  for (const name of names) visit(name);
  return out;
}

function rootStyleTextOf(
  rootTexts: RootTexts,
  defVar: (name: string) => VarInfo,
  get: Resolver[0],
  u: ReadonlySet<string>,
  hasNight: boolean
): StyleText {
  // A walk down the names used, not a key joined from them on every render.
  let at = rootTexts;
  for (const name of u) {
    let next = at[1].get(name);
    if (!next) at[1].set(name, (next = [undefined, new Map<string, RootTexts>()]));
    at = next;
  }
  at[0] ??= { text: styleText(declsOf(defVar, get, u, hasNight ? false : undefined)) };
  return noteRootText(at[0]);
}

function gradientOf(get: Resolver[0], vars: boolean, idPrefix = 'mermaid'): ThemeGradient {
  const stop = (name: string): StopColor => {
    const lit = get(name)[1];
    return (vars ? `var(--mermaid-${name},${lit})` : lit) as StopColor;
  };
  return {
    id: `${styleScope(idPrefix)}-gradient`,
    start: stop('gradientStart'),
    stop: stop('gradientStop'),
  };
}

/** Builds and caches shared resolved state for one render's theme: `[create, replayWarnings]`. */
type ThemeParts = readonly [
  create: (spec: ThemeSpec, options: ThemeOptions) => ResolvedTheme,
  replayWarnings: (warn: ThemeOptions['warn']) => boolean,
];

function makeParts(
  spec: ThemeSpec,
  options: ThemeOptions,
  tv: Readonly<Record<string, unknown>> | undefined,
  base: LeafBase = buildBase(options.diagram, options.rules)
): ThemeParts {
  const [defs, byName, tablePalettes, fragment, table] = base;
  const warnings: ThemeWarning[] = [];
  const warn = (w: ThemeWarning): void => {
    warnings.push(w);
    options.warn?.(w);
  };
  const overrides = checkOverrides(tv, defs, warn);
  const authorDark = tv?.darkMode === true || tv?.darkMode === 'true';
  const darkMode = spec.dark || authorDark;
  const mainLayer = darkMode
    ? (base[6] ??= makeLayer(table, fragment, spec, true))
    : (base[5] ??= makeLayer(table, fragment, spec, false));
  const make = (s: ThemeSpec, layer: SpecLayer, w?: ThemeOptions['warn']): Resolver =>
    makeResolver(s, layer, overrides, defs, paletteSource(s, tv, w, authorDark, tablePalettes));
  const [getMain, mainPalette, mainOpaque] = make(spec, mainLayer, warn);
  const night = options.dark
    ? make(options.dark, (base[7] ??= makeLayer(table, fragment, options.dark, true)))[0]
    : undefined;
  const palettes = new Map<string, readonly SafeColor[]>();
  const rootTexts: RootTexts = [undefined, new Map<string, RootTexts>()];
  const paddings = new Map<string, readonly [scale: boolean, n: number]>();
  const numbers = new Map<string, number>();
  let hasGradient: boolean | undefined;
  let nodeText: readonly [rgba: Rgba | undefined, lum: number | undefined] | undefined;

  const defVar = (name: string): VarInfo => {
    const d = byName.get(name);
    if (!d) throw new TypeError(`Unknown theme variable ${JSON.stringify(name)}`);
    return d;
  };
  const reqVar = (name: string, kind: ThemeVarKind, as: string = kind): VarInfo => {
    const d = defVar(name);
    if (d[1] !== kind) throw new TypeError(`${name} is not a ${as}`);
    return d;
  };
  // `opts.idPrefix` itself is read only when the gradient is on.
  const resolveGradient = (vars: boolean, opts: ThemeOptions): ThemeGradient | null => {
    hasGradient ??= getMain('useGradient')[1] === 'true';
    return hasGradient ? gradientOf(getMain, vars, opts.idPrefix?.()) : null;
  };
  const create = (s: ThemeSpec, opts: ThemeOptions): ResolvedTheme => {
    const vars = opts.cssVariables !== false;
    const u = new Set<string>();
    let g: ThemeGradient | null | undefined;
    const gradient = (): ThemeGradient | undefined =>
      (g = g !== undefined ? g : resolveGradient(vars, opts)) ?? undefined;
    const ref = (name: string, kind: ThemeVarKind, as?: string): ThemeRef | undefined => {
      const d = reqVar(name, kind, as);
      if (!vars) return undefined;
      u.add(name);
      return d[2];
    };
    const color = (name: string): Paint => {
      const d = reqVar(name, 'color', 'colour');
      return vars ? (u.add(name), d[2]) : (getMain(name)[1] as SafeColor);
    };
    // Made per theme, as each theme's own functions; the caches they read are the parts'.
    const number = (name: string): number => {
      let n = numbers.get(name);
      if (n !== undefined) return n;
      const kind = defVar(name)[1];
      if (kind !== 'length' && kind !== 'padding' && kind !== 'opacity')
        throw new TypeError(`${name} is not a length`);
      numbers.set(name, (n = Number(getMain(name)[1])));
      return n;
    };
    const padding = (name: string, pad: number): number => {
      let entry = paddings.get(name);
      if (!entry) {
        reqVar(name, 'padding');
        const lit = getMain(name)[1];
        const m = RE_PADDING.exec(lit);
        paddings.set(name, (entry = m ? [true, Number(m[1] ?? 1)] : [false, Number(lit)]));
      }
      return entry[0] ? entry[1] * pad : entry[1];
    };
    const ink = (fill: string): SafeColor | undefined => {
      const c = parseColor(fill);
      if (!c || c[3] < 0.5) return undefined;
      const bg = mainOpaque(c) as Rgba;
      const lbg = luminance(bg);
      if (!nodeText) {
        const rgba = getMain('nodeTextColor')[2];
        nodeText = [rgba, rgba && rgba[3] >= 1 ? luminance(rgba) : undefined];
      }
      if (nodeText[0]) {
        const lt = nodeText[1] ?? luminance(mainOpaque(nodeText[0], bg) as Rgba);
        if (lumRatio(lt, lbg) >= AA) return undefined;
      }
      return ((lbg + 0.05) / 0.05 >= 1.05 / (lbg + 0.05) ? '#000000' : '#ffffff') as SafeColor;
    };
    const palette = (name: PaletteVariable | (string & {})): readonly SafeColor[] => {
      let list = palettes.get(name);
      if (!list) palettes.set(name, (list = mainPalette(name)));
      return list;
    };
    const value = (name: string): string => getMain(name)[1];
    const rgba = (name: string): Rgba | undefined => getMain(name)[2];
    const paletteRgba = (name: PaletteVariable | (string & {})): readonly (Rgba | undefined)[] =>
      mainPalette(name, true);
    const authorColor = (name: string): string | undefined => {
      const r = getMain(name);
      if (typeof r[4] === 'string') return r[4];
      return r[4] ? r[1] : undefined;
    };
    const theme: ResolvedTheme = {
      name: s.name,
      dark: darkMode,
      cssVariables: vars,
      color,
      // Through the theme, so a replaced `color` draws outlines too.
      outline: (name) => {
        const gr = gradient();
        return gr ? (`url(#${gr.id})` as GradientRef) : theme.color(name);
      },
      gradient,
      length: (name) => ref(name, 'length') ?? Number(getMain(name)[1]),
      number,
      padding,
      font: (name = 'fontFamily') =>
        vars ? (u.add(name), defVar(name)[2]) : (getMain(name)[1] as SafeValue),
      filter: (name) => ref(name, 'filter') ?? (getMain(name)[1] as SafeFilter),
      value,
      authorColor,
      rgba,
      ink,
      rootStyle: () => (vars ? declsOf(defVar, getMain, u, night ? false : undefined) : {}),
      rootStyleText: () =>
        vars ? rootStyleTextOf(rootTexts, defVar, getMain, u, Boolean(night)) : ('' as StyleText),
      autoDeclarations: () =>
        vars && night
          ? { light: declsOf(defVar, getMain, u, true), dark: declsOf(defVar, night, u, true) }
          : undefined,
      paletteRgba,
      palette,
    };
    return theme;
  };
  const replayWarnings = (w: ThemeOptions['warn']): boolean => {
    if (w) for (const msg of warnings) w(msg);
    return warnings.length === 0;
  };
  return [create, replayWarnings];
}

const PARTS: KeptLevel<ThemeParts> = new WeakMap();
const NONE = {};

type LeafBase = MergedBase<VarInfo>;

const varInfo = (v: ThemeVarEntry): VarInfo => [v.alias, v.kind, `var(--_${v.alias})` as ThemeRef];

// Built lazily on first theme resolution (DESIGN §14: no eager module-scope loops).
const CORE_BY_NAME = new Map<string, VarInfo>();
const CORE_PALETTES: string[] = [];
const LEAF_BASE = new WeakMap<object, LeafBase>();

const buildBase = (
  table: DiagramThemeTable | undefined,
  rules: ThemeRuleTable | undefined
): LeafBase => {
  if (CORE_BY_NAME.size === 0) {
    for (const name of Object.keys(THEME_VARIABLE_TABLE)) {
      const e = THEME_VARIABLE_TABLE[name]!;
      CORE_BY_NAME.set(name, varInfo(e));
      if (e.kind === 'palette') CORE_PALETTES.push(name);
    }
  }
  return mergeBaseEntries(table, rules, CORE_BY_NAME, CORE_PALETTES, varInfo);
};

const hasKeys = (o: Readonly<Record<string, unknown>>): boolean => {
  for (const k in o) if (own(o, k)) return true;
  return false;
};

let lastPlain:
  | [
      ThemeSpec,
      ThemeSpec | undefined,
      DiagramThemeTable | undefined,
      ThemeRuleTable | undefined,
      ThemeParts,
    ]
  | undefined;

function keptParts(
  spec: ThemeSpec,
  options: ThemeOptions,
  tv: Readonly<Record<string, unknown>> | undefined,
  key: string
): ThemeParts {
  if (
    key === '' &&
    lastPlain &&
    spec === lastPlain[0] &&
    options.dark === lastPlain[1] &&
    options.diagram === lastPlain[2] &&
    options.rules === lastPlain[3]
  )
    return lastPlain[4];
  const leaf = keptLeaf(PARTS, [
    spec,
    options.dark ?? NONE,
    options.diagram ?? NONE,
    options.rules ?? NONE,
  ]);
  let base = LEAF_BASE.get(leaf);
  if (!base) LEAF_BASE.set(leaf, (base = buildBase(options.diagram, options.rules)));
  const [parts, hit] = kept(leaf, key, () => makeParts(spec, options, tv, base));
  const clean = parts[1](hit ? options.warn : undefined);
  if (key === '' && clean) lastPlain = [spec, options.dark, options.diagram, options.rules, parts];
  return parts;
}

export function createTheme(spec: ThemeSpec, options: ThemeOptions = {}): ResolvedTheme {
  const tv = flatten(options.themeVariables, options.diagram);
  // `''` is no value's key. The table is part of the path, so the overrides as given will do.
  const key = tv === undefined || !hasKeys(tv) ? '' : dataKey(options.themeVariables);
  const parts =
    key === undefined ? makeParts(spec, options, tv) : keptParts(spec, options, tv, key);
  return parts[0](spec, options);
}
