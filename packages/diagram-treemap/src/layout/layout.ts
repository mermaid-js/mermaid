// cspell:words squarify squarified
/**
 * The treemap custom layout (spec #428 T3, `layoutKind: 'custom'`): `TreemapModel` in,
 * `TreemapLayout` out. It follows v12's `renderer.ts` with the drawing taken out: d3's
 * squarified treemap (`tiles.ts`), then each section's header label truncated and each leaf's
 * label fitted as v12 did, measured through the injected measurer (D405), values formatted by
 * `valueFormat` (D409), and the bounding box of what is drawn (D224). Lengths come from the
 * `treemap` config, the metrics table (pitfall 13) and, for the title, the theme (D407).
 *
 * v13 keeps text inside its box (R-LAYOUT-3): v12 clipped labels to their box, so a section
 * label or value that does not fit its section, and a label of a "complex" treemap still wider
 * than its leaf at the smallest size, would have been cut; here the section text is hidden and
 * the complex leaf label truncated with `...`.
 */
import type { RenderContext } from '@mermaid-js/core';
import {
  isMonotoneMeasurer,
  type FontKey,
  type MeasuredLabel,
  type Measurer,
} from '@mermaid-js/core/text';
import type { MarkdownWarningContext } from '@mermaid-js/core/text/markdown-warning';
import { treemapLayoutConfig, type TreemapLayoutConfig } from '../config.ts';
import { treemapValueFormat } from '../format/index.ts';
import type { TreemapModel } from '../model.ts';
import {
  BOLD_WEIGHT,
  FILL_SLOTS,
  LABEL_SLOTS,
  NORMAL_WEIGHT,
  TREEMAP_METRICS as M,
  type LeafFit,
} from './metrics.ts';
import {
  applyClassFont,
  blockOf,
  isBoxRun,
  parseClassFont,
  placed,
  placedBlock,
  placedWithWidth,
  readTreemapLabel,
  textWidth,
  truncateBlock,
  truncateWithWidth,
  type ClassFontOverride,
  type TextAt,
  type TreemapLabelText,
} from './text.ts';
import { tileTreemap, type Tile } from './tiles.ts';
import type {
  Rect,
  TreemapLayout,
  TreemapStrokes,
  TreemapLeafLayout,
  TreemapSectionLayout,
  TreemapText,
} from './types.ts';
import { RectUnion } from '@mermaid-js/shared/layout';
import { growRect } from '@mermaid-js/core/layout/runtime';

/** What the layout reads from the render context (`warn` for `TREEMAP_CONFIG_INVALID`). */
export type TreemapLayoutContext = Pick<RenderContext, 'config' | 'measurer' | 'theme'> &
  Partial<Pick<RenderContext, 'warn' | 'inline'>>;

/** For a layout run without a `warn` sink (unit tests, the invariants). */
const ignoreWarning = (): void => undefined;

/** What every text of one layout is measured and formatted with. */
interface Frame {
  readonly measurer: Measurer;
  readonly family: string;
  readonly config: TreemapLayoutConfig;
  readonly format: (value: number) => string;
  readonly model: TreemapModel;
  readonly classFonts: ReadonlyMap<string, ClassFontOverride> | undefined;
  readonly sectionLabelFont: FontKey;
  readonly sectionValueFont: FontKey;
  readonly leafFont: (size: number) => FontKey;
  /** What the label handler reads (#1368): the config, the warning sink, the inline spans. */
  readonly labels: MarkdownWarningContext;
  /** The title band: every box moves down by it. */
  readonly band: number;
  /** `treemapTitleFontSize` (D407). */
  readonly titleSize: number;
}

function classFontOf(frame: Frame, name: string | undefined, base: FontKey): FontKey {
  return name !== undefined && frame.classFonts
    ? applyClassFont(frame.classFonts.get(name), base)
    : base;
}

function classFontsOf(model: TreemapModel): Map<string, ClassFontOverride> | undefined {
  let map: Map<string, ClassFontOverride> | undefined;
  for (const c of model.classes) {
    const parsed = parseClassFont(c.styles);
    if (parsed) (map ??= new Map()).set(c.name, parsed);
  }
  return map;
}

function leafFontCache(family: string): (size: number) => FontKey {
  const fonts = new Array<FontKey | undefined>(M.simple.labelSize + 1);
  return (size) => {
    if (!Number.isInteger(size) || size < 0 || size > M.simple.labelSize) {
      return { family, size, weight: NORMAL_WEIGHT };
    }
    return (fonts[size] ??= { family, size, weight: NORMAL_WEIGHT });
  };
}

