import { beforeAll, describe, expect, it } from 'vitest';
import type { Theme } from '@mermaid-js/core/theme';
import {
  layoutEventModel,
  parseEventModel,
  eventModelTestContext,
  eventModelTestTheme,
} from '@mermaid-js/diagram-eventmodeling/testing';
import { eventModelingCorpus } from './corpus.ts';

/**
 * #9396: relations that run parallel less than 7 px apart (the gap core's shared-track nudge
 * keeps) read as one line. With `layout: swimlane`, detour simplification dropped a shortened
 * relation between two others; the fixture is the model the issue reports.
 */
const FIXTURE = 'e2e/nightly-check/layout-swimlane-parallel-runs.mmd';

interface Run {
  relation: number;
  vertical: boolean;
  at: number;
  from: number;
  to: number;
}

function runs(points: readonly { x: number; y: number }[], relation: number): Run[] {
  return points.slice(1).flatMap((q, i): Run[] => {
    const p = points[i]!;
    if (p.x === q.x && p.y !== q.y)
      return [
        { relation, vertical: true, at: p.x, from: Math.min(p.y, q.y), to: Math.max(p.y, q.y) },
      ];
    if (p.y === q.y && p.x !== q.x)
      return [
        { relation, vertical: false, at: p.y, from: Math.min(p.x, q.x), to: Math.max(p.x, q.x) },
      ];
    return [];
  });
}

let theme: Theme;
beforeAll(async () => {
  theme = await eventModelTestTheme();
});

describe('event modeling with layout: swimlane (#9396)', () => {
  it('keeps parallel relations at least 7 px apart where they run side by side', async () => {
    const item = (await eventModelingCorpus()).find((i) => i.id === FIXTURE);
    expect(item, FIXTURE).toBeDefined();
    const { model } = parseEventModel(item!.source);
    const base = eventModelTestContext(theme, {});
    const layout = layoutEventModel(model, {
      ...base,
      config: { ...base.config, layout: 'swimlane' },
    });
    const all = layout.relations.flatMap((r, i) => runs(r.points, i));
    const beside = all.flatMap((a) =>
      all
        .filter(
          (b) =>
            a.relation < b.relation &&
            a.vertical === b.vertical &&
            Math.abs(a.at - b.at) > 0 &&
            Math.abs(a.at - b.at) < 7 &&
            Math.min(a.to, b.to) - Math.max(a.from, b.from) > 8
        )
        .map((b) => `${a.relation} and ${b.relation} at ${a.at.toFixed(1)} and ${b.at.toFixed(1)}`)
    );
    expect(beside).toEqual([]);
  });
});
