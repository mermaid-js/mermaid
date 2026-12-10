/**
 * The `<svg>` document root, the front-matter title over it, and small renderer helpers every
 * diagram shares.
 */
import {
  checkColor,
  checkStyle,
  joinStyle,
  px,
  styleScope,
  styleText,
  themeStyleSheet,
} from '@mermaid-js/core/svg';
import type {
  Attrs,
  CheckedStyle,
  Length,
  OutlinePaint,
  Paint,
  SafeColor,
  SafeFilter,
  SafeValue,
  StyleText,
  SvgWriter,
  ThemeRef,
  Warn,
} from '@mermaid-js/core/svg';
import { layoutLabel, type MeasuredLabel, type Measurer } from '@mermaid-js/core/text';
import { readLabel, type MarkdownWarningContext } from '@mermaid-js/core/text/markdown-warning';

/** The part of a render context the root reads. `idPrefix` is read only when an id is written. */
export interface RootContext {
  readonly theme: {
    rootStyleText(): StyleText;
    autoDeclarations():
      | {
          readonly light: Readonly<Record<string, ThemeRef>>;
          readonly dark: Readonly<Record<string, ThemeRef>>;
        }
      | undefined;
  };
  readonly idPrefix?: string | undefined;
  readonly version?: string | undefined;
}

/** A drawing's extent, as a layout gives it. */
export interface Bounds {
  readonly x?: number;
  readonly y?: number;
  readonly width: number;
  readonly height: number;
}

export interface RootOptions {
  /** The class after `mermaid mermaid-`: the diagram's name, then any v12 class it keeps. */
  readonly name: string;
  /** `aria-roledescription`; the first word of `name` when omitted. */
  readonly roleDescription?: string;
  /**
   * `[x, y, width, height]`, already rounded; or the drawing's bounds, whose width and height
   * are rounded up to whole pixels, at least 1 (`x` and `y` default to 0).
   */
  readonly viewBox: readonly [number, number, number, number] | Bounds;
  /** `useMaxWidth`: full width up to the drawing's, else the drawing's own size. */
  readonly maxWidth: boolean;
  /** The accessible title and description, written trimmed; a blank one is not written. */
  readonly title?: string | undefined;
  readonly desc?: string | undefined;
  /** Attributes the drawing inherits (font, fill…), written after `style`. */
  readonly attrs?: Attrs;
}

/** A `<title>` or `<desc>` holding `text`. */
export function textElement(w: SvgWriter, tag: 'title' | 'desc', text: string, id?: string): void {
  w.open(tag, id === undefined ? undefined : { id });
  w.text(text);
  w.close();
}

/**
 * Opens the `<svg>` root: its size, its accessible name, the theme's aliases and, for
 * `theme: 'auto'`, their style sheet. The theme values the drawing inherits must be read before
 * the call, so that the root declares their aliases.
 */
export function openSvgRoot(w: SvgWriter, ctx: RootContext, o: RootOptions): void {
  const { theme } = ctx;
  const prefix = (): string => ctx.idPrefix ?? 'mermaid';
  const b = o.viewBox;
  const up = (n: number): number => Math.max(1, Math.ceil(n));
  const viewBox = 'width' in b ? ([b.x ?? 0, b.y ?? 0, up(b.width), up(b.height)] as const) : b;
  const width = viewBox[2];
  const auto = theme.autoDeclarations();
  const { maxWidth } = o;
  const title = o.title?.trim();
  const desc = o.desc?.trim();
  const space = o.name.indexOf(' ');
  w.open('svg', {
    xmlns: 'http://www.w3.org/2000/svg',
    class: `mermaid mermaid-${o.name}`,
    viewBox,
    width: maxWidth ? '100%' : width,
    height: maxWidth ? undefined : viewBox[3],
    role: 'img',
    'aria-roledescription': o.roleDescription ?? (space < 0 ? o.name : o.name.slice(0, space)),
    'aria-labelledby': title ? `${prefix()}-title` : undefined,
    'aria-describedby': desc ? `${prefix()}-desc` : undefined,
    'data-mermaid-version': ctx.version ?? '13',
    'data-p': auto ? styleScope(prefix()) : undefined,
    style: styleText(maxWidth ? { 'max-width': px(width) } : {}, theme.rootStyleText()),
    ...o.attrs,
  });
  if (auto) w.styleSheet(themeStyleSheet(styleScope(prefix()), auto.light, auto.dark));
  if (title) textElement(w, 'title', title, `${prefix()}-title`);
  if (desc) textElement(w, 'desc', desc, `${prefix()}-desc`);
}

