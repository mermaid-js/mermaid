/**
 * The event modeling layout's px metrics (spec #527 "Package and contract", pitfall 13): v12's
 * constants (`db.ts:153-175` `diagramProps`, `renderer.ts`), and the few lengths v13 adds for
 * what v12 did not draw (the self relation's loop, the routes under a row). No other file in `layout/` writes a length
 * literal (`packages/conformance/src/eventmodeling-layout-literals.spec.ts`). Event modeling
 * draws SVG only (D320), so there is no cell table.
 */
export interface EventModelMetrics {
  /** A lane is at least this high before its padding (`swimlaneMinHeight`). */
  readonly laneMinHeight: number;
  /** Above and below the boxes of a lane (`swimlanePadding`); also the lane's width past `maxR`. */
  readonly lanePadding: number;
  /** Between two lanes (`swimlaneGap`). */
  readonly laneGap: number;
  /**
   * Around a box's text area (`boxPadding`): added to each side of the clamped size, between two
   * boxes of a lane, and past a box's right edge for `maxR`.
   */
  readonly boxPadding: number;
  /** A box in a new lane starts this much before the previous box's `r` ends (`boxOverlap`). */
  readonly boxOverlap: number;
  /** The clamp of a box's size before `boxPadding` (`boxMin/MaxWidth`, `boxMin/MaxHeight`). */
  readonly boxMinWidth: number;
  readonly boxMaxWidth: number;
  readonly boxMinHeight: number;
  readonly boxMaxHeight: number;
  /** The first box's left edge (`contentStartX`). */
  readonly contentStartX: number;
  /** Names and data wrap at this width (`textMaxWidth`, `450 − 2 × 10`). */
  readonly textWrap: number;
  /** Around the text inside the clamped size (`boxTextPadding`). */
  readonly boxTextPadding: number;
  /** The lane label's start and baseline (`renderer.ts`: `x 30`, `y lane.y + 30`). */
  readonly laneLabelX: number;
  readonly laneLabelY: number;
  /** The arrowhead (v12's marker `0 0, 10 3.5, 0 7`): length along the line, width across. */
  readonly headLength: number;
  readonly headWidth: number;
  /**
   * v13 (D659): a self relation's loop under its box's bottom right corner: it drops this far
   * below the bottom, is this wide, and comes back up this far in from the right edge, clear of
   * the ⅓ and ⅔ anchors of the relations between lanes. Each leg is at least twice the head.
   */
  readonly selfLoopDepth: number;
  readonly selfLoopWidth: number;
  readonly selfLoopInset: number;
  /**
   * v13 (D659): a same-lane relation that skips a box runs this far below the lowest box bottom
   * it spans, and relations whose spans overlap run this far apart.
   */
  readonly underDrop: number;
  readonly underStep: number;
  /**
   * v13 (D743): a relation between lanes whose segment comes this close to a box other than its
   * two, or enters it, takes a detour.
   */
  readonly relationGap: number;
  /**
   * v13 (D743): a detour goes up or down this far at least from every box of the lanes it
   * crosses, and its ends this far at least in from the corners of its two boxes.
   */
  readonly detourClearance: number;
  /**
   * v13 (D743): detours that would share a column go this far apart side by side through the
   * lanes between, and runs in one line of a gap keep this far apart end to end.
   */
  readonly detourStep: number;
  /**
   * v13 (D743): runs that would share a line of the gap between two lanes go this far apart
   * across it; a level that would come within `detourRunMargin` of a lane is not used.
   */
  readonly detourRunStep: number;
  readonly detourRunMargin: number;
  /**
   * v13 (D743): a detour's column lies at most this far outside its two boxes; where none fits,
   * the relation keeps its segment.
   */
  readonly detourReach: number;
}

export const EVENTMODELING_METRICS: EventModelMetrics = {
  laneMinHeight: 70,
  lanePadding: 15,
  laneGap: 10,
  boxPadding: 10,
  boxOverlap: 90,
  boxMinWidth: 80,
  boxMaxWidth: 450,
  boxMinHeight: 80,
  boxMaxHeight: 750,
  contentStartX: 250,
  textWrap: 430,
  boxTextPadding: 10,
  laneLabelX: 30,
  laneLabelY: 30,
  headLength: 10,
  headWidth: 7,
  selfLoopDepth: 25,
  selfLoopWidth: 20,
  selfLoopInset: 10,
  underDrop: 25,
  underStep: 10,
  relationGap: 5,
  detourClearance: 10,
  detourStep: 8,
  detourRunStep: 3,
  detourRunMargin: 2,
  detourReach: 100,
};

/**
 * Where a cross-lane relation leaves its source and meets its target, as fractions of each box's
 * width (v12 `renderer.ts`: `(width * 2) / 3` of the source's, `width / 3` of the target's),
 * numerator and denominator, so the arithmetic is v12's. Shares, not lengths.
 */
export const SOURCE_ANCHOR: readonly [number, number] = [2, 3];
export const TARGET_ANCHOR: readonly [number, number] = [1, 3];

/** `width` times a fraction, multiplied first as v12 did. */
export const share = (width: number, [n, d]: readonly [number, number]): number => (width * n) / d;

/**
 * Where the `k`-th of `n` relations that leave one side of a box leaves it (D743): the first at
 * v12's ⅔, the others `⅓ / (n + 1)` of the width apart to the right of it, so none reaches the
 * corner. Shares, not lengths.
 */
export const departure = (width: number, k: number, n: number): number =>
  k === 0
    ? share(width, SOURCE_ANCHOR)
    : share(width, SOURCE_ANCHOR) + (share(width, TARGET_ANCHOR) * k) / (n + 1);

/**
 * Where the `k`-th of `n` relations that leave the bottom of a box with a self loop leaves it
 * (D743, D659): left of the loop's left leg, so none leaves inside the loop. The last leaves at
 * v12's ⅔ when that is left of the leg, else `detourStep` left of the leg; the others `⅓ / (n + 1)`
 * of the width apart to the left of it, so their order stays their targets'. Shares, not lengths.
 */
export function departureBeforeLoop(width: number, k: number, n: number): number {
  const leg = width - EVENTMODELING_METRICS.selfLoopInset - EVENTMODELING_METRICS.selfLoopWidth;
  const twoThirds = share(width, SOURCE_ANCHOR);
  const last = twoThirds < leg ? twoThirds : leg - EVENTMODELING_METRICS.detourStep;
  return last - (share(width, TARGET_ANCHOR) * (n - 1 - k)) / (n + 1);
}

/**
 * `eventmodeling.padding` must stay finite times this (D366's headroom test): the bounds add it
 * on both sides of the content, so no sum overflows to Infinity. A factor, not a length.
 */
export const PADDING_HEADROOM = 4;

/**
 * Text is measured at the theme font's normal weight; a name or lane label in `bold` adds
 * `Style.Bold` (`weighted` in `layout.ts`), data `Style.Mono`.
 */
export const FONT_WEIGHT = 400;

/**
 * D949: the most frames the swimlane layout lays out. Its time grows about with the square of the
 * frame count: about 170 ms at 500 frames in Node, where `staggered` takes under 5 ms.
 */
export const SWIMLANE_MAX_FRAMES = 500;
