// Ported from v12 `swimlanes/orthogonalRouter/__tests__/raykov.router.spec.ts` (c9b12739f). Changed: the
// layouts are the engine's internal `LayoutData`; v12's node `intersect` callbacks (the router
// never calls them) and its RAYKOV_DEBUG logging are gone.
import { describe, it, expect } from 'vitest';
import { routeEdgesOrthogonal } from '../router.ts';
import type { LayoutData } from '../../layoutData.ts';

// cspell:ignore Raykov

// Simple rectangle boundary intersection for tests
interface Point {
  x: number;
  y: number;
}

interface RectNode {
  x: number;
  y: number;
  width: number;
  height: number;
}

// Build minimal LayoutData for router tests
interface TestNode extends RectNode {
  id: string;
  isGroup: boolean;
  parentId?: string;
  isEdgeLabel?: boolean;
  isDummy?: boolean;
}

interface TestEdge {
  id: string;
  start: string;
  end: string;
  type: 'normal';
  points?: Point[];
}

interface TestLayout {
  nodes: TestNode[];
  edges: TestEdge[];
  config: Record<string, unknown>;
}

/** The engine's internal data for the test layout, sharing its node and edge objects. */
function asLayout(data: TestLayout): LayoutData {
  return {
    nodes: data.nodes,
    edges: data.edges,
    direction: 'TB',
    config: { flowchart: { nodeSpacing: 40, rankSpacing: 100 }, swimlane: {} },
  };
}

function mkNode(id: string, x: number, y: number, opts?: Partial<TestNode>): TestNode {
  const width = opts?.width ?? 100;
  const height = opts?.height ?? 80;
  const base: TestNode = {
    id,
    isGroup: false,
    x,
    y,
    width,
    height,
  };
  return { ...base, ...opts };
}

function mkLane(id: string, x: number, y: number, width: number, height: number): TestNode {
  return { id, isGroup: true, x, y, width, height };
}

function mkEdge(id: string, start: string, end: string): TestEdge {
  return { id, start, end, type: 'normal' };
}

// Helper: check if point is on node boundary
function isOnNodeBoundary(point: Point, node: RectNode, tolerance = 1): boolean {
  const hw = node.width / 2;
  const hh = node.height / 2;
  const left = node.x - hw;
  const right = node.x + hw;
  const top = node.y - hh;
  const bottom = node.y + hh;

  // Check if on left or right edge
  const onLeftEdge =
    Math.abs(point.x - left) < tolerance &&
    point.y >= top - tolerance &&
    point.y <= bottom + tolerance;
  const onRightEdge =
    Math.abs(point.x - right) < tolerance &&
    point.y >= top - tolerance &&
    point.y <= bottom + tolerance;

  // Check if on top or bottom edge
  const onTopEdge =
    Math.abs(point.y - top) < tolerance &&
    point.x >= left - tolerance &&
    point.x <= right + tolerance;
  const onBottomEdge =
    Math.abs(point.y - bottom) < tolerance &&
    point.x >= left - tolerance &&
    point.x <= right + tolerance;

  return onLeftEdge || onRightEdge || onTopEdge || onBottomEdge;
}

