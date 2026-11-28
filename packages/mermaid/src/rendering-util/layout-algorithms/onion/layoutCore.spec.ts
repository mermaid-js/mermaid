import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { addDiagrams } from '../../../diagram-api/diagram-orchestration.js';
import { setLogLevel } from '../../../logger.js';
import type { ClusterNode, LayoutData, Node } from '../../types.js';
import { applyMeasuredSizes } from '../ddlt/backends.js';
import { loadFreshSizesFixture } from '../ddlt/fixtureSizes.js';
import { parseMmdFileToLayoutData } from '../ddlt/parseToLayoutData.js';
import {
  boxesOverlap,
  boxCorners,
  inflateBox,
  outlineHitsBox,
  pointInConvex,
  segmentHitsBox,
  type Box,
} from './geometry.js';
import {
  OnionLayoutError,
  runOnionLayoutCore,
  type OnionArrangement,
  type OnionResult,
} from './layoutCore.js';
import { nodeOutline } from './outline.js';
import { analyseOnion } from './structure.js';

const FIXTURES_DIR = 'e2e/platform/dev-diagrams/layout-tests/onion';
const FIXTURES = [
  'bookmark-service',
  'order-service',
  'small-onion',
  'no-adapters',
  'no-domain',
  'no-driven',
  'parallel',
  'self-loop',
] as const;
type FixtureName = (typeof FIXTURES)[number];

const measured = new Map<FixtureName, string>();

/**
 * The DDLT fixtures, parsed by the real parser and sized from their captured browser sizes:
 * the graph the browser hands to `runOnionLayoutCore`, before layout.
 */
beforeAll(async () => {
  setLogLevel('fatal');
  addDiagrams();
  for (const name of FIXTURES) {
    const mmdPath = resolve(FIXTURES_DIR, `${name}.mmd`);
    const sizes = loadFreshSizesFixture(resolve(FIXTURES_DIR, `${name}.sizes.json`), mmdPath, name);
    const layout = await parseMmdFileToLayoutData(mmdPath, { stampRendererFields: true });
    applyMeasuredSizes(layout, sizes);
    measured.set(name, JSON.stringify(layout));
  }
});

/** A fresh copy of a measured fixture, for a test that lays it out its own way. */
function loadLayoutData(name: FixtureName): LayoutData {
  return JSON.parse(measured.get(name)!) as LayoutData;
}

const laidOutCache = new Map<string, { data: LayoutData; result: OnionResult }>();

/**
 * A fixture laid out once per arrangement, shared by the tests that only read the result: the
 * search makes each layout cost up to a second, several times that under coverage.
 */
function laidOut(
  name: FixtureName,
  arrangement: OnionArrangement
): { data: LayoutData; result: OnionResult } {
  const key = `${name}/${arrangement}`;
  let entry = laidOutCache.get(key);
  if (!entry) {
    const data = loadLayoutData(name);
    entry = { data, result: runOnionLayoutCore(data, arrangement) };
    laidOutCache.set(key, entry);
  }
  return entry;
}

/** Room for the first test of a fixture, which pays for its layout, in a run with coverage on. */
const FIXTURE_TIMEOUT = { timeout: 30_000 };

/** Whether a point lies on a convex outline, to within half a pixel. */
function onOutline(poly: readonly { x: number; y: number }[], p: { x: number; y: number }) {
  return pointInConvex(poly, p, -0.5) && !pointInConvex(poly, p, 0.5);
}

function leaf(id: string, parentId?: string): Node {
  return { id, parentId, isGroup: false, shape: 'rect', width: 120, height: 60 } as Node;
}

function group(id: string, parentId?: string): Node {
  return {
    id,
    parentId,
    isGroup: true,
    shape: 'hexagon',
    padding: 8,
    labelBBox: { width: 90, height: 24 },
  } as Node;
}

function graph(nodes: Node[], edges: [string, string][]): LayoutData {
  return {
    nodes,
    edges: edges.map(([start, end], i) => ({ id: `e${i}`, start, end })),
  } as unknown as LayoutData;
}

/** Ring groups the layout painted a frame for. */
function ringFrames(data: LayoutData): ClusterNode[] {
  return data.nodes.filter((n): n is ClusterNode => n.isGroup && n.hexagonPointDepth !== undefined);
}

