// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * `Pack` (#1473) against Go on the pin graphs of the review of #1503: random graphs that reach
 * what the ordering graphs of `packages/layout-tala/src/packing/ordering-graphs.spec.ts` do not.
 * `overlay/packing-pins.jsonl` is what tools/tala-oracle/overlay/packing_pins_test.go.txt wrote
 * (run with FMA off): each line is a graph in graph JSON, the root, the work limit, the labels
 * and icons whose position is fixed, and Go's result, units and geometry after `packAtomic`.
 * The graphs pin nodes on their place, at negative coordinates, at an offset origin and outside
 * their container's box, put pins on each other, pin containers, nest containers three deep,
 * have nodes of degree above two, nears, hierarchies and routes, and some are broken or stopped
 * by a work limit, so that they end in an error. Every line is compared whole: result, units and
 * geometry (for an error, the geometry is the restored graph).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newRunContext } from '@mermaid-js/layout-tala/layoutgraph';
import type { Graph } from '@mermaid-js/layout-tala/layoutgraph';
import { newWorkGuard, packAtomic } from '@mermaid-js/layout-tala/packing';
import { deserialize, parseLossless } from './graphjson/index.ts';
import type { SerializedGraph } from './graphjson/index.ts';

interface PinLine {
  seed: number;
  mode: string;
  root: number;
  limit: number;
  fixLabels: number[] | null;
  fixIcons: number[] | null;
  before: SerializedGraph;
  after: Geometry;
  used: number;
  result: string;
  stats: Record<string, number> | null;
}

interface Geometry {
  nodes: ([number, number, number, number] | null)[] | null;
  routes: [number, number][][] | null;
}

const lines = readFileSync(join(import.meta.dirname, 'overlay', 'packing-pins.jsonl'), 'utf8')
  .trimEnd()
  .split('\n')
  .map((text) => parseLossless(text) as PinLine);

function geometry(g: Graph): Geometry {
  return {
    nodes: g.nodes.map((n) =>
      n.topLeft === undefined ? null : [n.topLeft.x, n.topLeft.y, n.width, n.height]
    ),
    routes: g.edges.map((e) => e.points.map((p): [number, number] => [p.x, p.y])),
  };
}

function run(line: PinLine): { result: string; used: number; after: Geometry } {
  const g = deserialize(line.before);
  const byId = new Map(g.nodes.map((n) => [Number(n.id), n]));
  for (const id of line.fixLabels ?? []) {
    const label = byId.get(id)?.label;
    if (label !== undefined) label.positionFixed = true;
  }
  for (const id of line.fixIcons ?? []) {
    const icon = byId.get(id)?.icon;
    if (icon !== undefined) icon.positionFixed = true;
  }
  const guard = newWorkGuard(line.limit);
  let result = 'ok';
  try {
    packAtomic(newRunContext('BinPack'), g, byId.get(line.root), guard);
  } catch (error) {
    result = error instanceof Error ? error.message : String(error);
  }
  return { result, used: guard.used, after: geometry(g) };
}

const name = (l: PinLine): string => `${l.mode}/${l.seed} limit ${l.limit}`;

describe('pack on Go’s pin graphs', () => {
  it('has the graphs the selection kept', () => {
    const count = (feature: string): number =>
      lines.filter((l) => l.result === 'ok' && (l.stats?.[feature] ?? 0) > 0).length;
    expect(lines).toHaveLength(103);
    for (const feature of [
      'pins',
      'negativePins',
      'pinsInContainer',
      'pinsNested',
      'pinsOutsideGroup',
      'overlappingPins',
      'pinnedContainers',
      'nested',
      'nears',
      'hierarchies',
      'routed',
      'rootContainer',
    ]) {
      expect(count(feature), feature).toBeGreaterThanOrEqual(8);
    }
    expect(lines.filter((l) => l.result !== 'ok').length).toBe(28);
  });

  it.each(lines.map((l) => ({ l, name: name(l) })))('$name', ({ l }) => {
    const got = run(l);
    expect(got.result).toBe(l.result);
    expect(got.after).toStrictEqual({ nodes: l.after.nodes ?? [], routes: l.after.routes ?? [] });
    expect(got.used).toBe(l.used);
  });

  it('charges as Go where the port first charged other units (review of #1503)', () => {
    // pins/122: a node whose three flags are set before its last edge (Go's `break` in
    // `placementCandidatesGuarded`); plain/56: a pack beside a placed hierarchy without routes
    // (both corners scanned before the test, `binpack.go:701-711`).
    for (const [mode, seed, used] of [
      ['pins', 122, 21_701],
      ['plain', 56, 5_907],
    ] as const) {
      const line = lines.find((l) => l.mode === mode && l.seed === seed && l.result === 'ok');
      expect(line?.used).toBe(used);
      if (line !== undefined) expect(run(line).used).toBe(used);
    }
  });
});
