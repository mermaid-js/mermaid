/**
 * How the gitGraph renderer paints each part (spec #292 T4, D152, D267): v12's `styles.js` per
 * theme family, as theme variables. No theme name and no `look` (D153). Every variable is read
 * here, before the root is written, so the root's style declares each alias it refers to.
 *
 * One palette slot per branch for all its parts (D267), computed as v12 does for bullets: the
 * branch index modulo the 8 git colours, or, with a non-empty `borderColorArray`, slot 0 for
 * the first branch and 1–7 round the rest (v12 `calcColorIndex`). Slot 0 then takes the node
 * colours, the others the border palette.
 *
 * Three colours a theme may set over that (D909), each read only where the theme sets it:
 * `gitInk` and `gitTextInk` replace `nodeBorder` on the first branch and on the texts, and
 * `gitBranchLabelBkg<slot>` fills the label box of a branch coloured by the border palette.
 *
 * A branch or label colour the author wrote (`git<n>`, `gitInv<n>`, `gitBranchLabel<n>`,
 * `commitLabelColor`, `tagLabelBackground`, …) wins over the node colours and the border palette
 * in every theme, as timeline's `cScale<n>` does (D949).
 */
import type { RenderContext } from '@mermaid-js/core';
import {
  checkColor,
  type Length,
  type OutlinePaint,
  type Paint,
  type SafeColor,
  type SafeFilter,
  type SafeValue,
  type ThemeRef,
} from '@mermaid-js/core/svg';
import { authoredColours, hasAuthoredPalette } from '@mermaid-js/shared/config/authored';
import { GIT_PAINT } from './variables.ts';

export type Theme = RenderContext['theme'];
type PaletteName = Parameters<Theme['palette']>[0];

/** v12 `THEME_COLOR_LIMIT` for bullets and arrows (core's `GIT_PALETTE_LIMIT`, D267). */
const GIT_SLOTS = 8;

/** v12 classic: reverse crosses 3 px wide; commit label backgrounds at half opacity. */
const CLASSIC_CROSS_WIDTH = 3;
const CLASSIC_LABEL_OPACITY = 0.5;
/** v12 branch lines: `stroke-dasharray: 2` classic, `4 2` with the node colours. */
const CLASSIC_DASH = '2' as SafeValue;
const NODE_DASH = '4 2' as SafeValue;

/** The colours of one branch's parts. */
interface SlotPaint {
  /** Bullets (stroke and fill), arrows. */
  readonly ink: Paint;
  /** A highlight bullet's outer square. */
  readonly highlight: { readonly fill: Paint; readonly stroke: Paint };
  /** The branch name's box; no stroke where v12 drew none. */
  readonly box: {
    readonly fill: Paint;
    readonly stroke?: OutlinePaint;
    readonly strokeWidth?: Length;
  };
  /** The branch name. */
  readonly name: Paint;
}

export interface Paints {
  /** The palette slot of branch `index` (D267). */
  slot(index: number): number;
  /** The colours of slot `slot`. */
  lane(slot: number): SlotPaint;
  /** Merge and highlight insides, reverse crosses. */
  readonly inset: Paint;
  readonly crossWidth: Length;
  /** A cherry-pick bullet: its body (classic: `textColor`, v12's root `fill` rule) and its ink. */
  readonly cherry: { readonly fill: Paint; readonly ink: Paint };
  /** Branch lines. */
  readonly line: { readonly stroke: Paint; readonly dash: SafeValue };
  readonly commitLabel: {
    readonly text: Paint;
    readonly fill: Paint;
    readonly opacity?: number | undefined;
    readonly size: Length;
  };
  readonly tag: {
    readonly fill: Paint;
    readonly stroke: Paint;
    readonly text: Paint;
    readonly hole: Paint;
    readonly filter?: SafeFilter | ThemeRef;
    readonly size: Length;
  };
  /** The theme's shadow on branch label boxes (D182); undefined where it is `none`. */
  readonly boxFilter?: SafeFilter | ThemeRef;
  /** `fontWeight`, which the layout measured branch names and ids at (pitfall 16). */
  readonly weight?: SafeValue;
  readonly title: Paint;
  /** Bullet geometry (D152). */
  readonly highlightInner: number;
  readonly mergeRadius: number;
  readonly reverseCross: number;
  readonly cherryPickDot: number;
}