function computeBounds(
  sections: readonly TreemapSectionLayout[],
  leaves: readonly TreemapLeafLayout[],
  title: TreemapText | undefined,
  canvas: {
    readonly width: number;
    readonly height: number;
    readonly band: number;
    readonly pad: number;
    readonly strokes: TreemapStrokes;
  }
): Rect {
  const box = new Box();
  for (const s of sections) {
    box.add(growRect(s.box, canvas.strokes.section / 2));
    box.add(s.header);
    if (s.label) box.add(s.label.box);
    if (s.valueText) box.add(s.valueText.box);
  }
  for (const l of leaves) {
    box.add(growRect(l.box, canvas.strokes.leaf / 2));
    if (l.label) box.add(l.label.box);
    if (l.valueText) box.add(l.valueText.box);
  }
  // With no rows v12 drew the hidden root as one transparent leaf over the canvas.
  if (sections.length === 0 && leaves.length === 0)
    box.add({ x: 0, y: 0, width: canvas.width, height: canvas.height + canvas.band });
  if (title) box.add(title.box);
  return growRect(box.rect(), canvas.pad);
}

/** Lays out a treemap in px. */
export function layoutTreemap(model: TreemapModel, ctx: TreemapLayoutContext): TreemapLayout {
  const config = treemapLayoutConfig(ctx.config.treemap, ctx.warn ?? ignoreWarning);
  const width = config.nodeWidth ? config.nodeWidth * M.canvasScale : M.fallbackWidth;
  const height = config.nodeHeight ? config.nodeHeight * M.canvasScale : M.fallbackHeight;
  const family = ctx.theme.value('fontFamily');
  const titleFont = {
    family,
    size: ctx.theme.number('treemapTitleFontSize'),
    weight: NORMAL_WEIGHT,
  };
  const reading = labelContext(ctx);
  const head = readTitle(model.title, titleFont, reading, ctx.measurer);
  const { band } = head;
  const frame: Frame = {
    measurer: ctx.measurer,
    family,
    config,
    format: treemapValueFormat(config.valueFormat),
    model,
    classFonts: classFontsOf(model),
    sectionLabelFont: { family, size: M.sectionLabelSize, weight: BOLD_WEIGHT },
    sectionValueFont: { family, size: M.sectionValueSize, weight: NORMAL_WEIGHT },
    leafFont: leafFontCache(family),
    labels: reading,
    band,
    titleSize: titleFont.size,
  };

  const tree = tileTreemap(model.roots, { width, height, padding: config.padding });
  const complex = tree.leaves.length > M.complexLeaves;
  const fit = complex ? M.complex : M.simple;

  // v12's ordinal scales take slots in first-lookup order: every section's fill (the hidden
  // root's `''` first, breadth first), then the labels of the sections and of the leaves. The
  // root keeps fill slot 0 and the sections cycle through 1…12, where v12 wrapped the 13th
  // name onto the root's `transparent` (D612).
  const fills = new Ordinal(FILL_SLOTS, 1);
  const labels = new Ordinal(LABEL_SLOTS);
  for (const t of tree.branches) fills.slot(t.node?.name ?? '');
  for (const t of tree.branches) if (t.node) labels.slot(t.node.name);
  for (const t of tree.leaves) if (t.node) labels.slot(t.node.name);

  const sections: TreemapSectionLayout[] = [];
  tree.branches.forEach((t, index) => {
    if (t.node) sections.push(sectionOf(t, index, frame, fills, labels));
  });
  const leaves: TreemapLeafLayout[] = [];
  tree.leaves.forEach((t, index) => {
    if (t.node) leaves.push(leafOf(t, index, frame, fit, fills, labels));
  });
  const title = head.text && titleOf(head.text, head.block, width, frame);
  const strokes = {
    section: ctx.theme.number('treemapSectionStrokeWidth'),
    leaf: ctx.theme.number('treemapLeafStrokeWidth'),
  };
  const bounds = computeBounds(sections, leaves, title, {
    width,
    height,
    band,
    pad: config.diagramPadding,
    strokes,
  });

  return {
    width,
    height,
    titleBand: band,
    padding: config.padding,
    complex,
    sections,
    leaves,
    ...(title ? { title } : {}),
    strokes,
    bounds,
  };
}

