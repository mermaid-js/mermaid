/**
 * The event model laid out by core's swimlane engine (#1426 prototype, not for merge): with
 * `layout: swimlane`, the lanes and sized boxes of the type's own layout go to the engine as a
 * `LayoutGraph` (a lane is a group, a box a node, a relation an edge), each box in the layer of
 * its frame, so time runs left to right as in the type's own layout. The engine places the boxes
 * and routes the relations at right angles; this file turns its `LayoutModel` back into an
 * `EventModelLayout`, so the renderer is unchanged.
 *
 * Not decided: importing the engine statically puts it into this package's chunk for every
 * render (R-PERF-8), and its routes do not follow D659 and D743 (see the research note,
 * `v13/docs/research/eventmodeling-layout.md`).
 */
import type { ResolvedConfig } from '@mermaid-js/core/config';
import { growRect, type LayoutGraph, type LayoutModel } from '@mermaid-js/core/layout';
import { swimlaneInLayers } from '@mermaid-js/core/layout/swimlane';
import type { FontKey, MeasuredLabel } from '@mermaid-js/core/text';
import { unionRects } from '@mermaid-js/shared/layout';
import type { EventModelStructure } from '../structure.ts';
import { drawn, headAt } from './geometry.ts';
import { EVENTMODELING_METRICS as M } from './metrics.ts';
import type {
  EventModelBoxLayout,
  EventModelLaneLayout,
  EventModelLayout,
  EventModelRelationLayout,
  EventModelRoute,
  Point,
  Rect,
} from './types.ts';

/** A box the type's layout has sized but not placed. */
export type SizedBox = Omit<EventModelBoxLayout, 'x' | 'y' | 'name' | 'data'>;

export interface SwimlaneInput {
  readonly structure: EventModelStructure;
  readonly sized: readonly SizedBox[];
  /** A lane's label, measured bold and not wrapped. */
  readonly laneLabel: (text: string) => MeasuredLabel;
  /** The name and data of box `k`, placed in `rect`. */
  readonly placeText: (k: number, rect: Rect) => Pick<EventModelBoxLayout, 'name' | 'data'>;
  readonly config: ResolvedConfig;
  readonly font: FontKey;
  readonly padding: number;
}

const laneId = (k: number): string => `lane${k}`;
const boxId = (k: number): string => `box${k}`;
const relationId = (k: number): string => `relation${k}`;

/** The engine's input: lanes as groups with their label as title, boxes, relations. */
function graphOf({ structure, sized, laneLabel }: SwimlaneInput): LayoutGraph {
  const pad = M.lanePadding;
  return {
    direction: 'LR',
    groups: structure.lanes.map((lane, k) => {
      const label = laneLabel(lane.label);
      return {
        id: laneId(k),
        padding: { top: pad, right: pad, bottom: pad, left: pad },
        title: { width: label.width, height: label.height },
      };
    }),
    nodes: sized.map((b, k) => ({
      id: boxId(k),
      width: b.width,
      height: b.height,
      parent: laneId(b.lane),
    })),
    edges: structure.relations.map((r, k) => ({
      id: relationId(k),
      source: boxId(r.source),
      target: boxId(r.target),
      minLen: 1,
    })),
    spacing: {
      node: 2 * M.boxPadding + M.laneGap,
      rank: 2 * (M.boxPadding + M.lanePadding),
      edge: M.boxPadding,
    },
  };
}

/** A centred rectangle of the engine's model as a top-left one. */
const topLeft = (r: { x: number; y: number; width: number; height: number }): Rect => ({
  x: r.x - r.width / 2,
  y: r.y - r.height / 2,
  width: r.width,
  height: r.height,
});

function lanesOf(input: SwimlaneInput, model: LayoutModel): EventModelLaneLayout[] {
  return input.structure.lanes.map((lane, k) => {
    const rect = topLeft(model.groups.get(laneId(k))!);
    const text = input.laneLabel(lane.label);
    const labelAt = { x: rect.x + M.laneLabelX, y: rect.y + M.laneLabelY };
    return {
      index: lane.index,
      band: lane.band,
      ...(lane.namespace === undefined ? {} : { namespace: lane.namespace }),
      id: `lane:${lane.index}`,
      ...rect,
      labelAt,
      label: {
        x: labelAt.x,
        y: labelAt.y - text.baseline,
        width: text.width,
        height: text.height,
        text,
      },
    };
  });
}

/** How the relation runs, for the renderer's curve axes: by the lanes of its two boxes. */
function routeOf(source: SizedBox, target: SizedBox, self: boolean): EventModelRoute {
  if (self) return 'self';
  if (source.lane === target.lane) return 'along';
  return source.lane < target.lane ? 'down' : 'up';
}

/** The arrowhead at the route's last point, along its last segment. */
function head(points: readonly Point[]): EventModelRelationLayout['head'] {
  const tip = points[points.length - 1]!;
  const from = points[points.length - 2] ?? tip;
  const length = Math.hypot(tip.x - from.x, tip.y - from.y);
  return length > 0
    ? headAt(tip, (tip.x - from.x) / length, (tip.y - from.y) / length)
    : headAt(tip, 0, 1);
}

/** Lays the event model out with the swimlane engine, one layer per frame. */
export function swimlaneEventModel(input: SwimlaneInput): EventModelLayout {
  const { structure, sized, config, font, padding } = input;
  const layers: Record<string, number> = {};
  for (const [k, b] of sized.entries()) layers[boxId(k)] = b.frame;
  const model = swimlaneInLayers(graphOf(input), layers, { config });

  const lanes = lanesOf(input, model);
  const boxes: EventModelBoxLayout[] = sized.map((b, k) => {
    const rect = topLeft(model.nodes.get(boxId(k))!);
    return { ...b, ...rect, ...input.placeText(k, rect) };
  });
  const relations: EventModelRelationLayout[] = structure.relations.map((r, k) => {
    const points = model.edges.get(relationId(k))!.points.map(({ x, y }) => ({ x, y }));
    return {
      source: r.source,
      target: r.target,
      inferred: r.inferred,
      id: r.id,
      ...(r.astId === undefined ? {} : { astId: r.astId }),
      route: routeOf(sized[r.source]!, sized[r.target]!, r.source === r.target),
      points,
      head: head(points),
    };
  });
  return {
    font,
    radius: M.radius,
    lanes,
    boxes,
    relations,
    padding,
    bounds: growRect(unionRects(drawn(lanes, boxes, relations)), padding),
  };
}
