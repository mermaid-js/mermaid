/**
 * The colours the C4 renderer draws with (spec #522 §Renderer, D456): v12's, every author and
 * config colour through core's colour check (v12 wrote them raw). No theme name, no `look`, no
 * gradient or shadow (D227). Every theme colour is read before the root is written, and only
 * when something drawn uses it, so the root declares exactly the aliases used.
 *
 * - a boundary: fill `$bgColor`, else none; stroke `$borderColor`, else `c4BoundaryColor`; its
 *   header `c4BoundaryColor` when unstyled or when it reaches 4.5:1 on `$bgColor`, else whichever
 *   of `background` and `textColor` reads better on that fill (D456, D853; v12 drew `#444444`
 *   whatever `$fontColor` said);
 * - an element: fill and stroke `UpdateElementStyle`'s `$bgColor`/`$borderColor`, else the
 *   config's `<kind>_bg_color`/`_border_color` when an author set it, else the theme's
 *   `c4<Group>BgColor`/`c4<Group>BorderColor` (v12's config defaults in every theme but the
 *   `indigo` family's, D909); text `$fontColor`, else `c4ElementTextColor` (v12's `#FFFFFF`,
 *   `c4ShapeAdapter.ts`), or on a fill an author chose whichever of it and
 *   `c4ElementAltTextColor` reads better there. These are written as the theme's values, not as
 *   references to its aliases, as v12's config colours were;
 * - a relation: line `$lineColor`, else `c4RelationColor`; text `$textColor` as written, else
 *   `c4EdgeLabelColor`, on a tag of `c4EdgeLabelBackground` (D713, D714, D715); arrowheads the
 *   page's `textColor` (v12's markers took the root's `fill`, whatever `$lineColor` said);
 * - the title `c4TitleColor`.
 *
 * A value the check refuses is dropped and the default drawn, with one `C4_COLOR_INVALID` per
 * render naming each.
 */
import type { Warning } from '@mermaid-js/core';
import { checkColor, checkCssColor, type Paint, type SafeValue } from '@mermaid-js/core/svg';
import { composite, contrastRatio, parseColor, type Rgba } from '@mermaid-js/core/theme';
import { C4_COLOR_INVALID } from '../codes.ts';
import { c4Section } from '../config.ts';
import type { C4Layout } from '../layout/types.ts';
import type { C4ElementKind, C4Model } from '../model.ts';
import type { C4RenderContext } from './context.ts';

/** The two palette keys of an element kind: `<kind>_bg_color` and `<kind>_border_color`. */
export type Part = 'bg' | 'border';

/** The theme variable's suffix for each part: `c4<Group>BgColor`, `c4<Group>BorderColor`. */
const PART_VARIABLE: Readonly<Record<Part, string>> = { bg: 'BgColor', border: 'BorderColor' };

/**
 * The theme variable a kind's `part` is drawn with when the config sets no colour for it (D909):
 * `external_system_db` and `bg` give `c4ExternalSystemBgColor`. A `_db` and a `_queue` kind take
 * their group's variable, as v12's defaults gave the three one colour.
 */
export function paletteVariable(kind: C4ElementKind, part: Part): string {
  const group = kind
    .replace(/_(?:db|queue)$/, '')
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');
  return `c4${group}${PART_VARIABLE[part]}`;
}

/** An element's outline and text. */
export interface ElementPaint {
  readonly fill: Paint;
  readonly stroke: Paint;
  readonly text: Paint;
}

/** A boundary's frame and header; `text` is undefined when it has no header. */
export interface BoundaryPaint {
  readonly fill: Paint;
  readonly stroke: Paint;
  readonly text?: Paint;
}

/** A relation's line, its arrowheads, and its text and the box under it (undefined when it has none). */
export interface RelationPaint {
  readonly stroke: Paint;
  readonly head: Paint;
  readonly text?: Paint;
  readonly labelBkg?: Paint;
  /** The line's `stroke-dasharray`; undefined for a solid line. */
  readonly dash?: SafeValue;
}

/** The legend's text, and each row's swatch by its place in the layout's rows. */
export interface LegendPaint {
  readonly text: Paint;
  readonly rows: readonly { readonly fill: Paint; readonly stroke: Paint }[];
}

export interface Paints {
  /** By the element's index in `C4Model.elements`. */
  readonly elements: ReadonlyMap<number, ElementPaint>;
  /** By the boundary's index in `C4Model.boundaries`. */
  readonly boundaries: ReadonlyMap<number, BoundaryPaint>;
  /** By the relation's index in `C4Model.relations`. */
  readonly relations: ReadonlyMap<number, RelationPaint>;
  readonly title?: Paint;
  /** Set with the layout's legend. */
  readonly legend?: LegendPaint;
}