/** The label handler's context from the layout's: a run without `warn` drops the warning. */
function labelContext(ctx: TreemapLayoutContext): MarkdownWarningContext {
  const warn = ctx.warn ?? ignoreWarning;
  return ctx.inline
    ? { config: ctx.config, warn, inline: ctx.inline }
    : { config: ctx.config, warn };
}

/**
 * The title read by the label rule (#1368), its block when it is not one line of text in one
 * style, and the title band: none without a title, wider by the extra lines of a title of
 * several lines.
 */
function readTitle(
  title: string | undefined,
  font: FontKey,
  labels: MarkdownWarningContext,
  measurer: Measurer
): { text?: TreemapLabelText; block?: MeasuredLabel; band: number } {
  if (!title) return { band: 0 };
  const text = readTreemapLabel(title, false, labels, font, measurer);
  if (text.line !== undefined) return { text, band: M.titleBand };
  const block = blockOf(text, font, measurer);
  return {
    text,
    block,
    band: M.titleBand + Math.max(0, block.lines.length - 1) * block.lineHeight,
  };
}

/**
 * Whether a value is printed: under `showValues`, and not when 0 (v12 printed nothing for a
 * falsy value, so NaN neither) nor when not finite (D402: a sum that overflows, or a value of
 * 309 digits, prints nothing either).
 */
function shows(frame: Frame, value: number): boolean {
  return frame.config.showValues && value !== 0 && Number.isFinite(value);
}

/** d3's rectangle of `t`, moved down by the title band. */
function rectOf(t: Tile, band: number): Rect {
  return { x: t.x0, y: t.y0 + band, width: t.x1 - t.x0, height: t.y1 - t.y0 };
}

