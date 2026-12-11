/**
 * The theme variables the mindmap renderer reads (D152, D288): v12 `styles.ts` translated into
 * variables, with no theme name and no `look` (D153).
 *
 * - The classic rules: section `n` fills `cScale<n+1>` with `cScaleLabel<n+1>` text and a
 *   `cScaleInv<n+1>` rule under a plain node; the root fills `git0` with `gitBranchLabel0` text.
 * - `mindmapOutlinedNodes` (v12 look neo): an outline at `strokeWidth` in the fill's
 *   `cScale` slot and the theme's `dropShadow`; the root's label `cScaleLabel0`. Under the
 *   gradient every node fills `mainBkg` with a gradient outline, and no rule is drawn.
 * - `mindmapRoundedNodes` with it (v12's redux rules): the root fills `mainBkg` with `nodeBorder`
 *   text, and where the theme carries no `borderColorArray` (v12 redux and redux-dark, never
 *   by name, theming.md) every node takes `mainBkg` with a `nodeBorder` outline and text.
 * - `mindmapBorderEdges` with it: edges in `nodeBorder`, else their section's `cScale` slot.
 * - `mindmapTintedNodes` with the redux rules (D909), where the theme colours per item: a
 *   section's node fills `mindmapSectionFill<k>` with a `mindmapSectionBorder<k>` outline, the
 *   root keeps `mainBkg` with a `lineColor` ring `mindmapRootStrokeWidth` wide, every label is
 *   `textColor` and every edge `lineColor`. The root's label weight is `mindmapRootFontWeight`
 *   in every theme, the weight the layout measured it at.
 *
 * Palettes are literal colours; `mainBkg`, `nodeBorder`, `strokeWidth` and `dropShadow` are the
 * theme's variables, all read before the root is written so it declares their aliases.
 */
import type { RenderContext } from '@mermaid-js/core';
import type { OutlinePaint, Paint } from '@mermaid-js/core/svg';
import { MINDMAP_METRICS } from '../layout/metrics.ts';
import { rootFontWeight } from '../layout/prepare.ts';

type Theme = RenderContext['theme'];
type Length = ReturnType<Theme['length']>;
type Shadow = ReturnType<Theme['filter']>;
export type Weight = ReturnType<RenderContext['theme']['font']>;
type PaletteName = Parameters<Theme['palette']>[0];

/** v12 `MAX_SECTIONS`: slot 0 is the root's, sections take 1–11. */
const SLOTS = 12;
/** v12 `.section-<n> line { stroke-width: 3 }`. */
const RULE_WIDTH = 3;
/** v12 `.edge { stroke-width: 3 }`, where no `.edge-depth-<d>` rule gives a width. */
const EDGE_WIDTH = 3;
/** v12 writes `.edge-depth-<d>` for `d` up to 10 (`i < THEME_COLOR_LIMIT`, `d = i − 1`). */
const LAST_DEPTH = SLOTS - 2;

/** How a node is painted. */
export interface NodePaint {
  readonly fill: OutlinePaint;
  /** Undefined: no outline (v12 classic). */
  readonly stroke?: OutlinePaint;
  readonly strokeWidth?: Length;
  /** The theme's shadow on outlined nodes; undefined when none is drawn. */
  readonly filter?: Shadow;
  /** The label's fill, and the icon's: its glyph's colour or its reference as written (D297). */
  readonly text: Paint;
  /** The rule under a plain node (v12 `.section-<n> line`); undefined where none is drawn. */
  readonly rule?: Paint;
  readonly ruleWidth: number;
  /** The label's weight where it is not the normal one (the root's, D909). */
  readonly fontWeight?: Weight;
}

export interface EdgePaint {
  readonly stroke: Paint;
  readonly width: number;
}

export interface Paints {
  /** The root (`undefined`) or section `section`. */
  node(section: number | undefined): NodePaint;
  /** An edge into a node of `section`, of v12's class `edge-depth-<depth>`. */
  edge(section: number, depth: number): EdgePaint;
  /** `radius`: the rounded shape's corner (v12 `roundedRect.ts`), geometry (D152). */
  readonly radius: number;
  /** Plain nodes are flat-bottomed (v12 neo `defaultMindmapNode.ts`). */
  readonly flat: boolean;
}

/**
 * v12's edge widths for `.edge-depth-<d>`: classic `17 − 3i` at `i = d + 1` (a width of 0 or
 * less is dropped by the browser), neo `max(10 − 2d, 2)`; `.edge`'s 3 past depth 10.
 */
export function edgeWidth(outlined: boolean, depth: number): number {
  if (depth > LAST_DEPTH) return EDGE_WIDTH;
  const w = outlined ? Math.max(10 - 2 * depth, 2) : 14 - 3 * depth;
  return w > 0 ? w : EDGE_WIDTH;
}

/** The palette slot of the root (`undefined`) or a section. */
const slotOf = (section: number | undefined): number =>
  section === undefined ? 0 : ((section % (SLOTS - 1)) + 1) % SLOTS;

