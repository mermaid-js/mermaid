import { beforeAll, describe, expect, it } from 'vitest';
import type { Theme } from '@mermaid-js/core/theme';
import { layoutEventModel, parseEventModel } from '@mermaid-js/diagram-eventmodeling';
import {
  eventModelLayoutViolations,
  eventModelTestContext,
  eventModelTestTheme,
} from '@mermaid-js/diagram-eventmodeling/testing';
import type { CorpusItem } from '../types.ts';
import { eventModelingCorpus } from './corpus.ts';

/**
 * #1426 prototype (not for merge): the event modeling layout invariants on `layout: swimlane`,
 * over every e2e fixture and v12 spec string, with the table measurer. It pins which rules the
 * swimlane engine breaks, as the evidence `v13/docs/research/eventmodeling-layout.md` cites, so
 * a change to the prototype shows here. Also counted: D743's distinct points where relations
 * leave a box, which no invariant checks.
 */

/** A violation message without its numbers, ids and quoted names: the rule it breaks. */
const ruleOf = (message: string): string =>
  message
    .replace(/relation:\S+/g, 'R')
    .replace(/-?\d+(\.\d+)?/g, 'N')
    .replace(/\(N, N, N × N\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Relations other than self loops that leave one box from the same point (D743). */
function sharedStarts(
  points: readonly { source: number; target: number; first: string }[]
): number {
  const seen = new Map<string, number>();
  for (const p of points)
    if (p.source !== p.target)
      seen.set(`${p.source} ${p.first}`, (seen.get(`${p.source} ${p.first}`) ?? 0) + 1);
  return [...seen.values()].filter((n) => n > 1).length;
}

let theme: Theme;
let corpus: CorpusItem[];
beforeAll(async () => {
  theme = await eventModelTestTheme();
  // Every diagram is laid out with `layout: swimlane` here, so the `layout-swimlane/` fixtures,
  // copies of others with that config, are left out: they would count their originals twice.
  corpus = (await eventModelingCorpus()).filter(
    (i) => !i.id.includes('/layout-swimlane/') && parseEventModel(i.source).model.frames.length > 0
  );
});

describe('event modeling with layout: swimlane (#1426 prototype)', () => {
  it('breaks only these invariants over the corpus', () => {
    const rules: Record<string, number> = {};
    const failing = new Set<string>();
    let shared = 0;
    for (const item of corpus) {
      const { model } = parseEventModel(item.source);
      const base = eventModelTestContext(theme, {});
      const layout = layoutEventModel(model, {
        ...base,
        config: { ...base.config, layout: 'swimlane' },
      });
      for (const message of eventModelLayoutViolations(model, layout)) {
        failing.add(item.id);
        const rule = ruleOf(message);
        rules[rule] = (rules[rule] ?? 0) + 1;
      }
      shared += sharedStarts(
        layout.relations.map((r) => ({
          source: r.source,
          target: r.target,
          first: `${r.points[0]!.x.toFixed(1)} ${r.points[0]!.y.toFixed(1)}`,
        }))
      );
    }
    expect({ diagrams: corpus.length, failing: failing.size, shared, rules }).toEqual({
      diagrams: 74,
      failing: 67,
      shared: 0,
      rules: {
        // Frames of different lanes share a column (the adapter's `frameLayers`), so x order
        // follows frame order only loosely: the invariant asks for strictly increasing x.
        'box N is not right of box N': 170,
        'relation R loop has a leg shorter than twice its head': 6,
        'box N is outside its lane': 3,
        'relations R and R share a run': 1,
        "relation R starts off its source's edge": 1,
        "relation R ends off its target's edge": 1,
      },
    });
  }, 120_000);
});
