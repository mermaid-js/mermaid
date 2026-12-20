/**
 * What the event modeling layout spec (`layout-v12.spec.ts`) compares with v12, for the capture
 * (`layout-capture.ts`, D863, #1615): v12's lanes, boxes and relation segments
 * (`eventModelingV12Geometry`, `v12.ts`) for each source of its corpus.
 */
import type { LayoutCapture } from '../layout-capture.ts';
import type { CorpusItem } from '../types.ts';
import { eventModelingGateCorpus } from './corpus.ts';
import { eventModelingV12Geometry, type EventModelV12Geometry } from './v12.ts';

/** v12's answer for a source: its geometry, or a rejection. */
export type EventModelingV12 =
  | { accepted: false }
  | { accepted: true; geometry: EventModelV12Geometry };

/**
 * The gate corpus but the `layout-swimlane/` fixtures (#1426 prototype): other fixtures with
 * `layout: swimlane`, which v12 has no counterpart for; the spec lays out with the type's own
 * layout, so they would only count their originals twice.
 */
export const eventModelingLayoutCorpus = async (): Promise<CorpusItem[]> =>
  (await eventModelingGateCorpus()).filter((i) => !i.id.includes('/layout-swimlane/'));

export const layoutCapture = {
  runs: [{ items: eventModelingLayoutCorpus }],
  async v12(item, oracle) {
    const result = await oracle.parse(item.source);
    if (!result.accepted) return { accepted: false };
    return { accepted: true, geometry: eventModelingV12Geometry(result.db) };
  },
} satisfies LayoutCapture;