/**
 * The paints of one render. `sections` lists the section of every node drawn: tinted nodes
 * (D909) read one pair of variables per palette slot, and only the slots in use are read, so the
 * root declares no alias that nothing draws with.
 */
export function paints(theme: Theme, sections: readonly (number | undefined)[] = []): Paints {
  const flag = (name: string): boolean => theme.value(name) === 'true';
  const rounded = flag('mindmapRoundedNodes');
  const outlined = flag('mindmapOutlinedNodes');
  const borderEdges = outlined && flag('mindmapBorderEdges');
  const gradient = theme.gradient() !== undefined;
  // v12 redux and redux-dark exactly: the redux rules where the theme colours nothing per item.
  const mono = outlined && rounded && theme.palette('borderColorArray').length === 0;
  // D909: tint and outline, over the redux rules and only where the theme colours per item.
  const tinted = outlined && rounded && !mono && !gradient && flag('mindmapTintedNodes');
  // The weight the layout measured the root's label at; no attribute at the normal weight.
  const rootWeight =
    rootFontWeight(theme) === MINDMAP_METRICS.fontWeight
      ? undefined
      : theme.font('mindmapRootFontWeight');
  const refs = new Map<string, Paint>();
  const named = (name: string): Paint => {
    let ref = refs.get(name);
    if (ref === undefined) refs.set(name, (ref = theme.color(name)));
    return ref;
  };
  const lists = new Map<PaletteName, readonly Paint[]>();
  const slot = (name: PaletteName, k: number, fallback: string): Paint => {
    let list = lists.get(name);
    if (list === undefined) lists.set(name, (list = theme.palette(name)));
    return list.length > 0 ? list[k % list.length]! : named(fallback);
  };
  const outline = outlined && gradient ? theme.outline('nodeBorder') : undefined;
  const strokeWidth = outlined ? theme.length('strokeWidth') : undefined;
  const filter =
    outlined && theme.value('dropShadow') !== 'none' ? theme.filter('dropShadow') : undefined;

  /** What every node paint carries, whatever its look. */
  const common = (k: number) => ({
    rule: gradient ? undefined : slot('cScaleInv', k, 'nodeBorder'),
    ruleWidth: RULE_WIDTH,
    fontWeight: k === 0 ? rootWeight : undefined,
  });
  const scale = (k: number): Paint => slot('cScale', k, 'mainBkg');
  const label = (k: number): Paint => slot('cScaleLabel', k, 'nodeBorder');
  /** v12's look: a filled node with no outline. */
  const filled = (k: number): NodePaint => ({
    fill: k === 0 ? slot('git', 0, 'mainBkg') : scale(k),
    text: k === 0 ? slot('gitBranchLabel', 0, 'nodeBorder') : label(k),
    ...common(k),
  });
  /** A tint of the branch's colour with an outline in it; the root in the node colours. */
  const tintedNode = (k: number): NodePaint => ({
    fill: named(k === 0 ? 'mainBkg' : `mindmapSectionFill${k}`),
    stroke: named(k === 0 ? 'lineColor' : `mindmapSectionBorder${k}`),
    strokeWidth: k === 0 ? theme.length('mindmapRootStrokeWidth') : strokeWidth,
    filter,
    text: named('textColor'),
    ...common(k),
  });
  /** An outlined node of the redux and neo looks. */
  const outlinedNode = (k: number): NodePaint => {
    const plain = k === 0 ? rounded : mono;
    let fill: OutlinePaint;
    if (gradient || plain) fill = named('mainBkg');
    else fill = k === 0 ? slot('git', 0, 'mainBkg') : scale(k);
    return {
      fill,
      stroke: outline ?? (mono ? named('nodeBorder') : scale(k)),
      strokeWidth,
      filter,
      text: plain ? named('nodeBorder') : label(k),
      ...common(k),
    };
  };
  const nodeOf = (k: number): NodePaint => {
    if (!outlined) return filled(k);
    return tinted ? tintedNode(k) : outlinedNode(k);
  };
  // Every paint now, so the root's style declares each alias they use: all of them, or under
  // the tint the root's and those of the slots in use.
  const used = new Set(sections.map(slotOf));
  const nodes = Array.from({ length: SLOTS }, (_, k) =>
    !tinted || k === 0 || used.has(k) ? nodeOf(k) : undefined
  );
  const edgeOf = (k: number): Paint => {
    if (tinted) return named('lineColor');
    return borderEdges ? named('nodeBorder') : slot('cScale', k, 'mainBkg');
  };
  const edges = Array.from({ length: SLOTS }, (_, k) => edgeOf(k));
  return {
    node: (section) => nodes[slotOf(section)] ?? nodeOf(slotOf(section)),
    edge: (section, depth) => ({
      stroke: edges[slotOf(section)]!,
      width: edgeWidth(outlined, depth),
    }),
    radius: theme.number('radius'),
    flat: outlined,
  };
}
