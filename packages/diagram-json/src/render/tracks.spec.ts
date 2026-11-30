import { describe, expect, it } from 'vitest';
import { renderJsonForTest } from './harness.ts';

/**
 * Separate port tracks (#1540, D826): in every JSON fixture, no two edges that leave from
 * different rows run along one line. Parallel runs of two such edges keep at least half a track
 * pitch apart (5 px) wherever they overlap or come end to end. In `direction-tb` the four root
 * edges once shared the track at y = 244.6.
 *
 * Vite's `import.meta.glob` (Vitest runs it) reads the fixtures, so the package needs no Node types.
 */
type RawGlob = (
  pattern: string,
  options: { query: '?raw'; import: 'default'; eager: true }
) => Readonly<Record<string, string>>;

const ROOT = '../../../../e2e/diagrams/json/';
const SOURCES = (import.meta as ImportMeta & { glob: RawGlob }).glob(
  '../../../../e2e/diagrams/json/**/*.mmd',
  { query: '?raw', import: 'default', eager: true }
);
const NEAR = 5;

interface Point {
  x: number;
  y: number;
}

// Pairs of runs of two edges that read as one line: parallel, nearer than NEAR across, and
// overlapping or within NEAR of each other end to end.
function shared(a: readonly Point[], b: readonly Point[]): number {
  let found = 0;
  const runs = (p: readonly Point[]) => p.slice(1).map((q, i) => [p[i]!, q] as const);
  for (const [p, q] of runs(a))
    for (const [r, s] of runs(b)) {
      const flat = (u: Point, v: Point): boolean => Math.abs(u.y - v.y) < 1e-6;
      if (flat(p, q) !== flat(r, s)) continue;
      const [across, along] = flat(p, q) ? (['y', 'x'] as const) : (['x', 'y'] as const);
      if (Math.abs(p[across] - r[across]) >= NEAR) continue;
      const lo = Math.max(Math.min(p[along], q[along]), Math.min(r[along], s[along]));
      const hi = Math.min(Math.max(p[along], q[along]), Math.max(r[along], s[along]));
      if (hi - lo > -NEAR) found++;
    }
  return found;
}

describe('JSON edges from different rows keep separate tracks (#1540)', () => {
  it('finds the fixtures, direction-tb among them', () => {
    expect(Object.keys(SOURCES).map((p) => p.slice(ROOT.length))).toContain(
      'baseline/direction-tb.mmd'
    );
  });

  for (const [path, source] of Object.entries(SOURCES))
    it(`shares no track in ${path.slice(ROOT.length)}`, async () => {
      const { layout } = await renderJsonForTest(source);
      const edges = layout.json!.graph.edges;
      const found: string[] = [];
      edges.forEach((e, i) =>
        edges.forEach((f, j) => {
          if (j <= i) return;
          if (e.source === f.source && e.ports?.source?.offset === f.ports?.source?.offset) return;
          const n = shared(layout.edges.get(e.id)!.points, layout.edges.get(f.id)!.points);
          if (n) found.push(`${e.id} and ${f.id}`);
        })
      );
      expect(found).toEqual([]);
    });
});