/** What a theme gives a colour variable it has no value or rule for. */
const UNSET = 'currentColor';

/** The author's own colours for one branch; undefined where the author wrote none. */
interface AuthoredLane {
  readonly ink: Paint | undefined;
  readonly highlight: Paint | undefined;
  readonly name: Paint | undefined;
}

/**
 * `lane` with the author's colours over the theme's. A branch colour fills the name's box too, as
 * in classic, unless the theme draws every box in `mainBkg` (`keepBox`, neo); the name then takes
 * `nameOn`, an ink that reads on that fill, unless the author wrote one.
 */
function authoredLane(
  lane: SlotPaint,
  own: AuthoredLane,
  keepBox: boolean,
  nameOn: (fill: Paint) => Paint
): SlotPaint {
  const { ink } = own;
  const highlight = own.highlight ?? ink;
  const filled = ink !== undefined && !keepBox;
  return {
    ink: ink ?? lane.ink,
    highlight: highlight ? { fill: highlight, stroke: highlight } : lane.highlight,
    box: filled ? { ...lane.box, fill: ink, stroke: ink } : lane.box,
    name: own.name ?? (filled ? nameOn(ink) : lane.name),
  };
}

/** v12's cherry-pick ink where a theme sets none: white (v12 `isDark ? '#000000' : '#fff'`). */
const CHERRY_INK = checkColor('#ffffff')!;

const flagOf = (theme: Theme, name: string): boolean => theme.value(name) === 'true';
const weightOf = (value: string): SafeValue | undefined =>
  value === 'normal' || value === '400' ? undefined : (value as SafeValue);