/** A dropped colour: where it was given (a `$name` of an item, or a config key) and its value. */
export interface Dropped {
  readonly where: string;
  readonly value: string;
  readonly ast?: string;
}

/** Checks author and config colours, collecting what it drops; reads theme colours once. */
export class Colours {
  readonly dropped: Dropped[] = [];
  private readonly read = new Map<string, Paint>();

  constructor(private readonly ctx: C4RenderContext) {}

  /** The theme variable `name` as paint, read once. */
  theme(name: string): Paint {
    let paint = this.read.get(name);
    if (paint === undefined) this.read.set(name, (paint = this.ctx.theme.color(name)));
    return paint;
  }

  /** The theme variable `name` as a colour, for measuring; undefined if it is not one. */
  themeRgba(name: string): Rgba | undefined {
    return parseColor(this.ctx.theme.value(name));
  }

  /**
   * The theme variable `name` as its value, never a reference to its alias: what legacy C4's
   * elements are drawn with, as the config colours they replace were (D909). One the colour
   * check refuses throws (a theme's value is checked when the theme is made).
   */
  themeValue(name: string): Paint {
    const paint = checkColor(this.ctx.theme.value(name));
    if (paint === undefined) throw new Error(`The theme's ${name} is not a colour`);
    return paint;
  }

  /**
   * `value` if the colour check allows it; else undefined, and `where` noted when one was given.
   * An empty value is not given: v12 reads an empty positional slot (`UpdateElementStyle(a,,,…)`)
   * as "the default", so it draws the default with no warning (#774).
   */
  checked(value: unknown, where: string, ast?: string): Paint | undefined {
    if (value === undefined || value === '') return undefined;
    const colour = typeof value === 'string' ? checkCssColor(value) : undefined;
    const given = JSON.stringify(value);
    if (colour === undefined && !this.dropped.some((d) => d.where === where && d.value === given))
      this.dropped.push({ where, value: given, ...(ast ? { ast } : {}) });
    return colour;
  }
}

/** The least contrast of text on its fill: WCAG 2.1 success criterion 1.4.3, level AA. */
export const TEXT_CONTRAST = 4.5;

/**
 * The text colour on an explicit fill: the theme's `name` when it reaches `TEXT_CONTRAST` on that
 * fill (composited over the page's `background` when translucent), else whichever of the theme's
 * `background` and `textColor` reads better on it (D592, D853). With no fill (or one that is not
 * a colour that can be measured) the theme's `name` stands.
 */
export function textOn(colours: Colours, fill: Paint | undefined, name: string): Paint {
  const ink = inkOn(colours, fill);
  if (ink === undefined || ink(name) >= TEXT_CONTRAST) return colours.theme(name);
  return colours.theme(ink('background') >= ink('textColor') ? 'background' : 'textColor');
}

/**
 * The contrast of a theme variable on `fill` (composited over the page's `background` when
 * translucent); undefined with no fill, or one that is not a colour that can be measured.
 */
function inkOn(colours: Colours, fill: Paint | undefined): ((name: string) => number) | undefined {
  const given = fill === undefined ? undefined : parseColor(String(fill));
  // A translucent fill (`#ff000080`) shows the page through it: the text sits on the two together.
  const page = given && given[3] < 1 ? colours.themeRgba('background') : undefined;
  const on = given && page ? composite(given, page) : given;
  if (on === undefined) return undefined;
  return (name) => {
    const c = colours.themeRgba(name);
    return c ? contrastRatio(c, on) : Infinity;
  };
}

/**
 * A legacy C4 element's text with no `$fontColor` (D909): the theme's `c4ElementTextColor`; on a
 * fill an author chose (`chosen`: a `$bgColor` or a config colour) where that does not reach
 * `TEXT_CONTRAST`, whichever of it and `c4ElementAltTextColor` reads better. Both are v12's
 * `#FFFFFF` in every theme but the `indigo` family's, so there the text is white on any fill, as
 * v12 drew it.
 */
function elementText(colours: Colours, chosen: Paint | undefined): Paint {
  const ink = inkOn(colours, chosen);
  const own = 'c4ElementTextColor';
  const alt = 'c4ElementAltTextColor';
  if (ink === undefined || ink(own) >= TEXT_CONTRAST || ink(own) >= ink(alt))
    return colours.themeValue(own);
  return colours.themeValue(alt);
}

/** Where an `Update…Style` argument was given: `$<name> of <owner>`. */
const named = (name: string, owner: string): string => `$${name} of ${owner}`;

/** Every paint the layout's items need, read in drawing order. */
export function paints(model: C4Model, layout: C4Layout, ctx: C4RenderContext): Paints {
  const colours = new Colours(ctx);
  const boundaries = boundaryPaints(model, layout, colours);
  const elements = elementPaints(model, layout, ctx, colours);
  const relations = relationPaints(model, layout, colours);
  const title = layout.title ? colours.theme('c4TitleColor') : undefined;
  if (colours.dropped.length > 0) ctx.warn(colourWarning(colours.dropped));
  return { elements, boundaries, relations, ...(title ? { title } : {}) };
}

