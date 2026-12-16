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
  formatColor,
  hslToRgb,
  invertColor,
  khromaRgb,
  luminance,
  mixColors,
  parseColor,
  rgbToHsl,
  shiftHsl,
  type Hsl,
  type Rgba,
} from './color.ts';
import type { DiagramThemeTable } from './diagram.ts';
import { contrastCss, type ContrastPlan } from './contrast-css.ts';
import { parseRule, type Expr, type Fn } from './dsl.ts';
import type { ThemeRuleTable, ThemeSpec } from './spec.ts';
import {
  RE_PADDING,
  RE_SIZE,
  checkValue,
  flatten,
  makeLayer,
  mergeBaseEntries,
  type Literals,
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

interface Resolved {
  /** The fallback inside `var(--mermaid-x, …)`. */
  readonly css: string;
  /** The value in literal mode. */
  readonly lit: string;
  readonly rgba: Rgba | undefined;
  /**
   * khroma's HSL channels, when an HSL step made the colour: the next HSL step starts from
   * them, so a hue survives lightness 0 or 100 as it does in v12 (D258).
   */
  readonly hsl?: Hsl;
  /** True for a computed author colour, or the original CSS colour when it needs a browser. */
  readonly authored?: boolean | string | undefined;
  /** Variables `css` references. */
  readonly deps: readonly string[];
  /** Live luminance partition when `contrast()` made the colour, for outer `contrast()` (#1360). */
  readonly contrast?: ContrastPlan;
}

/** v12's khroma rounds through HSL before a subsequent RGB operation (D258). */
function rgbChannels(a: Resolved): Rgba | undefined {
  return a.hsl && a.rgba ? khromaRgb(a.rgba) : a.rgba;
}

/** Apply one colour operation while keeping the source's author and CSS dependencies. */
function derived(source: Resolved, css: string, rgba: Rgba | undefined, hsl?: Hsl): Resolved {
  return {
    css,
    lit: rgba ? formatColor(rgba) : source.lit,
    rgba,
    hsl,
    authored: source.authored,
    deps: source.deps,
  };
}

/** Freeze a derived colour to its literal value, discarding CSS dependencies and contrast plans. */
function asLiteral(value: Resolved): Resolved {
  return { ...value, css: value.lit, deps: [], contrast: undefined };
}

function authoredBy(a: Resolved, b: Resolved): Resolved['authored'] {
  return typeof b.authored === 'string' ? b.authored : a.authored || b.authored;
}

// A contrast choice depends on both candidates, even when one has no computable channels.
function contrastSource(on: Resolved, a: Resolved, b: Resolved, pick: Resolved) {
  const candidates = authoredBy(a, b);
  return typeof candidates === 'string' ? candidates : authoredBy(pick, on);
}

const WHITE: Rgba = [255, 255, 255, 1];
const AA = 4.5;

const own = (o: object, k: string): boolean => Object.hasOwn(o, k);

const parsed = new Map<string, Expr>();
function rule(source: string): Expr {
  let e = parsed.get(source);
  if (!e) {
    e = parseRule(source);
    parsed.set(source, e);
  }
  return e;
}

/** A call of a colour function; `literal()`, `inline()` and `slot()` are handled by `evaluate`. */
type Call = Expr & { k: 'call'; fn: Exclude<Fn, 'literal' | 'inline' | 'slot'> };

/** Resolves every variable of one spec under one set of overrides. */
class Resolver {
  private readonly memo = new Map<string, Resolved>();
  private readonly active = new Set<string>();

  constructor(
    private readonly spec: ThemeSpec,
    private readonly rules: ThemeRuleTable,
    /**
     * What the theme writes beyond its base, tokens and values: the diagram's family values and
     * tokens (D331), which beat every rule as spec values do, and the names the spec's rules and
     * the family's rules write, for `inline(v, b)`.
     */
    private readonly writes: { readonly lits: Literals; readonly rules: ReadonlySet<string> },
    private readonly overrides: ReadonlyMap<string, string>,
    private readonly defs: Readonly<Record<string, ThemeVarEntry>>,
    private readonly palettes: PaletteSource = NO_PALETTES
  ) {}

  private readonly slots = new Map<string, Resolved | undefined>();

  /**
   * Entry `i` of a palette: the author's numbered override, else the author's list, else the
   * theme's colour or rule, else for the series v12 theme-base's derivation (`BASE_SERIES`).
   * Undefined past the end of every list.
   */
  slot(p: string, i: number): Resolved | undefined {
    const key = `${p}${i}`;
    // Only theme specs write palette rules, so no author input can make a cycle here.
    if (this.slots.has(key)) return this.slots.get(key);
    const user = this.palettes.slots.get(key) ?? this.palettes.user[p]?.[i];
    let r: Resolved | undefined;
    if (user !== undefined) r = this.literal('', user, true);
    else {
      const entry =
        this.palettes.spec[p]?.[i] ?? (p === 'seriesColorArray' ? BASE_SERIES[i] : undefined);
      if (entry !== undefined) r = this.evaluate(rule(entry));
    }
    this.slots.set(key, r);
    return r;
  }

  /**
   * The palette a name reads: a shared one itself; a table's `palette` variable its own list, or,
   * where the author leaves it unset, the shared palette its rule names (D545). Else undefined.
   */
  private paletteOf(p: string): string | undefined {
    if ((PALETTE_VARIABLES as readonly string[]).includes(p)) return p;
    if (this.defs[p]?.kind !== 'palette') return undefined;
    const reads = !this.palettes.user[p] && this.rules[p];
    return reads && (PALETTE_VARIABLES as readonly string[]).includes(reads) ? reads : p;
  }

  /** The palette's entries as literal colours, or as channels, read through `paletteOf`. */
  palette(p: string): SafeColor[];
  palette(p: string, rgba: true): (Rgba | undefined)[];
  palette(p: string, rgba?: true): (SafeColor | Rgba | undefined)[] {
    const source = this.paletteOf(p) ?? p;
    const n = (this.palettes.user[source] ?? this.palettes.spec[source] ?? []).length;
    return Array.from({ length: n }, (_, i) => {
      const r = this.slot(source, i);
      return rgba ? r?.rgba : ((checkColor(r?.lit ?? '') ?? 'currentColor') as SafeColor);
    });
  }

  /**
   * Whether the theme wrote `name`: the spec's base, tokens, values or rules, or a family entry.
   * A shared or diagram light/dark rule does not count, nor does the author's override.
   */
  private isSet(name: string): boolean {
    return this.source(name) !== undefined || this.writes.rules.has(name);
  }

  /** The spec's own value or rule, ignoring overrides. */
  private source(name: string): string | undefined {
    const s = this.spec;
    if (own(s.base, name)) return (s.base as Record<string, string>)[name];
    if (own(s.tokens, name))
      return String((s.tokens as Record<string, number | string | boolean>)[name]);
    if (s.values && own(s.values, name)) return s.values[name];
    const { lits } = this.writes;
    return own(lits, name) ? String(lits[name]) : undefined;
  }

  get(name: string): Resolved {
    const hit = this.memo.get(name);
    if (hit) return hit;
    return this.once(name, name, false);
  }

  /**
   * `name` as the theme wrote it, for `inline()`: its value or rule, never the author's override
   * of it. The rule's own references still follow their overrides.
   */
  private written(name: string): Resolved {
    const key = ' ' + name;
    const hit = this.memo.get(key);
    if (hit) return hit;
    return this.once(key, name, true);
  }

  private once(key: string, name: string, isWritten: boolean): Resolved {
    if (this.active.has(key)) throw new Error(`Theme rule cycle through ${name}`);
    this.active.add(key);
    const r = isWritten ? (this.fromSpec(name) ?? this.unset(name)) : this.compute(name);
    this.active.delete(key);
    this.memo.set(key, r);
    return r;
  }

  private unset(name: string): Resolved {
    const fallback = this.defs[name]?.kind === 'filter' ? 'none' : 'currentColor';
    return { css: fallback, lit: fallback, rgba: undefined, deps: [] };
  }

  private literal(name: string, text: string, authored = false): Resolved {
    const kind = this.defs[name]?.kind ?? 'color';
    const padding = kind === 'padding' && RE_PADDING.exec(text);
    let lit = text;
    let css = text;
    if (padding) {
      lit = css = `${num(Number(padding[1] ?? 1))}*padding`;
    } else if (kind === 'length' || kind === 'padding') {
      lit = num(Number(RE_SIZE.exec(text)?.[1] ?? 0));
      css = lit + 'px';
    }
    const rgba = kind === 'color' ? parseColor(text) : undefined;
    return {
      css,
      lit,
      rgba,
      authored: authored && (kind === 'color' && !rgba ? text : true),
      deps: [],
    };
  }

  private compute(name: string): Resolved {
    if (this.defs[name]?.kind === 'palette') {
      // A palette has no CSS variable: its value is its colours, comma-separated (D545).
      const source = this.paletteOf(name) ?? name;
      const lit = this.palette(name).join(',');
      return { css: lit, lit, rgba: undefined, authored: !!this.palettes.user[source], deps: [] };
    }
    const user = this.overrides.get(name);
    if (user !== undefined) {
      const r = this.literal(name, user, true);
      // A colour JS cannot compute (oklch, var()) keeps the theme's value for derivation.
      if (r.rgba !== undefined || this.defs[name]?.kind !== 'color') return r;
      return { ...r, rgba: this.fromSpec(name)?.rgba };
    }
    return this.fromSpec(name) ?? this.unset(name);
  }

  private fromSpec(name: string): Resolved | undefined {
    const text = this.source(name);
    // A base colour that is not a CSS colour is a rule (`invert(background)`, #797).
    if (text !== undefined)
      return own(this.spec.base, name) && this.defs[name]?.kind === 'color' && !checkColor(text)
        ? this.evaluate(rule(text))
        : this.literal(name, text);
    if (own(this.rules, name)) return this.evaluate(rule(this.rules[name]!));
    const slot = !own(this.defs, name) && PALETTE_SLOT.exec(name);
    return slot ? this.entry(slot[1]!, +slot[2]!) : undefined;
  }

  /** A rule's read of palette entry `i`, `bkgColorArray2` or `slot()`'s (D258, D332, D474). */
  private entry(p: string, i: number): Resolved {
    const r = this.slot(p, i);
    // A series entry reads as the theme wrote it, so its CSS follows the base colours as the
    // rule it replaces did (D332).
    if (!r) return this.literal('', 'currentColor');
    return p === 'seriesColorArray' ? r : asLiteral(r);
  }

  private evaluate(e: Expr): Resolved {
    switch (e.k) {
      case 'pct':
        throw new SyntaxError(
          'A percentage is only an argument of mix, lighten, darken, lightenHsl, darkenHsl or alpha'
        );
      case 'num':
        throw new SyntaxError('A plain number is only an argument of adjust or adjustHue');
      case 'lit':
        return this.literal('', e.text);
      case 'ref': {
        if (own(this.defs, e.name))
          return {
            ...this.get(e.name),
            css: `var(--_${this.defs[e.name]!.alias})`,
            deps: [e.name],
          };
        const s = this.fromSpec(e.name);
        if (s) return s;
        if (parseColor(e.name) === undefined) throw new SyntaxError(`Unknown colour ${e.name}`);
        return this.literal('', e.name);
      }
      case 'call': {
        const [x] = e.args as [Expr];
        if (e.fn === 'inline') {
          // A shared input as the theme wrote it (D332): its value or rule, CSS included, with
          // no alias of its own, so a diagram reads each theme's own shape byte-identically. The
          // author's override of the input is not read: it reaches only what reads the input
          // itself, as in v12 (an author's scaleLabelColor recolours cScaleLabel, not sequence).
          if (x.k !== 'ref' || !own(this.defs, x.name))
            throw new SyntaxError('inline needs a variable');
          // `inline(v, b)`: b where the theme did not write v.
          const b = e.args[1];
          if (b !== undefined && !this.isSet(x.name)) return this.evaluate(b);
          return this.written(x.name);
        }
        if (e.fn === 'slot') {
          // The slot when the palette is non-empty, else the fallback (D474).
          const [, n, b] = e.args as [Expr, Expr, Expr];
          // A table's palette reads its shared one as palette() does (D545, D749).
          const p = x.k === 'ref' ? this.paletteOf(x.name) : undefined;
          if (p === undefined) throw new SyntaxError('slot needs a palette');
          if (n.k !== 'num' || !Number.isInteger(n.value) || n.value < 0)
            throw new SyntaxError('slot needs a slot number');
          const list = this.palettes.user[p] ?? this.palettes.spec[p];
          return list?.length ? this.entry(p, n.value) : this.evaluate(b);
        }
        if (e.fn !== 'literal') return this.call(e as Call);
        // The computed colour, written as a literal (D332): a hue turn stays byte-identical
        // to the value a theme pinned.
        return asLiteral(this.evaluate(x));
      }
    }
  }

  private call(e: Call): Resolved {
    const pct = (x: Expr | undefined): number => {
      if (x?.k !== 'pct' || x.value > 100) throw new SyntaxError(`${e.fn} needs a percentage`);
      return x.value;
    };
    const [x, y, z] = e.args as [Expr, Expr | undefined, Expr | undefined];
    switch (e.fn) {
      case 'mix':
        return this.mix(this.evaluate(x), this.evaluate(y as Expr), pct(z));
      case 'lighten':
        return this.mix(this.evaluate(x), this.literal('', 'white'), pct(y));
      case 'darken':
        return this.mix(this.evaluate(x), this.literal('', 'black'), pct(y));
      case 'lightenHsl':
      case 'darkenHsl': {
        // khroma's lighten/darken, as v12's classic themes derive with them (D117).
        const a = this.evaluate(x);
        const d = e.fn === 'lightenHsl' ? pct(y) : -pct(y);
        // Clamped as khroma does: relative colour syntax keeps an out-of-range lightness.
        const l = `l ${d < 0 ? '-' : '+'} ${num(Math.abs(d))}`;
        return this.hslStep(a, 0, d, `hsl(from ${a.css} h s clamp(0, ${l}, 100) / alpha)`);
      }
      case 'adjustHue':
        return this.adjustHue(this.evaluate(x), y);
      case 'ifSet':
        return this.ifSet(x, y as Expr);
      case 'alpha': {
        const a = this.evaluate(x);
        const p = pct(y);
        const rgba = a.rgba && mixColors(a.rgba, [0, 0, 0, 0], p / 100);
        return derived(a, `color-mix(in srgb,${a.css} ${num(p)}%,transparent)`, rgba);
      }
      case 'invert':
        return this.invert(this.evaluate(x));
      case 'adjust': {
        // khroma's adjust(c, { r, g, b }), as v12's quadrant fills derive (D232).
        const a = this.evaluate(x);
        const [r, g, b] = e.args.slice(1).map((arg) => {
          if (arg.k !== 'num' || Math.abs(arg.value) > 255)
            throw new SyntaxError('adjust needs a number from -255 to 255');
          return arg.value;
        }) as [number, number, number];
        // After an HSL step, khroma's own conversion, as for invert (D258).
        const from = rgbChannels(a);
        const rgba = from && adjustChannels(from, r, g, b);
        // Clamped as khroma does: relative colour syntax keeps an out-of-range channel.
        const ch = (c: string, d: number) =>
          `clamp(0, ${c} ${d < 0 ? '-' : '+'} ${num(Math.abs(d))}, 255)`;
        const css = `rgb(from ${a.css} ${ch('r', r)} ${ch('g', g)} ${ch('b', b)} / alpha)`;
        return derived(a, css, rgba);
      }
      case 'contrast': {
        const on = this.evaluate(x);
        const bg = this.opaque(on.rgba);
        const a = this.evaluate(y as Expr);
        const b = this.evaluate(z as Expr);
        if (!bg || !a.rgba || !b.rgba) return { ...a, authored: contrastSource(on, a, b, a) };
        const oa = this.opaque(a.rgba, bg) as Rgba;
        const ob = this.opaque(b.rgba, bg) as Rgba;
        const ra = contrastRatio(oa, bg);
        const rb = contrastRatio(ob, bg);
        const pick = ra >= AA || ra >= rb ? a : b;
        const { css, plan } = contrastCss(
          on.css,
          [1, a.rgba, luminance(oa)],
          [1, b.rgba, luminance(ob)],
          a.contrast,
          b.contrast
        );
        return {
          css,
          lit: pick.lit,
          rgba: pick.rgba,
          authored: contrastSource(on, a, b, pick),
          deps: on.deps,
          contrast: plan,
        };
      }
    }
  }

  /**
   * An HSL step (khroma's `adjust`, `lighten`, `darken`; D117, D258). It starts from the HSL
   * channels of an earlier HSL step, as khroma reads v12's hsl() strings.
   */
  private hslStep(a: Resolved, dh: number, dl: number, css: string): Resolved {
    if (!a.rgba) return derived(a, css, undefined);
    const hsl = shiftHsl(a.hsl ?? rgbToHsl(a.rgba), dh, dl);
    const rgba = hslToRgb(hsl, a.rgba[3]);
    return derived(a, css, rgba, hsl);
  }

  /** khroma's `adjust(c, { h })`, v12's cScale hue steps (D258). */
  private adjustHue(a: Resolved, deg: Expr | undefined): Resolved {
    const h = deg?.k === 'num' ? deg.value : NaN;
    if (!(Math.abs(h) <= 360)) throw new SyntaxError('adjustHue needs degrees, ±360');
    if (h === 0) return a;
    const turn = `calc(h ${h < 0 ? '-' : '+'} ${num(Math.abs(h))})`;
    return this.hslStep(a, h, 0, `hsl(from ${a.css} ${turn} s l / alpha)`);
  }

  /** v12's `this.v || derived`: the author's value, else the theme's derivation (D258). */
  private ifSet(v: Expr, fallback: Expr): Resolved {
    const slot = v.k === 'ref' && !own(this.defs, v.name) ? PALETTE_SLOT.exec(v.name) : null;
    if (v.k !== 'ref' || (!slot && !own(this.defs, v.name)))
      throw new SyntaxError('ifSet needs a variable');
    const set = slot
      ? this.palettes.slots.has(v.name) || this.palettes.user[slot[1]!]?.[+slot[2]!] !== undefined
      : this.overrides.has(v.name);
    if (set) return this.evaluate(v);
    const b = this.evaluate(fallback);
    // A palette entry is literal only, so it has no CSS variable to prefer.
    return slot ? b : { ...b, css: `var(--mermaid-${v.name},${b.css})` };
  }

  private invert(a: Resolved): Resolved {
    // After an HSL step, khroma's own conversion, as v12's invert of an hsl() string (D258).
    const from = rgbChannels(a);
    const rgba = from && invertColor(from);
    // Relative colour syntax, so the inverse follows a host override of `a` (R-THEME-4).
    const css = `color(from ${a.css} srgb calc(1 - r) calc(1 - g) calc(1 - b) / alpha)`;
    return derived(a, css, rgba);
  }

  private mix(a: Resolved, b: Resolved, p: number): Resolved {
    const rgba = a.rgba && b.rgba && mixColors(a.rgba, b.rgba, 1 - p / 100);
    const css = `color-mix(in srgb,${a.css} ${num(100 - p)}%,${b.css})`;
    return { ...derived(a, css, rgba), authored: authoredBy(a, b), deps: [...a.deps, ...b.deps] };
  }

  /** A colour composited over `under` (default: the background), so contrast is honest. */
  opaque(c: Rgba | undefined, under?: Rgba): Rgba | undefined {
    if (!c || c[3] >= 1) return c;
    const bg = under ?? this.opaque(this.get('background').rgba, WHITE) ?? WHITE;
    return composite(c, bg);
  }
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

interface VarInfo extends ThemeVarEntry {
  readonly ref: ThemeRef;
}

/** Builds one render's theme. */
interface ThemeParts {
  darkMode: boolean;
  main: Resolver;
  night: Resolver | undefined;
  /** Each palette read so far, as literal colours. */
  palettes: Map<string, readonly SafeColor[]>;
  /** `defs` as a map, for the lookups every themed value makes. */
  byName: ReadonlyMap<string, VarInfo>;
  /** `rootStyleText()` by the aliases used, in the order they were first used. */
  rootTexts: RootTexts;
  /** Each padding variable read so far: a multiple of the diagram's padding, or px. */
  paddings: Map<string, { readonly scale: boolean; readonly n: number }>;
  /** Each numeric variable read so far (validated kind, parsed number). */
  numbers: Map<string, number>;
  /** Whether `useGradient` is enabled on this theme; cached on first `gradient()` call. */
  hasGradient?: boolean;
  /** Cached `nodeTextColor` channels and opaque luminance, for `ink()`. */
  nodeText?: { readonly rgba: Rgba | undefined; readonly lum?: number };
  /** Pre-bound parts-only readers (safe to pass unbound without per-render closure allocation). */
  readonly value: (name: string) => string;
  readonly rgba: (name: string) => Rgba | undefined;
  readonly paletteRgba: (name: PaletteVariable | (string & {})) => readonly (Rgba | undefined)[];
  /** What checking the overrides warned of, replayed when the parts are kept. */
  warnings: readonly ThemeWarning[];
}

/** `rootStyleText()` by the names used: one step per name, in the order they were first used. */
interface RootTexts {
  text?: NotedText;
  readonly next: Map<string, RootTexts>;
}

const PARTS: KeptLevel<ThemeParts> = new WeakMap();
const NONE = {};

interface LeafBase {
  readonly defs: Readonly<Record<string, ThemeVarEntry>>;
  readonly byName: ReadonlyMap<string, VarInfo>;
  readonly tablePalettes: readonly string[];
  readonly fragment: ThemeRuleTable;
  readonly table: DiagramThemeTable | undefined;
  l?: SpecLayer;
  d?: SpecLayer;
  nd?: SpecLayer;
}

const varInfo = (v: ThemeVarEntry): VarInfo => ({
  alias: v.alias,
  kind: v.kind,
  ref: `var(--_${v.alias})` as ThemeRef,
});

const CORE_BY_NAME = new Map<string, VarInfo>();
const CORE_PALETTES: string[] = [];
for (const name of Object.keys(THEME_VARIABLE_TABLE)) {
  const e = THEME_VARIABLE_TABLE[name]!;
  CORE_BY_NAME.set(name, varInfo(e));
  if (e.kind === 'palette') CORE_PALETTES.push(name);
}
const LEAF_BASE = new WeakMap<object, LeafBase>();

function buildBase(
  table: DiagramThemeTable | undefined,
  rules: ThemeRuleTable | undefined
): LeafBase {
  return mergeBaseEntries(table, rules, CORE_BY_NAME, CORE_PALETTES, varInfo);
}

function hasKeys(o: Readonly<Record<string, unknown>>): boolean {
  for (const k in o) if (own(o, k)) return true;
  return false;
}

let lastPlain:
  | [
      ThemeSpec,
      ThemeSpec | undefined,
      DiagramThemeTable | undefined,
      ThemeRuleTable | undefined,
      ThemeParts,
    ]
  | undefined;

function samePlain(spec: ThemeSpec, options: ThemeOptions): ThemeParts | undefined {
  return lastPlain &&
    spec === lastPlain[0] &&
    options.dark === lastPlain[1] &&
    options.diagram === lastPlain[2] &&
    options.rules === lastPlain[3]
    ? lastPlain[4]
    : undefined;
}

function leafBaseFor(leaf: object, options: ThemeOptions): LeafBase {
  let base = LEAF_BASE.get(leaf);
  if (!base) LEAF_BASE.set(leaf, (base = buildBase(options.diagram, options.rules)));
  return base;
}

function keptParts(
  spec: ThemeSpec,
  options: ThemeOptions,
  tv: Readonly<Record<string, unknown>> | undefined,
  key: string
): ThemeParts {
  if (key === '') {
    const quick = samePlain(spec, options);
    if (quick) return quick;
  }
  const leaf = keptLeaf(PARTS, [
    spec,
    options.dark ?? NONE,
    options.diagram ?? NONE,
    options.rules ?? NONE,
  ]);
  const base = leafBaseFor(leaf, options);
  const [parts, hit] = kept(leaf, key, () => deriveParts(spec, options, tv, base));
  if (hit) for (const w of parts.warnings) options.warn?.(w);
  if (key === '' && parts.warnings.length === 0)
    lastPlain = [spec, options.dark, options.diagram, options.rules, parts];
  return parts;
}

function themeParts(spec: ThemeSpec, options: ThemeOptions): ThemeParts {
  const tv = flatten(options.themeVariables, options.diagram);
  // `''` is no value's key. The table is part of the path, so the overrides as given will do.
  const key = tv === undefined || !hasKeys(tv) ? '' : dataKey(options.themeVariables);
  return key === undefined ? deriveParts(spec, options, tv) : keptParts(spec, options, tv, key);
}

function deriveParts(
  spec: ThemeSpec,
  options: ThemeOptions,
  tv: Readonly<Record<string, unknown>> | undefined,
  base: LeafBase = buildBase(options.diagram, options.rules)
): ThemeParts {
  const warnings: ThemeWarning[] = [];
  const warn = (w: ThemeWarning): void => {
    warnings.push(w);
    options.warn?.(w);
  };
  const overrides = checkOverrides(tv, base.defs, warn);
  const authorDark = tv?.darkMode === true || tv?.darkMode === 'true';
  const darkMode = spec.dark || authorDark;
  const mainLayer = darkMode
    ? (base.d ??= makeLayer(base.table, base.fragment, spec, true))
    : (base.l ??= makeLayer(base.table, base.fragment, spec, false));
  const main = new Resolver(
    spec,
    mainLayer.rules,
    mainLayer.writes,
    overrides,
    base.defs,
    paletteSource(spec, tv, warn, authorDark, base.tablePalettes)
  );
  let night: Resolver | undefined;
  if (options.dark) {
    const nl = (base.nd ??= makeLayer(base.table, base.fragment, options.dark, true));
    night = new Resolver(
      options.dark,
      nl.rules,
      nl.writes,
      overrides,
      base.defs,
      paletteSource(options.dark, tv, undefined, authorDark, base.tablePalettes)
    );
  }
  return {
    darkMode,
    main,
    night,
    palettes: new Map(),
    byName: base.byName,
    rootTexts: { next: new Map() },
    paddings: new Map(),
    numbers: new Map(),
    value: (name: string) => main.get(name).lit,
    rgba: (name: string) => main.get(name).rgba,
    paletteRgba: (name: PaletteVariable | (string & {})) => main.palette(name, true),
    warnings,
  };
}

function declsOf(
  byName: ReadonlyMap<string, VarInfo>,
  r: Resolver,
  names: Iterable<string>,
  colours: boolean | undefined
): Record<AliasName, ThemeRef> {
  const out: Record<AliasName, ThemeRef> = {};
  const seen = new Set<string>();
  const visit = (name: string): void => {
    if (seen.has(name)) return;
    seen.add(name);
    const res = r.get(name);
    const d = byName.get(name)!;
    if (colours === undefined || (d.kind === 'color') === colours)
      out[`--_${d.alias}`] = `var(--mermaid-${name},${res.css})` as ThemeRef;
    for (const dep of res.deps) visit(dep);
  };
  for (const name of names) visit(name);
  return out;
}

class ResolvedThemeImpl implements ResolvedTheme {
  readonly name: string;
  readonly dark: boolean;
  readonly cssVariables: boolean;
  readonly value: (name: string) => string;
  readonly rgba: (name: string) => Rgba | undefined;
  readonly paletteRgba: (name: PaletteVariable | (string & {})) => readonly (Rgba | undefined)[];
  private readonly p: ThemeParts;
  private readonly u = new Set<string>();
  // null: off. Built on first use, so the id prefix is only read when the gradient is on.
  private g: ThemeGradient | null | undefined;
  private readonly id: (() => string) | undefined;

  constructor(spec: ThemeSpec, p: ThemeParts, vars: boolean, idPrefix?: () => string) {
    this.name = spec.name;
    this.dark = p.darkMode;
    this.cssVariables = vars;
    this.p = p;
    this.value = p.value;
    this.rgba = p.rgba;
    this.paletteRgba = p.paletteRgba;
    this.id = idPrefix;
  }

  private def(name: string): VarInfo {
    const d = this.p.byName.get(name);
    if (!d) throw new TypeError(`Unknown theme variable ${JSON.stringify(name)}`);
    return d;
  }

  private req(name: string, kind: ThemeVarKind, as: string = kind): VarInfo {
    const d = this.def(name);
    if (d.kind !== kind) throw new TypeError(`${name} is not a ${as}`);
    return d;
  }

  color(name: string): Paint {
    const d = this.req(name, 'color', 'colour');
    return this.cssVariables ? (this.u.add(name), d.ref) : (this.p.main.get(name).lit as SafeColor);
  }

  outline(name: string): OutlinePaint {
    const g = this.gradient();
    return g ? (`url(#${g.id})` as GradientRef) : this.color(name);
  }

  gradient(): ThemeGradient | undefined {
    if (this.g === undefined) {
      const p = this.p;
      p.hasGradient ??= p.main.get('useGradient').lit === 'true';
      if (!p.hasGradient) this.g = null;
      else {
        const stop = (name: string): StopColor => {
          const lit = p.main.get(name).lit;
          return (this.cssVariables ? `var(--mermaid-${name},${lit})` : lit) as StopColor;
        };
        this.g = {
          id: `${styleScope(this.id?.() ?? 'mermaid')}-gradient`,
          start: stop('gradientStart'),
          stop: stop('gradientStop'),
        };
      }
    }
    return this.g ?? undefined;
  }

  length(name: string): Length {
    const d = this.req(name, 'length');
    return this.cssVariables ? (this.u.add(name), d.ref) : Number(this.p.main.get(name).lit);
  }

  number(name: string): number {
    const p = this.p;
    let n = p.numbers.get(name);
    if (n !== undefined) return n;
    const kind = this.def(name).kind;
    if (kind !== 'length' && kind !== 'padding' && kind !== 'opacity')
      throw new TypeError(`${name} is not a length`);
    p.numbers.set(name, (n = Number(p.main.get(name).lit)));
    return n;
  }

  padding(name: string, padding: number): number {
    const p = this.p;
    let entry = p.paddings.get(name);
    if (!entry) {
      this.req(name, 'padding');
      const lit = p.main.get(name).lit;
      const m = RE_PADDING.exec(lit);
      p.paddings.set(
        name,
        (entry = m ? { scale: true, n: Number(m[1] ?? 1) } : { scale: false, n: Number(lit) })
      );
    }
    return entry.scale ? entry.n * padding : entry.n;
  }

  font(name = 'fontFamily'): SafeValue | ThemeRef {
    return this.cssVariables
      ? (this.u.add(name), this.def(name).ref)
      : (this.p.main.get(name).lit as SafeValue);
  }

  filter(name: string): SafeFilter | ThemeRef {
    const d = this.req(name, 'filter');
    return this.cssVariables
      ? (this.u.add(name), d.ref)
      : (this.p.main.get(name).lit as SafeFilter);
  }

  authorColor(name: string): string | undefined {
    const { authored, lit } = this.p.main.get(name);
    if (typeof authored === 'string') return authored;
    return authored ? lit : undefined;
  }

  ink(fill: string): SafeColor | undefined {
    const c = parseColor(fill);
    if (!c || c[3] < 0.5) return undefined;
    const p = this.p;
    const bg = p.main.opaque(c) as Rgba;
    const lbg = luminance(bg);
    let nt = p.nodeText;
    if (!nt) {
      const rgba = p.main.get('nodeTextColor').rgba;
      nt = p.nodeText = { rgba, lum: rgba && rgba[3] >= 1 ? luminance(rgba) : undefined };
    }
    if (nt.rgba) {
      const lt = nt.lum ?? luminance(p.main.opaque(nt.rgba, bg) as Rgba);
      if ((lt >= lbg ? (lt + 0.05) / (lbg + 0.05) : (lbg + 0.05) / (lt + 0.05)) >= AA)
        return undefined;
    }
    return ((lbg + 0.05) / 0.05 >= 1.05 / (lbg + 0.05) ? '#000000' : '#ffffff') as SafeColor;
  }

  private decls(r: Resolver, colours: boolean | undefined): Record<AliasName, ThemeRef> {
    return declsOf(this.p.byName, r, this.u, colours);
  }

  rootStyle(): Readonly<Record<AliasName, ThemeRef>> {
    return this.cssVariables ? this.decls(this.p.main, this.p.night ? false : undefined) : {};
  }

  rootStyleText(): StyleText {
    if (!this.cssVariables) return '' as StyleText;
    const p = this.p;
    // A walk down the names used, not a key joined from them on every render.
    let at = p.rootTexts;
    for (const name of this.u) {
      let next = at.next.get(name);
      if (!next) at.next.set(name, (next = { next: new Map() }));
      at = next;
    }
    at.text ??= { text: styleText(this.decls(p.main, p.night ? false : undefined)) };
    return noteRootText(at.text);
  }

  autoDeclarations(): AutoDeclarations | undefined {
    const p = this.p;
    return this.cssVariables && p.night
      ? { light: this.decls(p.main, true), dark: this.decls(p.night, true) }
      : undefined;
  }

  palette(name: PaletteVariable | (string & {})): readonly SafeColor[] {
    const p = this.p;
    let list = p.palettes.get(name);
    if (!list) p.palettes.set(name, (list = p.main.palette(name)));
    return list;
  }
}

export function createTheme(spec: ThemeSpec, options: ThemeOptions = {}): ResolvedTheme {
  return new ResolvedThemeImpl(
    spec,
    themeParts(spec, options),
    options.cssVariables !== false,
    options.idPrefix
  );
}
