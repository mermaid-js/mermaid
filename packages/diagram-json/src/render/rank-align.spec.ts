import type { Dir, LayoutModel, LayoutModelNode } from '@mermaid-js/core/layout';
import { countCrossings, validateLayout } from '@mermaid-js/core/layout';
import { describe, expect, it } from 'vitest';
import { renderJsonForTest, type RenderedJson } from './harness.ts';

/**
 * The boxes of one rank share the side their incoming edges enter (#1539): in `LR` all boxes of
 * a rank start at the same x, in `RL` end at the same x, in `TB` start at the same y and in `BT`
 * end at the same y, as on the design canvas. Edges stay valid, never cross and never run through
 * a box. Through the package's render harness.
 */
const DIRS: readonly Dir[] = ['LR', 'RL', 'TB', 'BT'];

// Boxes of different widths and heights in one rank, and a second rank under the middle one.
const BODY = [
  '{',
  '  "name": "Apple",',
  '  "details": { "type": "Pome", "season": "Fall" },',
  '  "nutrients": { "calories": 52, "fiber": "2.4g", "vitamins": { "c": "4.6mg", "k": "2.2µg" } },',
  '  "origin": { "country": "Kazakhstan", "region": "Almaty, a long name for a region" },',
  '  "storage": { "temperature": "0-4 °C", "days": 30 }',
  '}',
].join('\n');

const render = (direction: Dir, body = BODY): Promise<RenderedJson> =>
  renderJsonForTest(`json\ndirection ${direction}\n${body}\n`);

/** The side of `n` that an edge into it enters, by the direction. */
function incoming(n: LayoutModelNode, direction: Dir): number {
  switch (direction) {
    case 'LR':
      return n.x - n.width / 2;
    case 'RL':
      return n.x + n.width / 2;
    case 'TB':
      return n.y - n.height / 2;
    case 'BT':
      return n.y + n.height / 2;
  }
}

/** The boxes of each rank, by their depth in the tree of edges. */
function ranks(r: RenderedJson): string[][] {
  const graph = r.layout.json!.graph;
  const depth = new Map<string, number>([[graph.nodes[0]!.id, 0]]);
  for (const e of graph.edges) depth.set(e.target, depth.get(e.source)! + 1);
  const out: string[][] = [];
  for (const [id, d] of depth) (out[d] ??= []).push(id);
  return out;
}

/** The edges with a straight run through a box that is neither of their ends. */
function through(r: RenderedJson): string[] {
  const { graph } = r.layout.json!;
  const model: LayoutModel = r.layout;
  const found: string[] = [];
  for (const e of graph.edges) {
    const { points } = model.edges.get(e.id)!;
    for (const [id, b] of model.nodes) {
      if (id === e.source || id === e.target) continue;
      const hit = points.some((u, i) => {
        const v = points[i + 1];
        if (!v) return false;
        return (
          Math.min(u.x, v.x) < b.x + b.width / 2 - 1 &&
          Math.max(u.x, v.x) > b.x - b.width / 2 + 1 &&
          Math.min(u.y, v.y) < b.y + b.height / 2 - 1 &&
          Math.max(u.y, v.y) > b.y - b.height / 2 + 1
        );
      });
      if (hit) found.push(`${e.id} through ${id}`);
    }
  }
  return found;
}

function expectValid(r: RenderedJson, at: string): void {
  const { graph } = r.layout.json!;
  expect(validateLayout(graph, r.layout), at).toEqual([]);
  expect(countCrossings(r.layout), at).toBe(0);
  expect(through(r), at).toEqual([]);
  for (const route of r.layout.edges.values()) {
    route.points.forEach((p, i) => {
      const q = route.points[i + 1];
      if (q) expect(Math.abs(p.x - q.x) < 1e-6 || Math.abs(p.y - q.y) < 1e-6, at).toBe(true);
    });
  }
}

describe('rank alignment (#1539)', () => {
  it.each(DIRS)('aligns the boxes of a rank on their incoming side in %s', async (dir) => {
    const r = await render(dir);
    const rank = ranks(r)[1]!;
    expect(rank).toHaveLength(4);
    const sides = rank.map((id) => incoming(r.layout.nodes.get(id)!, dir));
    for (const s of sides) expect(s).toBeCloseTo(sides[0]!, 6);
  });

  it.each(DIRS)('keeps every edge valid in %s', async (dir) => {
    expectValid(await render(dir), dir);
  });

  // Seeded documents shaped like the ports fuzz (packages/core/src/layout/layered/ports-fuzz.spec.ts):
  // about 30 boxes at most over 4 levels, keys and values of mixed lengths, some rows fanning out.
  it.each(DIRS)('aligns and keeps edges valid over %s seeded documents', async (dir) => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const r = await render(dir, document(seed));
      const at = `${dir} seed ${seed}`;
      expectValid(r, at);
      for (const rank of ranks(r)) {
        const sides = rank.map((id) => incoming(r.layout.nodes.get(id)!, dir));
        for (const s of sides) expect(Math.abs(s - sides[0]!), at).toBeLessThan(1e-6);
      }
    }
  });
});

const SEEDS = 25;

// A small deterministic generator (mulberry32).
function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function document(seed: number): string {
  const r = random(seed);
  const int = (a: number, b: number): number => a + Math.floor(r() * (b - a + 1));
  const word = (): string => 'abcdefghij'.repeat(4).slice(0, int(1, 30));
  let boxes = 1;
  const object = (depth: number): string => {
    const members = Array.from({ length: int(1, 6) }, (_, i) => {
      const key = JSON.stringify(`${word()}${i}`);
      if (depth < 4 && boxes < 30 && r() < 0.45) {
        // Some rows fan out to several boxes, as an array of objects does (#1523).
        const fan = r() < 0.3 ? int(2, 4) : 0;
        boxes += Math.max(fan, 1);
        if (fan === 0) return `${key}: ${object(depth + 1)}`;
        return `${key}: [${Array.from({ length: fan }, () => object(depth + 1)).join(', ')}]`;
      }
      return `${key}: ${r() < 0.5 ? JSON.stringify(word()) : String(int(0, 99999))}`;
    });
    return `{ ${members.join(', ')} }`;
  };
  return object(0);
}