const ARRANGEMENTS: OnionArrangement[] = ['horizontal', 'vertical'];

function leafBoxes(data: LayoutData): Map<string, Box> {
  return new Map(
    data.nodes
      .filter((n) => !n.isGroup)
      .map((n) => [n.id, { x: n.x!, y: n.y!, width: n.width!, height: n.height! }])
  );
}

function nodeOverlaps(data: LayoutData): string[] {
  const boxes = [...leafBoxes(data)];
  const found: string[] = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      if (boxesOverlap(boxes[i][1], boxes[j][1])) {
        found.push(`${boxes[i][0]}/${boxes[j][0]}`);
      }
    }
  }
  return found;
}

function labelOverlaps(data: LayoutData, result: OnionResult): string[] {
  const found: string[] = [];
  const labels = [...result.labelBoxes];
  for (const [edgeId, label] of labels) {
    for (const [id, box] of leafBoxes(data)) {
      if (boxesOverlap(label, box)) {
        found.push(`${edgeId} on node ${id}`);
      }
    }
  }
  for (let i = 0; i < labels.length; i++) {
    for (let j = i + 1; j < labels.length; j++) {
      if (boxesOverlap(labels[i][1], labels[j][1])) {
        found.push(`${labels[i][0]} on label ${labels[j][0]}`);
      }
    }
  }
  return found;
}

function labelsOnFrames(result: OnionResult): string[] {
  const found: string[] = [];
  for (const [edgeId, label] of result.labelBoxes) {
    for (const [ringId, frame] of result.frames) {
      if (outlineHitsBox(frame.poly, label)) {
        found.push(`${edgeId} on outline of ${ringId}`);
      }
      if (boxesOverlap(label, frame.title)) {
        found.push(`${edgeId} on title of ${ringId}`);
      }
    }
  }
  return found;
}

function edgesThroughNodes(data: LayoutData): string[] {
  const boxes = leafBoxes(data);
  const found: string[] = [];
  for (const edge of data.edges) {
    const points = edge.points;
    if (!points || edge.start === edge.end) {
      continue;
    }
    for (const [id, box] of boxes) {
      if (id === edge.start || id === edge.end) {
        continue;
      }
      const inner = inflateBox(box, -2);
      if (points.slice(1).some((p, i) => segmentHitsBox(points[i], p, inner))) {
        found.push(`${edge.id} through ${id}`);
      }
    }
  }
  return found;
}

function enclosureFailures(data: LayoutData, result: OnionResult): string[] {
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const portIds = new Set(
    data.nodes
      .filter((n) => !n.isGroup && n.parentId === analyseOnion(data).core.id)
      .map((n) => n.id)
  );
  const found: string[] = [];
  for (const [ringId, frame] of result.frames) {
    for (const n of data.nodes) {
      if (n.isGroup) {
        continue;
      }
      let inside = false;
      for (let cursor: Node | undefined = n; cursor; cursor = byId.get(cursor.parentId ?? '')) {
        inside ||= cursor.parentId === ringId;
      }
      const exempt = ringId === analyseOnion(data).core.id && portIds.has(n.id);
      const box = leafBoxes(data).get(n.id)!;
      if (inside && !exempt && boxCorners(box).some((c) => !pointInConvex(frame.poly, c, 0))) {
        found.push(`${ringId} does not enclose ${n.id}`);
      }
    }
  }
  return found;
}

function sectorViolations(data: LayoutData, arrangement: OnionArrangement): string[] {
  const structure = analyseOnion(data);
  const across = (id: string) => {
    const n = data.nodes.find((x) => x.id === id)!;
    return arrangement === 'vertical' ? n.y! : n.x!;
  };
  const found: string[] = [];
  for (const port of structure.ports) {
    const wanted = port.kind === 'driving' ? -1 : 1;
    if (Math.sign(across(port.id)) !== wanted) {
      found.push(`${port.id} is on the wrong side`);
    }
    for (const adapter of structure.adapterIds) {
      const attached = (structure.neighbours.get(adapter) ?? []).includes(port.id);
      if (attached && Math.sign(across(adapter)) !== wanted) {
        found.push(`${adapter} is on the wrong side`);
      }
    }
  }
  return found;
}