/** Class names as a suffix for a `class` attribute: each stripped to `[\w-]`, led by a space. */
export function cls(names: readonly string[]): string {
  let out = '';
  for (const n of names) {
    const c = n.replace(/[^\w-]/g, '');
    if (c) out += ' ' + c;
  }
  return out;
}

/** The pointer cursor of a clickable node: its classes include `clickable` (#355, D605). */
export const clickCursor = (classes: readonly string[]): 'pointer' | undefined =>
  classes.includes('clickable') ? 'pointer' : undefined;

/** A colour written in the source of a renderer, as a paint. */
export const fixedPaint = (c: string): Paint => checkColor(c)!;

export const centreX = (r: { readonly x: number; readonly width: number }): number =>
  r.x + r.width / 2;
export const centreY = (r: { readonly y: number; readonly height: number }): number =>
  r.y + r.height / 2;

/** A slot of the theme's colour palette (v12 `color-<n>`). */
export interface PaletteTint {
  readonly id: `color-${number}`;
  readonly stroke: SafeColor;
  readonly fill: SafeColor | undefined;
}

/**
 * The palette slot of the `order`-th thing, or undefined when the theme has no palette. The
 * fill is the order's entry of `bkgColorArray`, or the slot's with `fillBy: 'slot'` (v12
 * `genColor`); the two differ only when the arrays' lengths do.
 */
export function paletteSlots(
  theme: { palette(name: 'borderColorArray' | 'bkgColorArray'): readonly SafeColor[] },
  fillBy: 'order' | 'slot' = 'order'
): (order: number) => PaletteTint | undefined {
  return slotsFrom(theme.palette('borderColorArray'), theme.palette('bkgColorArray'), fillBy);
}

/**
 * The palette slot of the `order`-th container (subgraph, swimlane, composite block, boundary)
 * that holds nodes inside (D907). Reads `clusterBorderArray` and `clusterBkgArray` when
 * `clusterBorderArray` is non-empty, falling back to `borderColorArray` and `bkgColorArray` on
 * themes that leave the container palettes empty (such as `redux-color` and `redux-dark-color`).
 */
export function clusterPaletteSlots(
  theme: {
    palette(
      name: 'borderColorArray' | 'bkgColorArray' | 'clusterBorderArray' | 'clusterBkgArray'
    ): readonly SafeColor[];
  },
  fillBy: 'order' | 'slot' = 'order'
): (order: number) => PaletteTint | undefined {
  const clusterBorder = theme.palette('clusterBorderArray');
  return clusterBorder.length > 0
    ? slotsFrom(clusterBorder, theme.palette('clusterBkgArray'), fillBy)
    : paletteSlots(theme, fillBy);
}

function slotsFrom(
  border: readonly SafeColor[],
  bkg: readonly SafeColor[],
  fillBy: 'order' | 'slot'
): (order: number) => PaletteTint | undefined {
  return (order) => {
    if (border.length === 0) return undefined;
    const slot = order % border.length;
    return {
      id: `color-${slot}`,
      stroke: border[slot]!,
      fill: bkg.length > 0 ? bkg[(fillBy === 'slot' ? slot : order) % bkg.length] : undefined,
    };
  };
}

const EMPTY_STYLE: CheckedStyle = checkStyle([]);

/**
 * The checked style of a thing from its classes' declarations, then its own; one check per
 * distinct list. `base` names classes every thing takes first. Each list's comma pieces are
 * joined on their own (D706), so a piece never joins onto another class's declaration.
 */