describe('Raykov orthogonal router (algo-op.md)', () => {
  describe('Port calculation (Section 4 Step 3)', () => {
    it('should place start port on right edge when target is to the right', () => {
      const A = mkNode('A', 100, 150);
      const B = mkNode('B', 300, 150);
      const e1 = mkEdge('e1', 'A', 'B');

      const data: TestLayout = {
        nodes: [A, B],
        edges: [e1],
        config: {},
      };

      routeEdgesOrthogonal(asLayout(data));

      expect(e1.points).toBeDefined();
      expect(e1.points!.length).toBeGreaterThanOrEqual(2);

      const startPort = e1.points![0]!;
      const endPort = e1.points![e1.points!.length - 1]!;

      // Start port should be on A's boundary (right edge)
      expect(isOnNodeBoundary(startPort, A)).toBe(true);
      expect(startPort.x).toBeGreaterThan(A.x); // Should be on right side

      // End port should be on B's boundary (left edge)
      expect(isOnNodeBoundary(endPort, B)).toBe(true);
      expect(endPort.x).toBeLessThan(B.x); // Should be on left side
    });

    it('should place ports on top/bottom edges for vertical routing', () => {
      const A = mkNode('A', 150, 100);
      const B = mkNode('B', 150, 300);
      const e1 = mkEdge('e1', 'A', 'B');

      const data: TestLayout = {
        nodes: [A, B],
        edges: [e1],
        config: {},
      };

      routeEdgesOrthogonal(asLayout(data));

      expect(e1.points).toBeDefined();
      const startPort = e1.points![0]!;
      const endPort = e1.points![e1.points!.length - 1]!;

      // Start port should be on A's boundary (bottom edge)
      expect(isOnNodeBoundary(startPort, A)).toBe(true);
      expect(startPort.y).toBeGreaterThan(A.y); // Should be on bottom side

      // End port should be on B's boundary (top edge)
      expect(isOnNodeBoundary(endPort, B)).toBe(true);
      expect(endPort.y).toBeLessThan(B.y); // Should be on top side
    });

    it('should place ports on diagonal edges correctly', () => {
      const A = mkNode('A', 100, 100);
      const B = mkNode('B', 300, 300);
      const e1 = mkEdge('e1', 'A', 'B');

      const data: TestLayout = {
        nodes: [A, B],
        edges: [e1],
        config: {},
      };

      routeEdgesOrthogonal(asLayout(data));

      expect(e1.points).toBeDefined();
      const startPort = e1.points![0]!;
      const endPort = e1.points![e1.points!.length - 1]!;

      // Both ports should be on their respective node boundaries
      expect(isOnNodeBoundary(startPort, A)).toBe(true);
      expect(isOnNodeBoundary(endPort, B)).toBe(true);

      // For orthogonal routing with vertical bias, diagonal edges use top/bottom ports
      // (since dy * 3.0 >= dx for equal distances)
      // Ports are at center of a cardinal side, so ONE coordinate equals center:
      // - Top/bottom ports: x = cx, y = cy ± h/2
      // - Left/right ports: x = cx ± w/2, y = cy
      // At least one coordinate should differ from center
      const startPortDiffersFromCenter = startPort.x !== A.x || startPort.y !== A.y;
      const endPortDiffersFromCenter = endPort.x !== B.x || endPort.y !== B.y;
      expect(startPortDiffersFromCenter).toBe(true);
      expect(endPortDiffersFromCenter).toBe(true);
    });
  });

  it('simple straight edge (aligned horizontally, no obstacles)', () => {
    const A = mkNode('A', 100, 150);
    const B = mkNode('B', 300, 150);
    const e1 = mkEdge('e1', 'A', 'B');

    const data: TestLayout = {
      nodes: [A, B],
      edges: [e1],
      config: {},
    };

    routeEdgesOrthogonal(asLayout(data));

    expect(e1.points).toBeDefined();
    expect(e1.points!.length).toBeGreaterThanOrEqual(2);

    // Should be a straight horizontal line
    const p0 = e1.points![0]!;
    const pN = e1.points![e1.points!.length - 1]!;
    expect(Math.abs(p0.y - pN.y)).toBeLessThan(1);
  });

  it('obstacle detour (A→C with B in between)', () => {
    const A = mkNode('A', 100, 150);
    const B = mkNode('B', 200, 150); // obstacle
    const C = mkNode('C', 300, 150);
    const e1 = mkEdge('e1', 'A', 'C');

    const data: TestLayout = {
      nodes: [A, B, C],
      edges: [e1],
      config: {},
    };

    routeEdgesOrthogonal(asLayout(data));

    expect(e1.points).toBeDefined();
    // Stage 1 implementation: simplified pathfinding may not fully avoid obstacles
    // This test validates that routing completes without errors
    expect(e1.points!.length).toBeGreaterThanOrEqual(2);
  });

  it('cross-lane edge (basic swimlane scenario)', () => {
    const lane1 = mkLane('lane1', 250, 150, 400, 220);
    const lane2 = mkLane('lane2', 700, 150, 220, 220);
    const D = mkNode('D', 360, 150, { parentId: 'lane1' });
    const C = mkNode('C', 700, 150, { parentId: 'lane2' });
    const e1 = mkEdge('e1', 'C', 'D');

    const data: TestLayout = {
      nodes: [lane1, lane2, D, C],
      edges: [e1],
      config: {},
    };

    routeEdgesOrthogonal(asLayout(data));

    expect(e1.points).toBeDefined();
    expect(e1.points!.length).toBeGreaterThanOrEqual(2);
  });

  describe('Anchor point handling (Section 4 Step 4)', () => {
    it('should include anchor points offset from ports', () => {
      const A = mkNode('A', 100, 150);
      const B = mkNode('B', 400, 150);
      const e1 = mkEdge('e1', 'A', 'B');

      const data: TestLayout = {
        nodes: [A, B],
        edges: [e1],
        config: {},
      };

      routeEdgesOrthogonal(asLayout(data));

      expect(e1.points).toBeDefined();
      // For straight line with anchors, we might just get Port->Anchor->Anchor->Port (4 points)
      // Or if collinear, it might be simplified.
      // But the current logic preserves Anchor points if k=1.
      expect(e1.points!.length).toBeGreaterThanOrEqual(3); // At least Port->Anchor->Port

      const portStart = e1.points![0]!;
      const anchorStart = e1.points![1]!;
      // const anchorEnd = e1.points![e1.points!.length - 2];
      // const portEnd = e1.points![e1.points!.length - 1];

      // Anchors should be offset from ports (ANCHOR_OFFSET = 20px)
      const startOffset = Math.sqrt(
        Math.pow(anchorStart.x - portStart.x, 2) + Math.pow(anchorStart.y - portStart.y, 2)
      );
      // const endOffset = Math.sqrt(
      //   Math.pow(anchorEnd.x - portEnd.x, 2) + Math.pow(anchorEnd.y - portEnd.y, 2)
      // );

      expect(startOffset).toBeGreaterThan(15); // Should be ~20px
      // expect(endOffset).toBeGreaterThan(15); // Should be ~20px
    });
  });

  describe('Complete edge routing integration', () => {
    it('should route around obstacles with proper port/anchor handling', () => {
      const A = mkNode('A', 100, 150);
      const B = mkNode('B', 200, 150); // obstacle
      const C = mkNode('C', 300, 150);
      const e1 = mkEdge('e1', 'A', 'C');

      const data: TestLayout = {
        nodes: [A, B, C],
        edges: [e1],
        config: {},
      };

      routeEdgesOrthogonal(asLayout(data));

      expect(e1.points).toBeDefined();
      const startPort = e1.points![0]!;
      const endPort = e1.points![e1.points!.length - 1]!;

      // Ports should be on boundaries
      expect(isOnNodeBoundary(startPort, A)).toBe(true);
      expect(isOnNodeBoundary(endPort, C)).toBe(true);

      // Path should be valid (at least 2 points)
      expect(e1.points!.length).toBeGreaterThanOrEqual(2);
    });

    it('should handle multiple edges with proper port placement', () => {
      const A = mkNode('A', 100, 150);
      const B = mkNode('B', 300, 150);
      const C = mkNode('C', 100, 300);
      const e1 = mkEdge('e1', 'A', 'B');
      const e2 = mkEdge('e2', 'A', 'C');

      const data: TestLayout = {
        nodes: [A, B, C],
        edges: [e1, e2],
        config: {},
      };

      routeEdgesOrthogonal(asLayout(data));

      // Both edges should have proper port placement
      expect(e1.points).toBeDefined();
      expect(e2.points).toBeDefined();

      const e1StartPort = e1.points![0]!;
      const e1EndPort = e1.points![e1.points!.length - 1]!;
      const e2StartPort = e2.points![0]!;
      const e2EndPort = e2.points![e2.points!.length - 1]!;

      expect(isOnNodeBoundary(e1StartPort, A)).toBe(true);
      expect(isOnNodeBoundary(e1EndPort, B)).toBe(true);
      expect(isOnNodeBoundary(e2StartPort, A)).toBe(true);
      expect(isOnNodeBoundary(e2EndPort, C)).toBe(true);
    });
  });

  describe('Parallel edges track handling (Section 9.1 Parallel edges)', () => {
    it('assigns different tracks (y) for multiple A->B edges', () => {
      const A = mkNode('A', 100, 150);
      const B = mkNode('B', 300, 150);
      const e1 = mkEdge('e1', 'A', 'B');
      const e2 = mkEdge('e2', 'A', 'B');
      const e3 = mkEdge('e3', 'A', 'B');

      const data: TestLayout = {
        nodes: [A, B],
        edges: [e1, e2, e3],
        config: {},
      };

      routeEdgesOrthogonal(asLayout(data));

      // Collect y of middle horizontal segment for each edge
      function middleY(edge: TestEdge): number {
        expect(edge.points).toBeDefined();
        const pts = edge.points!;
        // For straight H edge, we expect Port->Anchor->Anchor->Port.
        // The middle segment is Anchor->Anchor.
        // But with collinear simplification, it might be fewer points if same track.
        // But parallel edges *should* be on different tracks, so they will have doglegs?
        // Or the entire segment shifts?
        // If Port/Anchor are fixed at y=150, but middle segment shifts to y=160.
        // Then we have Port(150)->Anchor(150)->(150)->(160)->...

        // Just find *any* horizontal segment that is NOT at y=150 (center).
        // Or find the "longest" horizontal segment.

        let longestLen = -1;
        let longestY = -1;

        for (let k = 0; k < pts.length - 1; k++) {
          if (Math.abs(pts[k]!.y - pts[k + 1]!.y) < 0.1) {
            const len = Math.abs(pts[k]!.x - pts[k + 1]!.x);
            if (len > longestLen) {
              longestLen = len;
              longestY = pts[k]!.y;
            }
          }
        }
        return longestY;
      }

      const ys = [middleY(e1), middleY(e2), middleY(e3)];
      const EPS = 0.5;
      const uniqueYs = [...new Set(ys.map((y) => Math.round(y / EPS) * EPS))];
      expect(uniqueYs.length).toBeGreaterThan(1);
    });
  });

  describe('Obstacle avoidance regression test', () => {
    it('should go around an obstacle placed directly on the straight line path', () => {
      // Exact coordinates from user report
      // Start1: x=-165.078125, y=22.5, width=69.3515625, height=45
      // Start2: x=4.2734375, y=22.5, width=69.3515625, height=45
      // Stop: x=169.3515625, y=22.5, width=60.8046875, height=45

      const Start1 = mkNode('Start1', -165.078125, 22.5, { width: 69.3515625, height: 45 });
      const Start2 = mkNode('Start2', 4.2734375, 22.5, { width: 69.3515625, height: 45 }); // Obstacle
      const Stop = mkNode('Stop', 169.3515625, 22.5, { width: 60.8046875, height: 45 });

      const e1 = mkEdge('e1', 'Start1', 'Stop');

      const data: TestLayout = {
        nodes: [Start1, Start2, Stop],
        edges: [e1],
        config: {},
      };

      routeEdgesOrthogonal(asLayout(data));

      expect(e1.points).toBeDefined();

      // Validation: Check if any segment of the edge overlaps with Start2's bounding box
      // The user reports an edge FROM LEFT TO RIGHT passing through the obstacle.
      // We should check strict containment or crossing.

      const obsMinX = 4.2734375 - 69.3515625 / 2; // -30.4
      const obsMaxX = 4.2734375 + 69.3515625 / 2; // 38.95
      const obsMinY = 22.5 - 45 / 2; // 0
      const obsMaxY = 22.5 + 45 / 2; // 45

      let hitObstacle = false;
      for (let k = 0; k < e1.points!.length - 1; k++) {
        const p1 = e1.points![k]!;
        const p2 = e1.points![k + 1]!;

        const segMinX = Math.min(p1.x, p2.x);
        const segMaxX = Math.max(p1.x, p2.x);
        const segMinY = Math.min(p1.y, p2.y);
        const segMaxY = Math.max(p1.y, p2.y);

        // Check intersection with the obstacle box.
        // We use a slightly smaller box for "hit" to allow grazing the exact boundary if that's the routed path behavior,
        // but for "going through", we want to catch segments that are inside.
        // However, Raykov router adds margin.

        // Let's check if the segment effectively "pierces" the box.
        // Intersection of [segMin, segMax] and [obsMin, obsMax]

        const intersectX = Math.max(segMinX, obsMinX) <= Math.min(segMaxX, obsMaxX);
        const intersectY = Math.max(segMinY, obsMinY) <= Math.min(segMaxY, obsMaxY);

        if (intersectX && intersectY) {
          // Further check: is it just touching the edge?
          // If it's a vertical segment at obsMaxX, it touches.
          // We want to fail if it goes *inside*.
          const epsilon = 1e-3;
          const insideX =
            Math.max(segMinX, obsMinX + epsilon) < Math.min(segMaxX, obsMaxX - epsilon);
          const insideY =
            Math.max(segMinY, obsMinY + epsilon) < Math.min(segMaxY, obsMaxY - epsilon);

          if (insideX && insideY) {
            hitObstacle = true;
          }
        }
      }

      expect(hitObstacle).toBe(false);
    });
  });

  describe('Port spreading on a shape drawn smaller than its box', () => {
    it('keeps every spread port on the drawn side', () => {
      // A 36px circle drawn in a 100x120 layout box, entered by three edges from the left.
      const drawnSide = 36;
      const target = mkNode('T', 400, 150, { width: 100, height: 120 });
      const withDrawnExtent = {
        ...target,
        metadata: { drawnExtent: { width: drawnSide, height: drawnSide } },
      };
      const sources = [100, 150, 200].map((y, i) => mkNode(`S${i}`, 100, y));
      const edges = sources.map((s, i) => mkEdge(`e${i}`, s.id, 'T'));
      const data: TestLayout = {
        nodes: [...sources, withDrawnExtent],
        edges,
        config: {},
      };

      routeEdgesOrthogonal(asLayout(data));

      for (const edge of edges) {
        const end = edge.points![edge.points!.length - 1]!;
        expect(Math.abs(end.y - target.y)).toBeLessThanOrEqual(drawnSide / 2);
      }
    });

    it.each([6, 7])('keeps %i ports on a 36px side and distinct', (count) => {
      const drawnSide = 36;
      const target = mkNode('T', 400, 300, { width: 100, height: 120 });
      const withDrawnExtent = {
        ...target,
        metadata: { drawnExtent: { width: drawnSide, height: drawnSide } },
      };
      const sources = Array.from({ length: count }, (_, i) =>
        mkNode(`S${i}`, 0, target.y + (i - (count - 1) / 2) * 12, { width: 20, height: 10 })
      );
      const edges = sources.map((s, i) => mkEdge(`e${i}`, s.id, 'T'));
      const data: TestLayout = {
        nodes: [...sources, withDrawnExtent],
        edges,
        config: {},
      };

      routeEdgesOrthogonal(asLayout(data));

      const ends = edges.map((edge) => edge.points![edge.points!.length - 1]!.y);
      for (const y of ends) {
        expect(Math.abs(y - target.y)).toBeLessThanOrEqual(drawnSide / 2);
      }
      expect(new Set(ends.map((y) => y.toFixed(3))).size).toBe(count);
    });

    it.each([0, -5, Number.NaN, Number.POSITIVE_INFINITY])(
      'ignores a drawn extent of %s and routes to the layout box',
      (bad) => {
        const routeTo = (metadata?: object) => {
          const target = { ...mkNode('T', 400, 150, { width: 100, height: 120 }), metadata };
          const sources = [100, 150, 200].map((y, i) => mkNode(`S${i}`, 100, y));
          const edges = sources.map((s, i) => mkEdge(`e${i}`, s.id, 'T'));
          const data: TestLayout = { nodes: [...sources, target], edges, config: {} };
          routeEdgesOrthogonal(asLayout(data));
          return edges.map((edge) => edge.points);
        };

        expect(routeTo({ drawnExtent: { width: bad, height: bad } })).toEqual(routeTo());
      }
    );
  });
});
