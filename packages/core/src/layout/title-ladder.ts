// Where `ctx.layout` calls the layout engine: the place of each group title that core is to find
// (`LayoutGroup.titleLadder`, the `auto` position of D899), and the room of a bottom title.

import { withTitleRoom } from './title-room.ts';
import type {
  LayoutContext,
  LayoutEngine,
  LayoutGraph,
  LayoutGroup,
  LayoutModel,
} from './types.ts';
import { countTitleCrossings } from './validate.ts';

/** The places an `auto` title is tried at, in order. A group's ladder ends at its `titleLadder`. */
const LADDER = ['top-left', 'top-center', 'top-right', 'bottom-center'] as const;

type EngineWarning = Parameters<NonNullable<LayoutContext['warn']>>[0];

/**
 * Lays `graph` out with `engine`. Without a group on the ladder that is one call, as if the
 * engine were called directly (after `withTitleRoom`).
 *
 * With one, every ladder title starts at `top-left`. After each layout, each ladder group with a
 * route through its title moves one step (straight to the end of its ladder when its title fills
 * its frame, so that every top place is the same), the others stay, and the graph is laid out again, at
 * most four times. It stops when no ladder title is crossed, when a crossed group is at the end
 * of its ladder, or when the titles are where the layout before had them (an engine that ignores
 * the position). The first layout with no crossed ladder title wins; without one, the layout with
 * the fewest routes through any title, the earliest on a tie.
 *
 * `graph` is not changed. The engine gets `titlePosition` and never `titleLadder`, and only the
 * winning layout's warnings reach `ctx.warn`.
 */
export function layoutTitles(
  engine: LayoutEngine,
  graph: LayoutGraph,
  ctx?: LayoutContext
): LayoutModel {
  if (!graph.groups.some((g) => g.titleLadder)) return engine(withTitleRoom(graph), ctx);
  const steps = new Map<string, number>();
  const step = (g: LayoutGroup) => steps.get(g.id) ?? 0;
  let best: { model: LayoutModel; warnings: EngineWarning[]; crossings: number } | undefined;
  let before = '';
  // At most four layouts (`LADDER.length`): even when a different group is crossed each round,
  // the walk stops after `LADDER.length` layouts (D899).
  for (const _ of LADDER) {
    const tried = withTitleRoom({
      ...graph,
      groups: graph.groups.map((group) => {
        const { titleLadder, ...g } = group;
        return titleLadder ? { ...g, titlePosition: LADDER[step(g)] } : group;
      }),
    });
    const warnings: EngineWarning[] = [];
    const model = engine(tried, {
      ...ctx,
      warn: (w) => {
        warnings.push(w);
      },
    });
    // Per group, in `graph`'s order: how many routes run through its title.
    const crossed = countTitleCrossings(tried, model);
    const crossings = crossed.reduce((a, b) => a + b, 0);
    const crossedOnLadder = graph.groups.filter((g, i) => g.titleLadder && crossed[i]! > 0);
    if (!best || crossings < best.crossings || crossedOnLadder.length === 0)
      best = { model, warnings, crossings };
    // To a thousandth: ELK returns the same place as 172.34 and 172.34000000000003.
    const places = [...model.groups.values()]
      .map(({ title: t }) => [t.x.toFixed(3), t.y.toFixed(3)])
      .join();
    if (
      crossedOnLadder.length === 0 ||
      places === before ||
      crossedOnLadder.some((g) => LADDER[step(g)] === g.titleLadder)
    )
      break;
    before = places;
    // A crossed group has a title and a box. When the title and its side padding fill the box,
    // every top place is the same one, so the group goes straight to the end of its ladder.
    for (const g of crossedOnLadder) {
      const filled =
        g.title!.width + g.padding.left + g.padding.right + 1 >= model.groups.get(g.id)!.width;
      steps.set(g.id, filled ? LADDER.indexOf(g.titleLadder!) : step(g) + 1);
    }
  }
  for (const w of best!.warnings) ctx?.warn?.(w);
  return best!.model;
}