export function paints(
  ctx: Pick<RenderContext, 'theme' | 'config'>,
  titled: boolean,
  colours: Pick<Theme, 'color' | 'palette'> = ctx.theme
): Paints {
  const { theme } = ctx;
  const authored = authoredColours(ctx.config);
  const colorOr = (name: string, fallback: Paint): Paint =>
    theme.value(name) === UNSET ? fallback : colours.color(name);
  const nodeColors = flagOf(theme, GIT_PAINT.nodeColors);
  const paletteColors = flagOf(theme, GIT_PAINT.paletteColors);
  const border = colours.palette('borderColorArray');
  const bordered = border.length > 0;
  const nodeBorder = colours.color('nodeBorder');
  // The ink of the first branch and of the texts: `nodeBorder` where the theme sets neither.
  const mainInk = colorOr(GIT_PAINT.ink, nodeBorder);
  const textInk = colorOr(GIT_PAINT.textInk, nodeBorder);
  const mainBkg = colours.color('mainBkg');
  const strokeWidth = theme.length('strokeWidth');
  const palettes = new Map<PaletteName, readonly SafeColor[]>();
  const listOf = (name: PaletteName): readonly SafeColor[] => {
    let list = palettes.get(name);
    if (!list) palettes.set(name, (list = colours.palette(name)));
    return list;
  };
  const at = (name: PaletteName, slot: number): Paint => {
    const list = listOf(name);
    return list.length === 0 ? mainInk : list[slot % list.length]!;
  };
  // Slot 0 takes the node colours with the border palette (v12 colour themes) and with the
  // node colours on (v12 neo); without the git palettes every slot does (v12 redux).
  const plain = (slot: number): boolean =>
    bordered ? slot === 0 : !paletteColors || (nodeColors && slot === 0);
  const boxOutline = nodeColors
    ? theme.outline(theme.value(GIT_PAINT.ink) === UNSET ? 'nodeBorder' : GIT_PAINT.ink)
    : undefined;
  // The label box of a branch in border slot 1–7 (slot 0 is the first branch, in `mainBkg`):
  // `gitBranchLabelBkg1`…`gitBranchLabelBkg7`, a dynamic read (`theme.dynamicReads`).
  const boxFill = (slot: number, fallback: Paint): Paint =>
    colorOr(`${GIT_PAINT.branchLabelBkg}${slot}`, fallback);

  const themeLane = (slot: number): SlotPaint => {
    if (plain(slot)) {
      return {
        ink: mainInk,
        highlight: { fill: bordered ? mainBkg : mainInk, stroke: mainInk },
        box: { fill: mainBkg, stroke: boxOutline ?? mainInk, strokeWidth },
        name: textInk,
      };
    }
    if (bordered) {
      const c = border[slot % border.length]!;
      return {
        ink: c,
        highlight: { fill: c, stroke: c },
        box: nodeColors
          ? { fill: boxFill(slot, theme.dark ? mainBkg : c), stroke: c, strokeWidth }
          : { fill: c, stroke: c, strokeWidth },
        name: textInk,
      };
    }
    const ink = at('git', slot);
    const inv = at('gitInv', slot);
    return {
      ink,
      highlight: { fill: inv, stroke: inv },
      box: nodeColors ? { fill: mainBkg, stroke: boxOutline, strokeWidth } : { fill: ink },
      name: at('gitBranchLabel', slot),
    };
  };
  const own = (name: PaletteName, slot: number): Paint | undefined =>
    // The theme ignores an entry that its list has no slot for.
    (authored.has(`${name}${slot}`) && slot < listOf(name).length) ||
    hasAuthoredPalette(ctx.config, name)
      ? at(name, slot)
      : undefined;
  // Palette colours are literal, so the ink on them is too: under `theme: 'auto'` the fill does
  // not switch with the page.
  const nameOn = (fill: Paint): Paint =>
    theme.ink(fill) ?? checkColor(theme.value('nodeTextColor')) ?? textInk;
  const laneOf = (slot: number): SlotPaint => {
    const lane = themeLane(slot);
    // Here the theme draws the git palettes, the author's entries included.
    if (!bordered && !plain(slot)) return lane;
    const colors = {
      ink: own('git', slot),
      highlight: own('gitInv', slot),
      name: own('gitBranchLabel', slot),
    };
    return authoredLane(lane, colors, nodeColors && paletteColors, nameOn);
  };
  const lanes = new Map<number, SlotPaint>();

  const shadow = theme.value('dropShadow') === 'none' ? undefined : theme.filter('dropShadow');
  // A label colour: the variable where the theme draws with it or the author wrote it.
  const labelColor = (name: string, nodePaint: Paint, alias = name): Paint =>
    nodeColors && !authored.has(name) && !authored.has(alias) ? nodePaint : colours.color(name);
  const commitText = labelColor('commitLabelColor', textInk);
  const commitFill = labelColor('commitLabelBackground', 'none');
  const commitLabel = {
    text: commitText,
    fill: commitFill,
    opacity: commitFill === 'none' ? undefined : CLASSIC_LABEL_OPACITY,
  };
  const tag = {
    fill: labelColor('tagLabelBackground', mainBkg),
    stroke: labelColor('tagLabelBorder', mainInk, 'tagBorder'),
    filter: nodeColors ? shadow : undefined,
  };
  return {
    slot(index) {
      if (!bordered) return index % GIT_SLOTS;
      return index === 0 ? 0 : ((index - 1) % (GIT_SLOTS - 1)) + 1;
    },
    lane(slot) {
      let p = lanes.get(slot);
      if (!p) lanes.set(slot, (p = laneOf(slot)));
      return p;
    },
    inset: nodeColors ? mainBkg : colours.color('primaryColor'),
    crossWidth: nodeColors ? strokeWidth : CLASSIC_CROSS_WIDTH,
    cherry: {
      fill: nodeColors ? mainInk : colours.color('textColor'),
      ink: colorOr(GIT_PAINT.cherryPickInk, CHERRY_INK),
    },
    line: {
      stroke: colorOr(GIT_PAINT.commitLineColor, colours.color('lineColor')),
      dash: nodeColors ? NODE_DASH : CLASSIC_DASH,
    },
    commitLabel: { ...commitLabel, size: theme.length('commitLabelFontSize') },
    tag: {
      ...tag,
      text: colours.color('tagLabelColor'),
      hole: colours.color('textColor'),
      size: theme.length('tagLabelFontSize'),
    },
    boxFilter: shadow,
    weight: weightOf(theme.value('fontWeight')),
    title: titled ? colours.color('textColor') : 'none',
    highlightInner: theme.number(GIT_PAINT.highlightInner),
    mergeRadius: theme.number(GIT_PAINT.mergeRadius),
    reverseCross: theme.number(GIT_PAINT.reverseCross),
    cherryPickDot: theme.number(GIT_PAINT.cherryPickDot),
  };
}