export function styleCache(
  classDefs: ReadonlyMap<string, readonly string[]>,
  warn: Warn,
  base: readonly string[] = []
): (classes: readonly string[], own?: readonly string[]) => CheckedStyle {
  const styles = new Map<string, CheckedStyle>();
  const hasBase = base.length > 0;
  const hasDefs = classDefs.size > 0;
  const add = (decls: string[], name: string): void => {
    const def = classDefs.get(name);
    if (!def) return;
    for (const s of joinStyle(def)) decls.push(s.trim());
  };
  return (classes, own) => {
    const hasOwn = own !== undefined && own.length > 0;
    if (!hasBase && !hasOwn && (!hasDefs || classes.length === 0)) return EMPTY_STYLE;
    const decls: string[] = [];
    if (hasBase) for (const name of base) add(decls, name);
    if (hasDefs) for (const name of classes) add(decls, name);
    if (hasOwn) for (const s of joinStyle(own)) decls.push(s.trim());
    if (decls.length === 0) return EMPTY_STYLE;
    const key = decls.join(';');
    let style = styles.get(key);
    if (!style) styles.set(key, (style = checkStyle(decls, warn, true)));
    return style;
  };
}

/** An edge that may carry v12's `animate` or `animation` metadata. */
export interface AnimatedEdge {
  readonly animate?: boolean;
  readonly animation?: string;
}

/** v12's `.edge-animation-*` dash pattern: it replaces the edge's own (`!important`). */
export const ANIMATED_DASH = '9,5' as SafeValue;

/**
 * Animates the open edge group as v12's `.edge-animation-fast|slow` did, and says whether it
 * did: the dash pattern runs from offset 900 to 0, linearly and forever, in 20 s (`fast`, and a
 * bare `animate`) or 50 s (`slow`). An `<animate>` and no keyframes, which would need a `<style>`
 * (R-SEC-2, D606). `stroke-dashoffset` is inherited, so every line in the group moves, in any
 * look; the caller gives its line `ANIMATED_DASH` and round caps.
 */
export function animateEdge(w: SvgWriter, edge: AnimatedEdge): boolean {
  if (!edge.animate && edge.animation === undefined) return false;
  w.leaf('animate', {
    attributeName: 'stroke-dashoffset',
    from: 900,
    to: 0,
    dur: edge.animation === 'slow' ? 50 : 20,
    repeatCount: 'indefinite',
  });
  return true;
}

// The front-matter `title` over a drawing, as v12's `insertTitle` placed it (D652): centred
// over the drawing, its baseline `titleTopMargin` above the drawing's top, and the viewBox grown
// to hold it with the diagram's padding around it. The title is read by the label rule, as any
// label is (#1368, #1406): a quoted markdown string in the string YAML gives is markdown, and so
// is every title under `markdownAlwaysOn`; anything else is plain, and markdown in it gives the
// render's `MARKDOWN_NOT_READ` warning. A written `\n` breaks; a tag in it is drawn as written
// unless it is a drawn tag (#1440). Inline boxes are not drawn in it. It is not the accessible
// name (D133).

/** A laid-out title and its centre. */
export interface PlacedTitle {
  readonly label: MeasuredLabel;
  readonly x: number;
  readonly y: number;
}

/**
 * The part of a render context a title reads: the label rule takes `config`, and the
 * `MARKDOWN_NOT_READ` warning goes through `inline` or `warn` (#1368, #1406).
 */
export interface TitleContext extends MarkdownWarningContext {
  readonly theme: { value(name: 'fontFamily'): string };
  readonly measurer: Measurer;
}

/**
 * `text` read by the label rule and laid out in the theme's font family at `size` px, centred over
 * a drawing `width` wide whose top is at 0, its baseline `topMargin` above it. Undefined for a
 * missing or blank title.
 */
