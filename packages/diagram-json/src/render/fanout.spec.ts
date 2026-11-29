import type { Dir } from '@mermaid-js/core/layout';
import { describe, expect, it } from 'vitest';
import { renderJsonForTest, type RenderedJson } from './harness.ts';

/**
 * One side per fan-out row (#1541, D807): all the edges that leave one row's port, such as an
 * array of objects fanning out to its items, leave by one side of the box, and the row draws one
 * dot, in every direction. Routes stay square to 0.01 px. Through the package's render harness.
 */
const DIRS: readonly Dir[] = ['LR', 'RL', 'TB', 'BT'];

const FRUITS = [
  '{',
  '  "fruits": [',
  '    { "name": "Apple", "color": "#FF0000" },',
  '    { "name": "Banana", "color": "#FFFF00" },',
  '    { "name": "Orange", "color": "#FFA500" }',
  '  ],',
  '  "owner": { "name": "Ann" }',
  '}',
].join('\n');

const render = (direction: Dir, body: string): Promise<RenderedJson> =>
  renderJsonForTest(`json\ndirection ${direction}\n${body}\n`);

/** The rows whose edges leave by more than one side. */
function split(r: RenderedJson): string[] {
  const sides = new Map<string, Set<string>>();
  for (const e of r.layout.json!.graph.edges) {
    const key = `${e.source}@${e.ports?.source?.offset}`;
    sides.set(key, (sides.get(key) ?? new Set()).add(r.layout.edges.get(e.id)!.ports.source));
  }
  return [...sides].filter(([, s]) => s.size > 1).map(([key]) => key);
}

/** How many rows have a box of their own to reach, and how many dots the SVG draws. */
function dots(r: RenderedJson): { rows: number; dots: number; most: number } {
  const rows = r.layout.json!.boxes.reduce(
    (n, b) => n + b.rows.filter((v) => v.row.children?.some((id) => r.layout.nodes.has(id))).length,
    0
  );
  const perRow = [...r.svg.matchAll(/<g class="json-row"((?:(?!<g class="json-row")[\s\S])*)/g)];
  const counts = perRow.map((m) => (m[1]!.match(/class="json-port"/g) ?? []).length);
  return { rows, dots: counts.reduce((a, b) => a + b, 0), most: Math.max(0, ...counts) };
}

/** The runs off square by more than 0.01 px. */
function offSquare(r: RenderedJson): string[] {
  const found: string[] = [];
  for (const [id, { points }] of r.layout.edges)
    points.forEach((p, i) => {
      const q = points[i + 1];
      if (q && Math.abs(p.x - q.x) > 0.01 && Math.abs(p.y - q.y) > 0.01)
        found.push(`${id} ${p.x},${p.y} ${q.x},${q.y}`);
    });
  return found;
}

function expectOneSide(r: RenderedJson, at: string): void {
  expect(split(r), at).toEqual([]);
  const d = dots(r);
  expect(d.dots, at).toBe(d.rows);
  expect(d.most, at).toBeLessThanOrEqual(1);
  expect(offSquare(r), at).toEqual([]);
}

describe('one side per fan-out row (#1541)', () => {
  it.each(DIRS)('leaves an array of objects by one side, with one dot, in %s', async (dir) => {
    const r = await render(dir, FRUITS);
    const fan = r.layout.json!.graph.edges.filter((e) => e.target.startsWith('fruits['));
    expect(fan).toHaveLength(3);
    expect(new Set(fan.map((e) => r.layout.edges.get(e.id)!.ports.source)).size).toBe(1);
    expectOneSide(r, dir);
  });

  it.each(DIRS)('keeps one side per row over seeded documents in %s', async (dir) => {
    for (let seed = 1; seed <= 40; seed++)
      expectOneSide(await render(dir, document(seed)), `seed ${seed}`);
  });

  // The documents of the #1539 review whose routes ran 0.2–0.5 px off square.
  it.each([
    ['LR', 227],
    ['RL', 227],
    ['TB', 14],
    ['TB', 40],
    ['TB', 49],
    ['TB', 135],
    ['TB', 276],
  ] as const)('keeps every run square in %s seed %i of the #1539 documents', async (dir, seed) => {
    expect(offSquare(await render(dir, review(seed)))).toEqual([]);
  });
});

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

// Documents with many arrays of objects: about 30 boxes at most, over 4 levels.
function document(seed: number): string {
  const r = random(seed);
  const int = (a: number, b: number): number => a + Math.floor(r() * (b - a + 1));
  const word = (): string => 'abcdefghij'.repeat(4).slice(0, int(1, 30));
  let boxes = 1;
  const object = (depth: number): string => {
    const members = Array.from({ length: int(1, 6) }, (_, i) => {
      const key = JSON.stringify(`${word()}${i}`);
      if (depth < 4 && boxes < 30 && r() < 0.5) {
        const fan = r() < 0.6 ? int(2, 5) : 0;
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

// The #1539 review's generator: scalar, mixed and top-level arrays, long values, big fans.
function review(seed: number): string {
  const r = random(seed * 7919);
  const int = (a: number, b: number): number => a + Math.floor(r() * (b - a + 1));
  const word = (max = 30): string => 'abcdefghij klmno'.repeat(6).slice(0, int(1, max));
  let boxes = 1;
  const scalar = (): string =>
    r() < 0.5
      ? JSON.stringify(word(r() < 0.15 ? 90 : 30))
      : r() < 0.5
        ? String(int(0, 99999))
        : 'null';
  const value = (depth: number): string => {
    if (depth < 5 && boxes < 45 && r() < 0.45) {
      const k = r();
      if (k < 0.3) {
        const fan = int(2, 7);
        boxes += fan;
        return `[${Array.from({ length: fan }, () => object(depth + 1)).join(', ')}]`;
      }
      if (k < 0.45) {
        boxes += 1;
        const items = Array.from({ length: int(1, 5) }, () =>
          r() < 0.4 ? object(depth + 1) : scalar()
        );
        return `[${items.join(', ')}]`;
      }
      if (k < 0.5) return r() < 0.5 ? '{}' : '[]';
      boxes += 1;
      return object(depth + 1);
    }
    return scalar();
  };
  const object = (depth: number): string => {
    const members = Array.from(
      { length: int(1, 8) },
      (_, i) => `${JSON.stringify(`${word(18)}${i}`)}: ${value(depth)}`
    );
    return `{ ${members.join(', ')} }`;
  };
  if (seed % 9 === 0) return `[${Array.from({ length: int(2, 5) }, () => value(1)).join(', ')}]`;
  return object(0);
}
