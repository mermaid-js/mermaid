import type { LayoutModel, LayoutModelEdge, Point } from '@mermaid-js/core/layout';
import { describe, expect, it } from 'vitest';
import { routeAliases } from './alias-route.ts';
import type { AliasEdgeSpec } from './alias-route.ts';

const boxAt = (x0: number, y0: number, w: number, h: number) => ({
  x: x0 + w / 2,
  y: y0 + h / 2,
  width: w,
  height: h,
});

function hasSelfCrossing(pts: readonly Point[]): boolean {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    for (let j = i + 2; j + 1 < pts.length; j++) {
      const c = pts[j]!;
      const d = pts[j + 1]!;
      const ox =
        Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) <=
        Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) + 1e-6;
      const oy =
        Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)) <=
        Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) + 1e-6;
      if (ox && oy) return true;
    }
  }
  return false;
}

function hitsOtherBoxes(
  pts: readonly Point[],
  model: LayoutModel,
  srcId: string,
  tgtId: string
): boolean {
  for (let i = 0; i + 1 < pts.length; i++) {
    const u = pts[i]!;
    const v = pts[i + 1]!;
    for (const [id, n] of model.nodes) {
      const endTouch = (i === 0 && id === srcId) || (i + 1 === pts.length - 1 && id === tgtId);
      const pad = endTouch ? -0.5 : 0.5;
      if (
        Math.min(u.x, v.x) < n.x + n.width / 2 + pad &&
        Math.max(u.x, v.x) > n.x - n.width / 2 - pad &&
        Math.min(u.y, v.y) < n.y + n.height / 2 + pad &&
        Math.max(u.y, v.y) > n.y - n.height / 2 - pad
      ) {
        return true;
      }
    }
  }
  return false;
}