export function placeTitle(
  text: string | undefined,
  width: number,
  topMargin: number,
  ctx: TitleContext,
  size: number
): PlacedTitle | undefined {
  const t = text?.trim();
  if (!t) return undefined;
  const font = { family: ctx.theme.value('fontFamily'), size, weight: 400 };
  const source = readLabel(t, undefined, ctx);
  const label = layoutLabel(source.text, font, Infinity, ctx.measurer, {
    ...source,
    inline: ctx.inline && { ...ctx.inline, extract: () => undefined },
  });
  return titleAt(label, width, topMargin);
}

/** A title laid out already, centred over a drawing `width` wide, its baseline `topMargin` above. */
export function titleAt(label: MeasuredLabel, width: number, topMargin: number): PlacedTitle {
  return { label, x: width / 2, y: label.height / 2 - topMargin - label.baseline };
}

/**
 * The viewBox of a drawing `box` from the origin, grown to hold `title` with `pad` around it:
 * `[x, y, width, height]` in whole pixels. The box itself without a title.
 */
export function titledViewBox(
  box: Bounds,
  title: PlacedTitle | undefined,
  pad: number
): Bounds | readonly [number, number, number, number] {
  if (!title) return { width: box.width, height: box.height };
  const half = title.label.width / 2;
  const x0 = Math.floor(Math.min(0, title.x - half - pad));
  const y0 = Math.floor(Math.min(0, title.y - title.label.height / 2 - pad));
  const x1 = Math.ceil(Math.max(Math.max(1, Math.ceil(box.width)), title.x + half + pad));
  return [x0, y0, x1 - x0, Math.max(1, Math.ceil(box.height)) - y0];
}

/** Paint tokens for a cluster / namespace container rectangle and its title. */
export interface ClusterPaint {
  readonly fill: Paint;
  readonly stroke: OutlinePaint;
  readonly strokeWidth: Length;
  readonly radius: number;
  readonly text: Paint;
}

/** Laid-out cluster geometry (`LayoutModelGroup` shape). */
export interface ClusterBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly title: { readonly x: number; readonly y: number };
}

/** Reads a renderer's cluster paint tokens from `theme` using the variable names in `vars`. */
export function clusterPaint(
  theme: {
    color(name: string): Paint;
    outline(name: string): OutlinePaint;
    length(name: string): Length;
    number(name: string): number;
  },
  vars: {
    readonly fill: string;
    readonly stroke: string;
    readonly strokeWidth: string;
    readonly radius: string;
    readonly text: string;
  }
): ClusterPaint {
  return {
    fill: theme.color(vars.fill),
    stroke: theme.outline(vars.stroke),
    strokeWidth: theme.length(vars.strokeWidth),
    radius: theme.number(vars.radius),
    text: theme.color(vars.text),
  };
}

/** Draws a cluster / namespace `<g>` with its `<rect>` outline and `.cluster-label`. */
export function drawCluster(
  w: SvgWriter,
  box: ClusterBox,
  cluster: ClusterPaint,
  label: MeasuredLabel,
  attrs: Attrs,
  o?: {
    readonly filter?: SafeFilter | ThemeRef | undefined;
    readonly slot?: PaletteTint | undefined;
    readonly style?: CheckedStyle | undefined;
    readonly ink?: ((fill: string) => SafeColor | undefined) | undefined;
  }
): void {
  const fill = o?.style?.shape.fill;
  w.open('g', attrs);
  w.outline('group', 'rect', {
    x: box.x - box.width / 2,
    y: box.y - box.height / 2,
    width: box.width,
    height: box.height,
    rx: cluster.radius || undefined,
    fill: o?.slot?.fill ?? cluster.fill,
    stroke: o?.slot?.stroke ?? cluster.stroke,
    'stroke-width': cluster.strokeWidth,
    filter: o?.filter,
    ...o?.style?.shape,
  });
  w.label(label, box.title.x, box.title.y, {
    class: 'cluster-label',
    fill: (fill && o.ink?.(fill)) || cluster.text,
    ...o?.style?.text,
  });
  w.close();
}