/** `inner` lies inside `outer`. */
function inside(inner: Rect, outer: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

/**
 * A section (`:164-310`): its header label at `(6, 12.5)`, bold 12 px, truncated with `...` to
 * the space v12 left it (`w − 12`, or `w − 56` before a value; at least 15); its value
 * right-aligned at `w − 10`, 10 px. Either is hidden when it does not fit inside the section.
 */
function sectionOf(
  t: Tile,
  index: number,
  frame: Frame,
  fills: Ordinal,
  labels: Ordinal
): TreemapSectionLayout {
  const node = t.node!;
  const box = rectOf(t, frame.band);
  const headerY = box.y + M.sectionHeader / 2;
  const showValue = shows(frame, t.value);

  const labelFont = classFontOf(frame, node.classSelector, frame.sectionLabelFont);
  const space = showValue
    ? box.width - M.sectionValueInset - M.sectionValueEstimate - M.sectionLabelGap - M.sectionLabelX
    : box.width - M.sectionLabelX - M.sectionLabelRightPad;
  const label = sectionLabel(node.name, node.markdown === true, frame, labelFont, {
    space: Math.max(M.sectionLabelMinWidth, space),
    at: { x: box.x + M.sectionLabelX, y: headerY, anchor: 'start', baseline: 'middle' },
  });

  const valueText = showValue
    ? placed(
        frame.format(t.value),
        classFontOf(frame, node.classSelector, frame.sectionValueFont),
        frame.measurer,
        {
          x: box.x + box.width - M.sectionValueInset,
          y: headerY,
          anchor: 'end',
          baseline: 'middle',
        }
      )
    : undefined;

  return {
    index,
    node,
    depth: t.depth,
    value: t.value,
    box,
    header: { x: box.x, y: box.y, width: box.width, height: M.sectionHeader },
    colorKey: node.name,
    fill: fills.slot(node.name),
    labelColor: labels.slot(node.name),
    ...(label && inside(label.box, box) ? { label } : {}),
    ...(valueText && inside(valueText.box, box) ? { valueText } : {}),
  };
}

/**
 * A section's header label truncated to `space`, or undefined when nothing of it is left. A
 * label of several lines or styled runs (#1368) keeps its first line, as the header is one line
 * high, with `...` after it when lines were cut off.
 */
function sectionLabel(
  name: string,
  markdown: boolean,
  frame: Frame,
  font: FontKey,
  { space, at }: { space: number; at: TextAt }
): TreemapText | undefined {
  const { measurer } = frame;
  const read = readTreemapLabel(name, markdown, frame.labels, font, measurer);
  if (read.line !== undefined) {
    const cut = truncateWithWidth(measurer, read.line, font, space);
    return cut && cut.text !== '' ? placedWithWidth(cut.text, cut.width, font, at) : undefined;
  }
  const block = truncateBlock(blockOf(read, font, measurer), font, measurer, space, true);
  return block && block.lines.length > 0 ? placedBlock(block, font, at) : undefined;
}

/**
 * A leaf (`:312-523`): its label centred, starting at 38 px (16 px past 20 leaves, or the
 * class's `font-size`), shrunk 1 px at a time to fit the width, then the height with the value
 * under it, hidden below the minimum; its value under it at 0.6 of the label's size, hidden
 * when it does not fit.
 */
function leafOf(
  t: Tile,
  index: number,
  frame: Frame,
  fit: LeafFit,
  fills: Ordinal,
  labels: Ordinal
): TreemapLeafLayout {
  const node = t.node!;
  const box = rectOf(t, frame.band);
  const colorKey = t.parent?.node?.name ?? '';
  const text = fitLeaf(t, box, frame, fit);
  return {
    index,
    node,
    depth: t.depth,
    value: t.value,
    box,
    colorKey,
    fill: fills.slot(colorKey),
    labelColor: labels.slot(node.name),
    ...text,
  };
}

/** Value font size for a leaf whose label was fitted to `size`. */
const valueSizeOf = (size: number, fit: LeafFit): number =>
  Math.max(fit.minValueSize, Math.min(fit.valueSize, Math.round(size * M.valueScale)));

interface FittedLine {
  readonly size: number;
  readonly width: number;
}

interface LeafFitContext {
  readonly tile: Tile;
  readonly box: Rect;
  readonly frame: Frame;
  readonly fit: LeafFit;
  readonly startSize: number;
  readonly fontAt: (size: number) => FontKey;
  readonly availableWidth: number;
  readonly availableHeight: number;
}

/** Binary search for the largest integer size in `[lo, upper]` with width at most `maxWidth`. */
function searchLineSize(
  ctx: LeafFitContext,
  line: string,
  lo: number,
  loW: number,
  upper: number
): FittedLine {
  const { measurer } = ctx.frame;
  let bestSize = lo;
  let bestWidth = loW;
  let hi = upper;
  while (bestSize < hi) {
    const mid = bestSize + Math.ceil((hi - bestSize) / 2);
    const w = textWidth(measurer, line, ctx.fontAt(mid));
    if (w <= ctx.availableWidth) {
      bestSize = mid;
      bestWidth = w;
    } else hi = mid - 1;
  }
  return { size: bestSize, width: bestWidth };
}

/** Descending 1px scan for custom measurers that do not guarantee monotone widths. */
function fitNonMonotoneLine(ctx: LeafFitContext, line: string): FittedLine {
  const { measurer } = ctx.frame;
  const { fontAt, availableWidth, availableHeight, fit } = ctx;
  const minSize = fit.minLabelSize;
  let size = ctx.startSize;
  let width = textWidth(measurer, line, fontAt(size));
  while (width > availableWidth && size > minSize) {
    size--;
    width = textWidth(measurer, line, fontAt(size));
  }
  const beforeHeight = size;
  while (size + fit.gap + valueSizeOf(size, fit) > availableHeight && size > minSize) size--;
  if (size !== beforeHeight) width = textWidth(measurer, line, fontAt(size));
  return { size, width };
}

/** Probes around a proportional size estimate to narrow `[minSize, hi]` in 1–2 measurements. */
function probeLineSize(
  ctx: LeafFitContext,
  line: string,
  probe: number,
  hi: number
): FittedLine | number {
  const { measurer } = ctx.frame;
  const { fontAt, availableWidth } = ctx;
  const probeW = textWidth(measurer, line, fontAt(probe));
  if (probeW <= availableWidth) {
    if (probe === hi) return { size: probe, width: probeW };
    const upW = textWidth(measurer, line, fontAt(probe + 1));
    if (upW > availableWidth) return { size: probe, width: probeW };
    return searchLineSize(ctx, line, probe + 1, upW, hi);
  }
  const down = probe - 1;
  if (down < ctx.fit.minLabelSize) return down;
  const downW = textWidth(measurer, line, fontAt(down));
  return downW <= availableWidth ? { size: down, width: downW } : down - 1;
}

/**
 * Largest integer font size in `[minSize, startSize]` where `line` fits `availableWidth`,
 * or `minSize` if even that overflows. Probes proportionally before binary search.
 */
function fitLineSize(ctx: LeafFitContext, line: string, startSize: number): FittedLine {
  const { measurer } = ctx.frame;
  const { fontAt, availableWidth } = ctx;
  const minSize = ctx.fit.minLabelSize;
  const hiW = textWidth(measurer, line, fontAt(startSize));
  if (hiW <= availableWidth || startSize <= minSize) return { size: startSize, width: hiW };
  let hi = startSize - 1;
  const est = Math.floor((startSize * availableWidth) / hiW);
  if (est > minSize) {
    const probed = probeLineSize(ctx, line, Math.min(hi, est), hi);
    if (typeof probed !== 'number') return probed;
    hi = probed;
  }
  const minW = textWidth(measurer, line, fontAt(minSize));
  if (minW > availableWidth) return { size: minSize, width: minW };
  return searchLineSize(ctx, line, minSize, minW, hi);
}

/** Places a leaf's value beneath its label, or returns `{ label }` when it does not fit. */
function withLeafValue(
  ctx: LeafFitContext,
  label: TreemapText,
  labelHeight: number,
  size: number,
  centreX: number
): Pick<TreemapLeafLayout, 'label' | 'valueText'> {
  const { tile, box, frame, fit, fontAt, availableWidth } = ctx;
  if (!shows(frame, tile.value)) return { label };
  const vSize = valueSizeOf(size, fit);
  const top = box.height / 2 + labelHeight / 2 + fit.gap;
  if (top + vSize > box.height - M.leafValueBottomPad || vSize < fit.minValueSize) return { label };
  const valueText = placed(frame.format(tile.value), fontAt(vSize), frame.measurer, {
    x: centreX,
    y: box.y + top,
    anchor: 'middle',
    baseline: 'hanging',
  });
  return valueText.box.width <= availableWidth ? { label, valueText } : { label };
}

function leafCentre(box: Rect): TextAt {
  return {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
    anchor: 'middle',
    baseline: 'middle',
  };
}

function placeSingleLine(
  ctx: LeafFitContext,
  line: string,
  fitted: FittedLine,
  centre: TextAt
): TreemapText | undefined {
  const { fit, fontAt, availableWidth, availableHeight } = ctx;
  if (fit === M.complex) {
    if (fitted.width <= availableWidth) {
      return placedWithWidth(line, fitted.width, fontAt(fitted.size), centre);
    }
    const cut = truncateWithWidth(
      ctx.frame.measurer,
      line,
      fontAt(fitted.size),
      availableWidth,
      fitted.width
    );
    return cut ? placedWithWidth(cut.text, cut.width, fontAt(fitted.size), centre) : undefined;
  }
  if (fitted.width > availableWidth || availableHeight < fitted.size) return undefined;
  return placedWithWidth(line, fitted.width, fontAt(fitted.size), centre);
}

/** Fast path for fitting a single-line plain leaf label (no multi-line/styled block). */
function fitSingleLineLeaf(
  ctx: LeafFitContext,
  line: string
): Pick<TreemapLeafLayout, 'label' | 'valueText'> {
  const { box, fit, availableHeight } = ctx;
  if (ctx.startSize < fit.minLabelSize || (fit === M.complex && availableHeight < fit.minLabelSize))
    return {};
  let fitted: FittedLine;
  if (isMonotoneMeasurer(ctx.frame.measurer)) {
    // Clamp by height first using O(1) integer math before measuring any width.
    let maxSize = Math.max(
      fit.minLabelSize,
      Math.min(ctx.startSize, Math.floor(availableHeight - fit.gap - fit.minValueSize))
    );
    while (
      maxSize > fit.minLabelSize &&
      maxSize + fit.gap + valueSizeOf(maxSize, fit) > availableHeight
    ) {
      maxSize--;
    }
    fitted = fitLineSize(ctx, line, maxSize);
  } else {
    fitted = fitNonMonotoneLine(ctx, line);
  }
  const centre = leafCentre(box);
  const label = placeSingleLine(ctx, line, fitted, centre);
  if (!label) return {};
  return withLeafValue(ctx, label, fitted.size, fitted.size, centre.x);
}

function placeBlockLabel(
  ctx: LeafFitContext,
  b: MeasuredLabel,
  size: number,
  centre: TextAt
): TreemapText | undefined {
  const { fit, fontAt, availableWidth, availableHeight } = ctx;
  if (fit === M.complex) {
    if (availableHeight < fit.minLabelSize) return undefined;
    const cut = truncateBlock(b, fontAt(size), ctx.frame.measurer, availableWidth, false);
    const label = cut && cut.lines.length > 0 ? placedBlock(cut, fontAt(size), centre) : undefined;
    return label && (!label.block || label.box.height <= availableHeight) ? label : undefined;
  }
  if (b.width > availableWidth || availableHeight < b.height || b.lines.length === 0) {
    return undefined;
  }
  return placedBlock(b, fontAt(size), centre);
}

/**
 * The largest integer size in `[min, start]` that `fits`, or `min` when none does (`min` itself
 * is never asked), as stepping down from `start` 1 px at a time finds it when a smaller size
 * fits wherever a larger one does. `startFits` is the answer for `start`. `guess` is tried
 * first, then its neighbour, so a block that scales with its size takes two questions.
 * Without `monotone` nothing says a smaller size fits where a larger one does, so it steps.
 */
function largestFit(
  min: number,
  start: number,
  startFits: boolean,
  fits: (size: number) => boolean,
  guess: number,
  monotone: boolean
): number {
  if (startFits || start <= min) return start;
  if (!monotone) {
    let size = start - 1;
    while (size > min && !fits(size)) size--;
    return size;
  }
  // The answer is in [lo, hi]: `lo` fits or is `min`, every size above `hi` does not fit.
  let lo = min;
  let hi = start - 1;
  const ask = (wanted: number): boolean => {
    const size = Math.min(hi, Math.max(lo + 1, wanted));
    const ok = fits(size);
    if (ok) lo = size;
    else hi = size - 1;
    return ok;
  };
  // The guess, then the size beside it on the side the answer is.
  if (lo < hi && ask(Math.floor(guess)) && lo < hi) ask(lo + 1);
  else if (lo < hi) ask(hi);
  // Not `>> 1`: a class font-size can be past 2^30.
  while (lo < hi) ask(lo + Math.ceil((hi - lo) / 2));
  return lo;
}

/** Whether a laid-out label holds an inline box whose provider does not guarantee monotone sizing. */
const hasNonMonotoneBox = (label: MeasuredLabel): boolean =>
  label.lines.some((line) => line.some((run) => isBoxRun(run) && !run.monotone));

/** Largest integer size in `[min, start]` whose `tall(size)` fits `budget`. */
function fitBlockHeight(
  min: number,
  start: number,
  budget: number,
  tall: (size: number) => number,
  monotone: boolean
): number {
  const high = tall(start);
  return largestFit(
    min,
    start,
    high <= budget,
    (s) => tall(s) <= budget,
    (start * budget) / high,
    monotone
  );
}

/** Multi-line or styled leaf label fitting (markdown, HTML tags, inline boxes). */
function fitBlockLeaf(
  ctx: LeafFitContext,
  read: TreemapLabelText
): Pick<TreemapLeafLayout, 'label' | 'valueText'> {
  const { box, frame, fit, fontAt, availableWidth, availableHeight } = ctx;
  const blocks = new Map<number, MeasuredLabel>();
  // Set once a block laid out here holds a box whose provider did not declare `monotone: true`.
  const seen = { nonMonotone: false };
  const block = (s: number): MeasuredLabel => {
    let b = blocks.get(s);
    if (b === undefined) {
      blocks.set(s, (b = blockOf(read, fontAt(s), frame.measurer)));
      seen.nonMonotone ||= hasNonMonotoneBox(b);
    }
    return b;
  };
  const min = fit.minLabelSize;
  const hasValue = shows(frame, ctx.tile.value);
  // A leaf's label is vertically centred, so the value sits in the lower half below
  // `box.height / 2 + b.height / 2 + fit.gap` and must clear `M.leafValueBottomPad`.
  // Shrinking to that budget ensures taller blocks (HTML labels at 1.5x line-height or
  // multi-line labels) shrink enough for the value to fit instead of dropping it (#9378).
  // When no size can fit the value as well, fall back to v12's label-only height fit so a
  // drawable label is preserved.
  const valueBudget = Math.min(availableHeight, box.height - 2 * M.leafValueBottomPad);
  const tallLabel = (s: number): number => block(s).height + fit.gap + valueSizeOf(s, fit);
  const tallWithValue = (s: number): number =>
    block(s).height + 2 * (fit.gap + valueSizeOf(s, fit));
  // v12 shrank 1 px at a time, to the width and then to the height with the value under it.
  const sizeBy = (monotone: boolean, withValue: boolean): number => {
    const wide = block(ctx.startSize).width;
    const widthSize = largestFit(
      min,
      ctx.startSize,
      wide <= availableWidth,
      (s) => block(s).width <= availableWidth,
      (ctx.startSize * availableWidth) / wide,
      monotone
    );
    if (withValue) {
      const valueSize = fitBlockHeight(min, widthSize, valueBudget, tallWithValue, monotone);
      if (tallWithValue(valueSize) <= valueBudget) return valueSize;
    }
    return fitBlockHeight(min, widthSize, availableHeight, tallLabel, monotone);
  };
  // Under a monotone measurer a block of text (or monotone boxes such as unwrapped HTML labels)
  // is no wider and no taller at a smaller size, so a search finds the size the steps find. Any
  // box that does not declare `monotone: true` falls back to stepping 1 px at a time.
  const search = isMonotoneMeasurer(frame.measurer) && !hasNonMonotoneBox(block(ctx.startSize));
  const pick = (withValue: boolean): number => {
    const found = sizeBy(search, withValue);
    return search && seen.nonMonotone ? sizeBy(false, withValue) : found;
  };
  let size = pick(hasValue);
  if (size < min) return {};
  const centre = leafCentre(box);
  let b = block(size);
  let label = placeBlockLabel(ctx, b, size, centre);
  if (!label && hasValue) {
    size = pick(false);
    if (size >= min) {
      b = block(size);
      label = placeBlockLabel(ctx, b, size, centre);
    }
  }
  if (!label) return {};
  return withLeafValue(ctx, label, b.height, size, centre.x);
}

/** v12's leaf label fitting and value placement, or nothing when the label is hidden. */
function fitLeaf(
  t: Tile,
  box: Rect,
  frame: Frame,
  fit: LeafFit
): Pick<TreemapLeafLayout, 'label' | 'valueText'> {
  const availableWidth = box.width - 2 * fit.padding;
  const availableHeight = box.height - 2 * fit.padding;
  if (availableWidth < fit.minBox || availableHeight < fit.minBox) return {};

  const node = t.node!;
  const baseFont = frame.leafFont(fit.labelSize);
  const start = classFontOf(frame, node.classSelector, baseFont);
  const customFont =
    start !== baseFont && (start.family !== frame.family || start.weight !== NORMAL_WEIGHT);
  const fontAt = customFont ? (size: number): FontKey => ({ ...start, size }) : frame.leafFont;
  const read = readTreemapLabel(
    node.name,
    node.markdown === true,
    frame.labels,
    start,
    frame.measurer
  );
  // v12 read the size back with `parseInt`.
  const ctx: LeafFitContext = {
    tile: t,
    box,
    frame,
    fit,
    startSize: Math.trunc(start.size),
    fontAt,
    availableWidth,
    availableHeight,
  };
  return read.line !== undefined ? fitSingleLineLeaf(ctx, read.line) : fitBlockLeaf(ctx, read);
}

/**
 * The title (`:126-134`): middle-anchored at `(width / 2, 15)`, at `treemapTitleFontSize`
 * (v12's `.treemapTitle` rule, 14 px, D407), which the renderer draws it at.
 */
function titleOf(
  title: TreemapLabelText,
  block: MeasuredLabel | undefined,
  width: number,
  frame: Frame
): TreemapText {
  const font = { family: frame.family, size: frame.titleSize, weight: NORMAL_WEIGHT };
  const at: TextAt = { x: width / 2, y: frame.band / 2, anchor: 'middle', baseline: 'middle' };
  return block ? placedBlock(block, font, at) : placed(title.line!, font, frame.measurer, at);
}

/**
 * d3's `scaleOrdinal` with an implicit domain: a key's slot is its first-lookup index mod n.
 * The first `reserved` keys keep their own slots and the rest cycle through the slots past
 * them, so the fills' slot 0 (`transparent`) stays the hidden root's (D612).
 */
class Ordinal {
  private readonly index = new Map<string, number>();
  constructor(
    private readonly n: number,
    private readonly reserved = 0
  ) {}
  slot(key: string): number {
    let i = this.index.get(key);
    if (i === undefined) {
      i = this.index.size;
      this.index.set(key, i);
    }
    const r = this.reserved;
    return i < r ? i : r + ((i - r) % (this.n - r));
  }
}

/** The union of what is drawn. */
const Box = RectUnion;