describe('routeAliases invariants (#1632)', () => {
  it('preserves an already-valid 2-point straight route connecting source and target ports', () => {
    // Near box `wall` sits 1px above y=40 (y=19..39). `isValidExisting` sees it clear (pad=0.5),
    // whereas `dijkstraPath` uses pad=2 and would detour if `isValidExisting` wrongly rejected
    // the 2-point straight route on target touch.
    const straight = [
      { x: 100, y: 41, axis: 'h' as const },
      { x: 180, y: 41, axis: 'h' as const },
    ];
    const model: LayoutModel = {
      width: 300,
      height: 120,
      direction: 'LR',
      nodes: new Map([
        ['a', boxAt(20, 21, 80, 40)],
        ['b', boxAt(180, 21, 80, 40)],
        ['wall', boxAt(120, 20, 40, 20)],
      ]),
      edges: new Map([
        ['alias:a.r:b', { points: straight, ports: { source: 'right', target: 'left' } }],
      ]),
      groups: new Map(),
    };
    const spec: AliasEdgeSpec = {
      id: 'alias:a.r:b',
      source: 'a',
      target: 'b',
      sourceOffset: 20,
      targetSide: 'left',
      targetOffset: 20,
      rowTargets: ['b'],
      singleTargetOfBox: true,
    };
    const out = routeAliases(model, [spec], 20);
    expect(out.edges.get('alias:a.r:b')!.points).toEqual(straight);
  });

  it('clamps safeStub to 2px when another box is within 3px ahead of a port', () => {
    // Source right port sits at x=100; `tgt` is to the right so facing side is `right`;
    // `blocker` sits 3px ahead at x=103 (d=3 => limit=0). Clamping to 2px keeps stub outside.
    const model: LayoutModel = {
      width: 340,
      height: 180,
      direction: 'LR',
      nodes: new Map([
        ['src', boxAt(40, 100, 60, 40)],
        ['blocker', boxAt(103, 90, 80, 60)],
        ['tgt', boxAt(240, 40, 60, 40)],
      ]),
      edges: new Map(),
      groups: new Map(),
    };
    const spec: AliasEdgeSpec = {
      id: 'alias:src.r:tgt',
      source: 'src',
      target: 'tgt',
      sourceOffset: 20,
      targetSide: 'left',
      targetOffset: 20,
      rowTargets: ['tgt'],
      singleTargetOfBox: true,
    };
    const out = routeAliases(model, [spec], 20);
    const pts = out.edges.get('alias:src.r:tgt')!.points;
    expect(hitsOtherBoxes(pts, out, 'src', 'tgt')).toBe(false);
    expect(hasSelfCrossing(pts)).toBe(false);
  });

  it('avoids self-crossings on 7 dense parallel back-edges in LR and RL with a tree edge', () => {
    for (const direction of ['LR', 'RL'] as const) {
      const tgtX = direction === 'LR' ? 40 : 280;
      const srcX = direction === 'LR' ? 240 : 80;
      const nodes = new Map([
        ['tgt', boxAt(tgtX, 40, 80, 60)],
        ['src', boxAt(srcX, 40, 100, 180)],
      ]);
      const treeFrom = {
        ...(direction === 'LR' ? { x: 120, y: 70 } : { x: 280, y: 70 }),
        axis: 'h' as const,
      };
      const treeTo = {
        ...(direction === 'LR' ? { x: 240, y: 70 } : { x: 180, y: 70 }),
        axis: 'h' as const,
      };
      const edges = new Map<string, LayoutModelEdge>([
        [
          'tree:tgt->src',
          {
            points: [treeFrom, treeTo],
            ports: {
              source: direction === 'LR' ? 'right' : 'left',
              target: direction === 'LR' ? 'left' : 'right',
            },
          },
        ],
      ]);
      const specs: AliasEdgeSpec[] = Array.from({ length: 7 }, (_, i) => ({
        id: `alias:src.r${i}:tgt`,
        source: 'src',
        target: 'tgt',
        sourceOffset: 20 + i * 20,
        targetSide: direction === 'LR' ? 'left' : 'right',
        targetOffset: 20,
        rowTargets: ['tgt'],
        singleTargetOfBox: false,
      }));
      const out = routeAliases(
        { width: 420, height: 280, direction, nodes, edges, groups: new Map() },
        specs,
        20
      );
      for (const s of specs) {
        const pts = out.edges.get(s.id)!.points;
        expect(hasSelfCrossing(pts), `${direction} ${s.id} self-crossing`).toBe(false);
        expect(hitsOtherBoxes(pts, out, s.source, s.target), `${direction} ${s.id} hits box`).toBe(
          false
        );
      }
    }
  });

  it('never reuses a solid tree edge target port or shares a lane with a solid edge (#1626)', () => {
    // Replicates `aliases.mmd`: `layered` routed `alias:web.config:defaults` on the exact same
    // vertical track x=643 and target port y=76 as solid `edge:defaults`.
    const model: LayoutModel = {
      width: 820,
      height: 260,
      direction: 'LR',
      nodes: new Map([
        ['$', boxAt(10, 10, 143, 100)],
        ['web', boxAt(460, 110, 143, 100)],
        ['defaults', boxAt(683, 58, 120, 68)],
      ]),
      edges: new Map<string, LayoutModelEdge>([
        [
          'edge:defaults',
          {
            points: [
              { x: 153, y: 24, axis: 'h' },
              { x: 643, y: 24, axis: 'h' },
              { x: 643, y: 76, axis: 'v' },
              { x: 683, y: 76, axis: 'h' },
            ],
            ports: { source: 'right', target: 'left' },
          },
        ],
        [
          'alias:web.config:defaults',
          {
            points: [
              { x: 603, y: 175, axis: 'h' },
              { x: 643, y: 175, axis: 'h' },
              { x: 643, y: 76, axis: 'v' },
              { x: 683, y: 76, axis: 'h' },
            ],
            ports: { source: 'right', target: 'left' },
          },
        ],
      ]),
      groups: new Map(),
    };
    const spec: AliasEdgeSpec = {
      id: 'alias:web.config:defaults',
      source: 'web',
      target: 'defaults',
      sourceOffset: 65,
      targetSide: 'left',
      targetOffset: 18,
      rowTargets: ['defaults'],
      singleTargetOfBox: true,
    };
    const out = routeAliases(model, [spec], 20);
    const solid = out.edges.get('edge:defaults')!.points;
    const alias = out.edges.get('alias:web.config:defaults')!.points;
    const tgtBox = out.nodes.get('defaults')!;

    expect(hitsOtherBoxes(alias, out, spec.source, spec.target)).toBe(false);
    expect(hasSelfCrossing(alias)).toBe(false);
    // Distinct target port on `defaults` left side (not at solid port y).
    expect(alias.at(-1)!.x).toBeCloseTo(tgtBox.x - tgtBox.width / 2, 4);
    expect(alias.at(-1)!.y).toBeGreaterThan(tgtBox.y - tgtBox.height / 2);
    expect(alias.at(-1)!.y).toBeLessThan(tgtBox.y + tgtBox.height / 2);
    expect(Math.abs(alias.at(-1)!.y - solid.at(-1)!.y)).toBeGreaterThanOrEqual(3);

    // Zero collinear overlapping segments (< 3px perpendicular distance with overlapping span).
    for (let i = 0; i + 1 < alias.length; i++) {
      const a = alias[i]!;
      const b = alias[i + 1]!;
      const aFlat = Math.abs(a.y - b.y) < 1e-4;
      for (let j = 0; j + 1 < solid.length; j++) {
        const c = solid[j]!;
        const d = solid[j + 1]!;
        const sFlat = Math.abs(c.y - d.y) < 1e-4;
        if (aFlat !== sFlat) continue;
        const perp = aFlat ? Math.abs(a.y - c.y) : Math.abs(a.x - c.x);
        if (perp >= 3) continue;
        const overlap = aFlat
          ? Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) -
            Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x))
          : Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) -
            Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y));
        expect(overlap, `collinear overlap seg ${i} vs solid ${j}`).toBeLessThanOrEqual(1e-4);
      }
    }
  });
});