function boundaryPaints(
  model: C4Model,
  layout: C4Layout,
  colours: Colours
): Map<number, BoundaryPaint> {
  const out = new Map<number, BoundaryPaint>();
  for (const b of layout.boundaries) {
    const { alias, ast, bgColor, borderColor } = model.boundaries[b.index]!;
    const bg = colours.checked(bgColor, named('bgColor', alias), ast);
    const fill = bg ?? 'none';
    const stroke =
      colours.checked(borderColor, named('borderColor', alias), ast) ??
      colours.theme('c4BoundaryColor');
    const header = b.label ?? b.type ?? b.descr;
    out.set(b.index, {
      fill,
      stroke,
      ...(header ? { text: textOn(colours, bg, 'c4BoundaryColor') } : {}),
    });
  }
  return out;
}

/** An element kind's fill and outline, and the fill when the config set it. */
export interface KindPaint {
  readonly bg: Paint;
  readonly border: Paint;
  /** The config's `<kind>_bg_color`, when an author set one the colour check allows. */
  readonly chosenBg?: Paint;
}

/**
 * The palette of an element kind: each key checked once, for the kinds drawn. A config key is
 * set only when an author set it (the plugin's defaults leave the palette out, D909) and then it
 * wins; an unset or a refused one draws the theme's colour for the kind.
 */
export function kindPalette(
  ctx: C4RenderContext,
  colours: Colours
): (kind: C4ElementKind) => KindPaint {
  const section = c4Section(ctx.config);
  const palette = new Map<C4ElementKind, KindPaint>();
  return (kind) => {
    let got = palette.get(kind);
    if (!got) {
      const set = (part: Part): Paint | undefined =>
        colours.checked(section[`${kind}_${part}_color`], `c4.${kind}_${part}_color`);
      const chosenBg = set('bg');
      got = {
        bg: chosenBg ?? colours.themeValue(paletteVariable(kind, 'bg')),
        border: set('border') ?? colours.themeValue(paletteVariable(kind, 'border')),
        ...(chosenBg ? { chosenBg } : {}),
      };
      palette.set(kind, got);
    }
    return got;
  };
}

function elementPaints(
  model: C4Model,
  layout: C4Layout,
  ctx: C4RenderContext,
  colours: Colours
): Map<number, ElementPaint> {
  const kindPaint = kindPalette(ctx, colours);
  const out = new Map<number, ElementPaint>();
  for (const e of layout.elements) {
    const { alias, ast, bgColor, borderColor, fontColor } = model.elements[e.index]!;
    const { bg, border, chosenBg } = kindPaint(e.kind);
    const styled = colours.checked(bgColor, named('bgColor', alias), ast);
    out.set(e.index, {
      fill: styled ?? bg,
      stroke: colours.checked(borderColor, named('borderColor', alias), ast) ?? border,
      text:
        colours.checked(fontColor, named('fontColor', alias), ast) ??
        elementText(colours, styled ?? chosenBg),
    });
  }
  return out;
}

function relationPaints(
  model: C4Model,
  layout: C4Layout,
  colours: Colours
): Map<number, RelationPaint> {
  const out = new Map<number, RelationPaint>();
  for (const r of layout.relations) {
    const { from, to, ast, lineColor, textColor } = model.relations[r.index]!;
    const owner = `${from} -> ${to}`;
    const stroke =
      colours.checked(lineColor, named('lineColor', owner), ast) ??
      colours.theme('c4RelationColor');
    const given = colours.checked(textColor, named('textColor', owner), ast);
    const text = r.label || r.techn ? (given ?? colours.theme('c4EdgeLabelColor')) : undefined;
    const head = colours.theme('textColor');
    out.set(r.index, {
      stroke,
      head,
      ...(text ? { text, labelBkg: colours.theme('c4EdgeLabelBackground') } : {}),
    });
  }
  return out;
}

/** The one `C4_COLOR_INVALID` of a render, naming every dropped value. */
export function colourWarning(dropped: readonly Dropped[]): Warning {
  const astIds = [...new Set(dropped.flatMap((d) => (d.ast ? [d.ast] : [])))];
  const config = dropped.find((d) => d.ast === undefined);
  return {
    code: C4_COLOR_INVALID,
    message: `Not a colour, so the default is drawn instead: ${dropped.map((d) => `${d.where} ${d.value}`).join(', ')}`,
    ...(config ? { path: config.where } : {}),
    ...(astIds.length > 0 ? { astIds } : {}),
  };
}
