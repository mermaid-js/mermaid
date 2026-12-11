import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { drawnOf, gapOf, offOutline } from './flowchart-drawn.ts';
import type { Drawn, Pt } from './flowchart-drawn.ts';
import { REPO_ROOT } from './index.ts';

// The edges of tri, flip-tri, procs and docs end on their outlines (#395, #403): drawn through
// `createMermaid().render()`, every edge end at one of them lies within 1 px of the outline the
// node draws (the topmost layer's edge of a stack, not a layer's inner edge).
const FIXTURE = join(REPO_ROOT, 'e2e/diagrams/flowchart/visual-check/triangle-and-stack-edges.mmd');
const SHAPED: ReadonlySet<string> = new Set(['t', 'f', 's', 'u']);

/** A fixture's nodes (position, outlines) and edges (line ends, arrowhead tip), as rendered. */
async function draw(path: string, flow?: string): Promise<Drawn> {
  const m = createMermaid();
  m.initialize({ deterministic: true });
  const text = readFileSync(path, 'utf8');
  // `flow` turns the fixture's flowchart the other way.
  const source = flow ? text.replace(/^flowchart \w+/m, `flowchart ${flow}`) : text;
  const { svg } = await m.render('mermaid-0', source);
  return drawnOf(svg);
}

describe('flowchart tri, flip-tri, procs and docs edge ends (#395, #403)', () => {
  it('ends every edge on the drawn outline within 1 px', async () => {
    const { nodes, edges: found } = await draw(FIXTURE);
    // The arrowhead stops short of the outline by a fixed gap: measured on a plain rectangle.
    const rectEnd = found.find((f) => !SHAPED.has(f.to))!;
    const rect = nodes.get(rectEnd.to)!;
    const gap = rect.at[0] + rect.layers[0]![0]![0] - rectEnd.tip![0];
    expect(gap).toBeGreaterThan(0);
    let checked = 0;
    for (const f of found) {
      for (const id of [f.from, f.to]) {
        const node = nodes.get(id);
        if (!node || !SHAPED.has(id)) continue;
        // The source end is the line's start; the target end is the tip, `gap` further on.
        const p: Pt = id === f.to ? [f.tip![0] + gap, f.tip![1]] : f.start;
        const local: Pt = [p[0] - node.at[0], p[1] - node.at[1]];
        const off = offOutline(node.layers, local);
        checked++;
        expect(off, `${f.from}>${f.to} at ${id}`).toBeLessThanOrEqual(1);
      }
    }
    // Every edge of the fixture touches one of the four shapes.
    expect(checked).toBe(16);
  });
});

// Edges that meet one side of a shape end at points of their own, each on the outline, and an
// arrowhead stops the theme's `arrowheadGap` short of it (#1149, #1157, #1151, #1164). The
// fixtures: #1149's, #1157's, the bolt with an edge in and out sideways (#1151), and the bolt,
// curved trapezoid, bow rect and the documents with four edges each top to bottom.
// Each with the nodes whose side is too short for the layout's `minPitch` between its ends
// (02's filled circle is 14 wide, and its 8.4 of span holds two ends 8 apart, not three), and
// the flow it is also drawn in: the bolt's arrowheads reach it from all four sides.
const SHAPE_THEMES = 'nightly-check/shape-themes';
const SPREAD_FIXTURES: [fixture: string, shared: string[], flow?: string][] = [
  ['baseline/handdrawn/default.mmd', []],
  ['baseline/shapes/bolt.mmd', []],
  ['baseline/shapes/bolt.mmd', [], 'RL'],
  [`${SHAPE_THEMES}/01-connect-all-shapes-with-each-other.mmd`, []],
  [`${SHAPE_THEMES}/02-connect-all-shapes-with-each-other.mmd`, ['n33']],
  [`${SHAPE_THEMES}/02-connect-all-shapes-with-each-other.mmd`, ['n33'], 'BT'],
  [`${SHAPE_THEMES}/03-connect-all-shapes-with-each-other.mmd`, []],
  [`${SHAPE_THEMES}/04-connect-all-shapes-with-each-other.mmd`, []],
  [`${SHAPE_THEMES}/05-connect-all-shapes-with-each-other.mmd`, []],
];

describe('flowchart edge ends on shapes (#1149, #1157, #1151)', () => {
  it.each(SPREAD_FIXTURES)(
    'ends edges apart and on the outline in %s (shared at %j, flow %s)',
    async (fixture, shared, flow) => {
      const path = join(REPO_ROOT, 'e2e/diagrams/flowchart', fixture);
      const { nodes, edges } = await draw(path, flow);
      const gap = await gapOf(path);
      const ends = new Map<string, { edge: string; p: Pt }[]>();
      const bad: string[] = [];
      for (const e of edges) {
        for (const id of [e.from, e.to]) {
          const node = nodes.get(id);
          if (!node || e.from === e.to) continue;
          let p = id === e.from ? e.start : e.end;
          if (id === e.to && e.tip) {
            // The tip, `gap` on along the line's last stretch, is on the outline.
            const [dx, dy] = [e.tip[0] - e.end[0], e.tip[1] - e.end[1]];
            const len = Math.hypot(dx, dy);
            p = [e.tip[0] + (gap * dx) / len, e.tip[1] + (gap * dy) / len];
          }
          const local: Pt = [p[0] - node.at[0], p[1] - node.at[1]];
          const off = offOutline(node.layers, local);
          if (off > 1) bad.push(`${e.from}>${e.to} at ${id}: ${off.toFixed(2)} px off the outline`);
          const list = ends.get(id) ?? [];
          list.push({ edge: `${e.from}>${e.to}`, p });
          ends.set(id, list);
        }
      }
      for (const [id, list] of ends)
        for (let i = shared.includes(id) ? list.length : 0; i < list.length; i++)
          for (let j = i + 1; j < list.length; j++) {
            const [a, b] = [list[i]!, list[j]!];
            if (Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) < 1)
              bad.push(`${a.edge} and ${b.edge} share an end at ${id}`);
          }
      expect(bad).toEqual([]);
    }
  );
});
