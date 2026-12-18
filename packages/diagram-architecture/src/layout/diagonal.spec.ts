// Diagonal facing edges (D954, mermaid-js/mermaid#9426): a facing edge whose ends are out of
// line is v12's straight line where it is clear, after `compass` only.
import { describe, expect, it } from 'vitest';
import type { LayoutModelEdge } from '@mermaid-js/core/layout';
import { layered } from '@mermaid-js/core/layout';
import { renderArchitectureForTest } from '../render/harness.ts';
import { architectureLayoutProblems } from './invariants.ts';
import { segmentMeets } from './diagonal.ts';

/** The diagram from #9426: disk2 under db, and its edge to server out of line. */
const ISSUE = `architecture-beta
    group api(cloud)[API]
    service db(database)[Database] in api
    service disk1(disk)[Storage] in api
    service disk2(disk)[Storage] in api
    service server(server)[Server] in api
    db:L -- R:server
    disk1:T -- B:server
    disk2:T -- B:db
    disk2:T -- B:server
`;

const route = async (source: string, id: string, engine?: typeof layered) => {
  const r = await renderArchitectureForTest(source, engine ? { engine } : {});
  return { edge: r.layout.edges.get(id)!, r };
};

const isStraight = (e: LayoutModelEdge): boolean => e.points.length === 2;

describe('diagonal facing edges (D954)', () => {
  it('draws a facing edge out of line as one straight line, port to port', async () => {
    const { edge, r } = await route(ISSUE, 'edge:disk2->server');
    expect(isStraight(edge)).toBe(true);
    const [a, b] = edge.points;
    expect(a!.x).not.toBe(b!.x);
    expect(edge.ports).toEqual({ source: 'top', target: 'bottom' });
    expect(architectureLayoutProblems(r.layout.architecture.graph, r.layout)).toEqual([]);
    for (const id of ['edge:db->server', 'edge:disk1->server', 'edge:disk2->db'])
      expect(isStraight(r.layout.edges.get(id)!)).toBe(true);
  });

  it('keeps compass’s route where the line would meet a node it does not end on', async () => {
    // x is right of a; b is two rows under a with m between. x's line to b would cut m's label.
    const source = `architecture-beta
 service a(server)[A]
 service m(server)[M]
 service b(server)[B]
 service x(server)[X]
 a:B -- T:m
 m:B -- T:b
 a:R -- L:x
 x:B -- T:b`;
    const { edge } = await route(source, 'edge:x->b');
    expect(edge.points.length).toBeGreaterThan(2);
  });

  it('puts a label at the middle of the line', async () => {
    const source = `architecture-beta
 service a(server)[A]
 service b(server)[B]
 service c(server)[C]
 a:R -- L:b
 b:B -[reads]- T:c
 a:B -- T:c`;
    const { edge } = await route(source, 'edge:b->c');
    expect(isStraight(edge)).toBe(true);
    const [p, q] = edge.points;
    expect(edge.label).toEqual({ x: (p!.x + q!.x) / 2, y: (p!.y + q!.y) / 2 });
  });

  it('leaves every other engine’s routes alone', async () => {
    const withLayered = `---\nconfig:\n  layout: layered\n---\n${ISSUE}`;
    const { edge } = await route(withLayered, 'edge:disk2->server', layered);
    const [a, b] = [edge.points[0]!, edge.points[edge.points.length - 1]!];
    const out = edge.points.length === 2 && a.x !== b.x && a.y !== b.y;
    expect(out).toBe(false);
  });

  it('finds where a segment meets a box', () => {
    const box = { x0: 0, y0: 0, x1: 10, y1: 10 };
    expect(segmentMeets({ x: -5, y: 5 }, { x: 15, y: 5 }, box)).toBe(true);
    expect(segmentMeets({ x: -5, y: -5 }, { x: 15, y: 15 }, box)).toBe(true);
    expect(segmentMeets({ x: -5, y: 12 }, { x: 15, y: 12 }, box)).toBe(false);
    expect(segmentMeets({ x: 12, y: -5 }, { x: 20, y: 15 }, box)).toBe(false);
  });
});