function allInvariants(data: LayoutData, result: OnionResult, arrangement: OnionArrangement) {
  return {
    nodeOverlaps: nodeOverlaps(data),
    labelOverlaps: labelOverlaps(data, result),
    labelsOnFrames: labelsOnFrames(result),
    edgesThroughNodes: edgesThroughNodes(data),
    enclosureFailures: enclosureFailures(data, result),
    sectorViolations: sectorViolations(data, arrangement),
    conflicts: result.conflictReport,
  };
}

const CLEAN = {
  nodeOverlaps: [],
  labelOverlaps: [],
  labelsOnFrames: [],
  edgesThroughNodes: [],
  enclosureFailures: [],
  sectorViolations: [],
  conflicts: [],
};

describe('runOnionLayoutCore on the order service onion', FIXTURE_TIMEOUT, () => {
  it.each(ARRANGEMENTS)('keeps every rule in the %s arrangement', (arrangement) => {
    const { data, result } = laidOut('order-service', arrangement);
    expect(allInvariants(data, result, arrangement)).toEqual(CLEAN);
  });

  it.each(ARRANGEMENTS)('centres every ring and the domain on the origin (%s)', (arrangement) => {
    const { data } = laidOut('order-service', arrangement);
    for (const n of ringFrames(data)) {
      expect([n.x, n.y]).toEqual([0, 0]);
    }
    const domain = data.nodes.filter((n) => n.parentId === 'domain');
    const meanX = domain.reduce((s, n) => s + n.x!, 0) / domain.length;
    const meanY = domain.reduce((s, n) => s + n.y!, 0) / domain.length;
    expect(Math.hypot(meanX, meanY)).toBeLessThanOrEqual(5);
  });

  it('puts the ports on the core border', () => {
    const { data, result } = laidOut('order-service', 'vertical');
    const core = result.frames.get('core')!;
    for (const port of data.nodes.filter((n) => !n.isGroup && n.parentId === 'core')) {
      const centre = { x: port.x!, y: port.y! };
      expect(pointInConvex(core.poly, centre, 1)).toBe(false);
      expect(pointInConvex(core.poly, centre, -1)).toBe(true);
    }
  });

  it('gives each ring a roof depth of its own', () => {
    const { data } = laidOut('order-service', 'vertical');
    const depths = ringFrames(data).map((n) => n.hexagonPointDepth!);
    expect(depths).toHaveLength(4);
    expect(new Set(depths).size).toBeGreaterThan(1);
    expect(depths.every((d) => d > 40 / 2)).toBe(true);
  });

  it('sizes the side groups but gives them no frame depth', () => {
    const { data } = laidOut('order-service', 'vertical');
    expect(ringFrames(data).map((n) => n.id)).not.toContain('driving');
    expect(data.nodes.find((n) => n.id === 'driving')!.width).toBeGreaterThan(0);
  });

  it('gives the same layout twice', () => {
    const a = laidOut('order-service', 'vertical').data;
    const b = loadLayoutData('order-service');
    runOnionLayoutCore(b, 'vertical');
    expect(a.nodes.map((n) => [n.x, n.y])).toEqual(b.nodes.map((n) => [n.x, n.y]));
  });

  it('clears overlaps and crossings that the barycentre order alone leaves', () => {
    const plain = runOnionLayoutCore(loadLayoutData('order-service'), 'vertical', {
      swapPasses: 0,
      sweeps: 0,
    });
    const searched = laidOut('order-service', 'vertical').result;
    expect(searched.conflicts).toBeLessThan(plain.conflicts);
    expect(searched.crossings).toBeLessThan(plain.crossings);
  });

  it('keeps the vertical layout within the area and aspect targets', () => {
    const { result } = laidOut('order-service', 'vertical');
    expect(result.width * result.height).toBeLessThanOrEqual(3e6);
    expect(result.width / result.height).toBeGreaterThanOrEqual(0.6);
    expect(result.width / result.height).toBeLessThanOrEqual(1.6);
  });

  // A wall-clock budget, as in the grid layout's performance spec: CI runs unit tests with V8
  // coverage, which slows the search several times over.
  it.skipIf(Boolean(process.env.CI))('lays the diagram out in well under two seconds', () => {
    laidOut('order-service', 'vertical');
    const started = performance.now();
    runOnionLayoutCore(loadLayoutData('order-service'), 'vertical');
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('runOnionLayoutCore on the bookmark service', FIXTURE_TIMEOUT, () => {
  it.each(ARRANGEMENTS)('keeps every rule in the %s arrangement', (arrangement) => {
    const { data, result } = laidOut('bookmark-service', arrangement);
    expect(allInvariants(data, result, arrangement)).toEqual(CLEAN);
  });

  it.each(ARRANGEMENTS)('sets two adapters of one port side by side (%s)', (arrangement) => {
    const { data } = laidOut('bookmark-service', arrangement);
    const [sqlite, memory] = ['sqlite', 'memory'].map((id) => leafBoxes(data).get(id)!);
    expect(boxesOverlap(inflateBox(sqlite, 8), inflateBox(memory, 8))).toBe(false);
  });

  it('keeps the driving port off the core title on the top roof', () => {
    const { data, result } = laidOut('bookmark-service', 'vertical');
    const title = result.frames.get('core')!.title;
    expect(boxesOverlap(leafBoxes(data).get('service_port')!, title)).toBe(false);
  });

  it('ends every edge on the outline of the shapes it joins', () => {
    const { data } = laidOut('bookmark-service', 'horizontal');
    const byId = new Map(data.nodes.map((n) => [n.id, n]));
    for (const edge of data.edges.filter((e) => e.start !== e.end)) {
      const ends = [
        [edge.points![0], byId.get(edge.start!)!],
        [edge.points!.at(-1)!, byId.get(edge.end!)!],
      ] as const;
      for (const [point, node] of ends) {
        const outline = nodeOutline(node, node.width!, node.height!).map((p) => ({
          x: node.x! + p.x,
          y: node.y! + p.y,
        }));
        expect(pointInConvex(outline, point, -0.5)).toBe(true);
        expect(pointInConvex(outline, point, 0.5)).toBe(false);
      }
    }
  });
});

describe('runOnionLayoutCore on other shapes of input', FIXTURE_TIMEOUT, () => {
  it.each(ARRANGEMENTS)('lays out a diagram with no adapters ring (%s)', (arrangement) => {
    const { data, result } = laidOut('no-adapters', arrangement);
    expect([...result.frames.keys()].sort()).toEqual(['app', 'core', 'domain']);
    expect(allInvariants(data, result, arrangement)).toEqual(CLEAN);
  });

  it.each(ARRANGEMENTS)('lays out a diagram with no domain ring (%s)', (arrangement) => {
    const { data, result } = laidOut('no-domain', arrangement);
    expect([...result.frames.keys()].sort()).toEqual(['adapters', 'app', 'core']);
    // With no domain the application ring is packed as the centre grid, and an edge from a
    // centred port can run down a grid column across the cell above its target: at most one per
    // port. The core reports them.
    expect({
      ...allInvariants(data, result, arrangement),
      conflicts: [],
      edgesThroughNodes: [],
    }).toEqual(CLEAN);
    expect(result.conflictReport.length).toBeLessThanOrEqual(2);
    expect(result.conflictReport.every((c) => c.includes(' through node '))).toBe(true);
  });

  it.each(ARRANGEMENTS)('lays out a diagram with no driven ports (%s)', (arrangement) => {
    const { data, result } = laidOut('no-driven', arrangement);
    expect(analyseOnion(data).ports.every((p) => p.kind === 'driving')).toBe(true);
    expect(allInvariants(data, result, arrangement)).toEqual(CLEAN);
  });

  it.each(ARRANGEMENTS)('lays out the small onion (%s)', (arrangement) => {
    const { data, result } = laidOut('small-onion', arrangement);
    expect(allInvariants(data, result, arrangement)).toEqual(CLEAN);
  });

  it('stops with an error that names the problem when there are no subgraphs', () => {
    const data = graph(
      [leaf('a'), leaf('b'), leaf('c')],
      [
        ['a', 'b'],
        ['b', 'c'],
      ]
    );
    expect(() => runOnionLayoutCore(data, 'vertical')).toThrow(OnionLayoutError);
    expect(() => runOnionLayoutCore(data, 'vertical')).toThrow(/no subgraphs/);
  });

  it('stops with an error when only two rings are nested', () => {
    const data = graph(
      [group('outer'), group('core', 'outer'), leaf('a', 'core'), leaf('b')],
      [['b', 'a']]
    );
    expect(() => runOnionLayoutCore(data, 'vertical')).toThrow(/adapters ring, a core/);
  });

  it('stops with an error when several top-level subgraphs nest further', () => {
    const data = graph(
      [
        group('one'),
        group('inner', 'one'),
        group('two'),
        group('inner2', 'two'),
        leaf('a', 'inner'),
        leaf('b', 'inner2'),
      ],
      [['a', 'b']]
    );
    expect(() => runOnionLayoutCore(data, 'vertical')).toThrow(/top-level subgraphs/);
  });

  it('stops with an error when two child rings of one ring both nest further', () => {
    const data = graph(
      [
        group('adapters'),
        group('core', 'adapters'),
        group('a', 'core'),
        group('a2', 'a'),
        group('b', 'core'),
        group('b2', 'b'),
        leaf('x', 'a2'),
        leaf('y', 'b2'),
        leaf('port', 'core'),
      ],
      [['port', 'x']]
    );
    expect(() => runOnionLayoutCore(data, 'vertical')).toThrow(/continues the ring chain/);
  });

  /** Adapters, core, application and domain rings with a driving and a driven port. */
  function hexagonal(extra: Node[], extraEdges: [string, string][]): LayoutData {
    return graph(
      [
        group('adapters'),
        group('core', 'adapters'),
        group('app', 'core'),
        group('domain', 'app'),
        leaf('rest', 'adapters'),
        leaf('inbound', 'core'),
        leaf('outbound', 'core'),
        leaf('uc', 'app'),
        leaf('entity', 'domain'),
        leaf('db', 'adapters'),
        leaf('user'),
        ...extra,
      ],
      [
        ['user', 'rest'],
        ['rest', 'inbound'],
        ['inbound', 'uc'],
        ['uc', 'entity'],
        ['uc', 'outbound'],
        ['outbound', 'db'],
        ...extraEdges,
      ]
    );
  }

  it('gives an adapter that reaches no port a spoke of its own, its external in line', () => {
    const data = hexagonal([leaf('cron', 'adapters'), leaf('clock')], [['clock', 'cron']]);
    const result = runOnionLayoutCore(data, 'vertical');
    expect(allInvariants(data, result, 'vertical')).toEqual(CLEAN);
    const [cron, clock] = ['cron', 'clock'].map((id) => leafBoxes(data).get(id)!);
    expect(clock.x).toBeCloseTo(cron.x);
    expect(Math.abs(clock.y)).toBeGreaterThan(Math.abs(cron.y));
  });

  it('places an external that calls a port directly beside the adapters, and reports what its edge crosses', () => {
    const data = hexagonal([leaf('webhook')], [['webhook', 'inbound']]);
    const result = runOnionLayoutCore(data, 'vertical');
    expect(nodeOverlaps(data)).toEqual([]);
    expect(sectorViolations(data, 'vertical')).toEqual([]);
    // With no adapter of its own, the edge runs through the adapter on its port's spoke.
    expect(result.conflictReport).toEqual(['edge e6 through node rest']);
  });

  it.each(ARRANGEMENTS)(
    'ends an edge to a subgraph on its ring, from outside, from a child or to a child (%s)',
    (arrangement) => {
      const data = hexagonal(
        [leaf('monitor')],
        [
          ['monitor', 'core'],
          ['uc', 'app'],
          ['app', 'uc'],
        ]
      );
      const result = runOnionLayoutCore(data, arrangement);
      const byId = new Map(data.nodes.map((n) => [n.id, n]));
      const outlineOf = (id: string) => {
        const frame = result.frames.get(id);
        if (frame) {
          return frame.poly;
        }
        const node = byId.get(id)!;
        return nodeOutline(node, node.width!, node.height!).map((p) => ({
          x: node.x! + p.x,
          y: node.y! + p.y,
        }));
      };
      for (const [start, end] of [
        ['monitor', 'core'],
        ['uc', 'app'],
        ['app', 'uc'],
      ]) {
        const edge = data.edges.find((e) => e.start === start && e.end === end)!;
        expect(edge.points).toHaveLength(2);
        expect(onOutline(outlineOf(start), edge.points![0])).toBe(true);
        expect(onOutline(outlineOf(end), edge.points![1])).toBe(true);
      }
    }
  );

  it('ends an edge to a side group on the box it is laid out in', () => {
    const data = hexagonal([group('driving', 'adapters')], [['user', 'driving']]);
    data.nodes.find((n) => n.id === 'rest')!.parentId = 'driving';
    runOnionLayoutCore(data, 'vertical');
    const driving = data.nodes.find((n) => n.id === 'driving')!;
    expect(driving.width).toBeGreaterThan(0);
    const box = boxCorners({
      x: driving.x!,
      y: driving.y!,
      width: driving.width!,
      height: driving.height!,
    });
    const edge = data.edges.find((e) => e.end === 'driving')!;
    expect(onOutline(box, edge.points![1])).toBe(true);
  });

  it('shrinks an edge to an empty subgraph to a point instead of failing', () => {
    const data = hexagonal([group('empty', 'adapters')], [['rest', 'empty']]);
    runOnionLayoutCore(data, 'vertical');
    const rest = leafBoxes(data).get('rest')!;
    const edge = data.edges.find((e) => e.end === 'empty')!;
    expect(edge.points).toEqual([
      { x: rest.x, y: rest.y },
      { x: rest.x, y: rest.y },
    ]);
  });

  it('lays out a domain ring with nothing in it', () => {
    const data = hexagonal([], []);
    data.nodes = data.nodes.filter((n) => n.id !== 'entity');
    data.edges = data.edges.filter((e) => e.end !== 'entity');
    const result = runOnionLayoutCore(data, 'vertical');
    expect(allInvariants(data, result, 'vertical')).toEqual(CLEAN);
  });

  it('lays out a minimal adapters, core and application chain', () => {
    const data = graph(
      [
        group('adapters'),
        group('core', 'adapters'),
        group('app', 'core'),
        leaf('driver', 'adapters'),
        leaf('inbound', 'core'),
        leaf('work', 'app'),
        leaf('outbound', 'core'),
        leaf('sink', 'adapters'),
        leaf('queue'),
      ],
      [
        ['queue', 'driver'],
        ['driver', 'inbound'],
        ['inbound', 'work'],
        ['work', 'outbound'],
        ['outbound', 'sink'],
      ]
    );
    const result = runOnionLayoutCore(data, 'vertical');
    // A lone port above a lone node cannot keep its edge off the ring title; the core reports it.
    expect({ ...allInvariants(data, result, 'vertical'), conflicts: [] }).toEqual(CLEAN);
    expect(result.conflicts).toBe(result.conflictReport.length);
  });

  it('routes a self-loop as a small loop beside its node', () => {
    const { data, result } = laidOut('self-loop', 'vertical');
    const loop = data.edges.find((e) => e.start === e.end)!;
    const node = data.nodes.find((n) => n.id === loop.start)!;
    expect(loop.points).toHaveLength(5);
    expect(loop.points!.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    expect(Math.max(...loop.points!.map((p) => p.x))).toBeGreaterThan(node.x! + node.width! / 2);
    expect(allInvariants(data, result, 'vertical')).toEqual(CLEAN);
  });

  it('draws parallel edges side by side with their own labels', () => {
    const { data, result } = laidOut('parallel', 'vertical');
    const pair = data.edges.filter((e) => e.start === 'rest' && e.end === 'order_port');
    expect(pair).toHaveLength(2);
    expect(pair[0].points![1]).not.toEqual(pair[1].points![1]);
    expect(result.labelBoxes.has(pair[0].id) && result.labelBoxes.has(pair[1].id)).toBe(true);
    expect(labelOverlaps(data, result)).toEqual([]);
    expect(labelsOnFrames(result)).toEqual([]);
  });
});
