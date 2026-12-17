import { describe, expect, it } from 'vitest';
import { cellProfile } from '../cell-profile.ts';
import type { Dir } from '../types.ts';
import { cnode, compoundLayout, type CEdge, type CNode } from './compound.ts';
import { gridHooks } from './grid.ts';
import type { LayeredOptions } from './layered.ts';

function cedge(src: number, dst: number): CEdge {
  return {
    src,
    dst,
    minlen: 1,
    labelW: 0,
    labelH: 0,
    route: [],
    labelX: 0,
    labelY: 0,
  };
}

function makeGroup(parent: number, dir: Dir, pad: number): CNode {
  const g = cnode(0, 0, parent);
  g.isGroup = true;
  g.dir = dir;
  g.padX = pad;
  g.padTop = pad;
  g.padBottom = pad;
  return g;
}

describe('compoundLayout straightPortRoute across perpendicular group directions', () => {
  const cells = cellProfile();
  for (const [outerDir, innerDir] of [
    ['LR', 'TB'],
    ['RL', 'BT'],
    ['TB', 'LR'],
    ['BT', 'RL'],
  ] as const) {
    for (const grid of [false, true]) {
      it(`routes perpendicular ports in ${outerDir}/${innerDir} (${grid ? 'grid' : 'px'})`, () => {
        const w = grid ? 5 : 60;
        const h = grid ? 3 : 30;
        const pad = grid ? 1 : 10;
        // 0: before, 1: outer group (innerDir), 2: nested group (outerDir), 3: in1, 4: in2, 5: after
        const nodes: CNode[] = [
          cnode(w, h, -1),
          makeGroup(-1, innerDir, pad),
          makeGroup(1, outerDir, pad),
          cnode(w, h, 1),
          cnode(w, h, 2),
          cnode(w, h, -1),
        ];
        const edges: CEdge[] = [cedge(0, 3), cedge(3, 5), cedge(0, 4), cedge(4, 5), cedge(3, 4)];
        const opt: LayeredOptions = {
          nodeSep: grid ? 3 : 40,
          rankSep: grid ? 3 : 40,
          edgeSep: grid ? 2 : 16,
          portSep: grid ? 2 : 12,
          ...(grid ? { grid: gridHooks(1), metrics: cells.engine } : {}),
        };
        const total = compoundLayout(nodes, edges, outerDir, opt);
        expect(total.width).toBeGreaterThan(0);
        expect(total.height).toBeGreaterThan(0);
        for (const e of edges) {
          expect(e.route.length).toBeGreaterThanOrEqual(6);
          for (const v of e.route) expect(Number.isFinite(v)).toBe(true);
        }
      });
    }
  }
});
