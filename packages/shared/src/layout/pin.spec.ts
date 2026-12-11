import { describe, expect, it } from 'vitest';
import type { LayoutGraph, LayoutPlacement } from '@mermaid-js/core/layout';
import { PIN_IS_CORNER, layoutNode, pinFor, readPin, withConfigPins } from './pin.ts';
import { copyPlacement } from './placement.ts';

const size = { width: 80, height: 40 };

describe('pinFor (D784)', () => {
  it('reads x and y as the top-left corner for now', () => {
    expect(PIN_IS_CORNER).toBe(true);
    expect(pinFor({ x: 40, y: 120 }, size)).toEqual({ x: 80, y: 140 });
  });

  it('gives the centre from a corner, also for negative values', () => {
    expect(pinFor({ x: -100, y: -20 }, size, true)).toEqual({ x: -60, y: 0 });
  });

  it('keeps the values when they already name the centre', () => {
    expect(pinFor({ x: 40, y: 120 }, size, false)).toEqual({ x: 40, y: 120 });
    expect(pinFor({ x: -100, y: -20 }, size, false)).toEqual({ x: -100, y: -20 });
  });
});

describe('readPin', () => {
  it('reads integers, negative ones too', () => {
    expect(readPin({ x: 40, y: 120 })).toEqual({ values: { x: 40, y: 120 } });
    expect(readPin({ x: -5, y: 0 })).toEqual({ values: { x: -5, y: 0 } });
  });

  it('finds nothing when neither key is written', () => {
    expect(readPin({ shape: 'rect' })).toEqual({});
    expect(readPin(undefined)).toEqual({});
  });

  it.each([
    [{ x: 1 }],
    [{ y: 1 }],
    [{ x: 1.5, y: 2 }],
    [{ x: '40', y: 2 }],
    [{ x: Number.NaN, y: 2 }],
    [{ x: 1, y: Number.POSITIVE_INFINITY }],
    [{ x: 1e9 + 1, y: 0 }],
    [{ x: 0, y: -1e9 - 1 }],
  ])('reports %j as a problem', (data) => {
    expect(readPin(data).values).toBeUndefined();
    expect(readPin(data).problem).toMatch(/integer/);
  });
});

describe('withConfigPins', () => {
  const graph: LayoutGraph = {
    direction: 'TB',
    nodes: [
      { id: 'A', width: 80, height: 40 },
      { id: 'B', width: 80, height: 40, pin: { x: 5, y: 5 } },
      { id: 'C', width: 80, height: 40 },
    ],
    edges: [],
    groups: [],
    spacing: { node: 10, rank: 10, edge: 10 },
  };
  const run = (pins: unknown, g: LayoutGraph = graph) => {
    const warnings: { code: string; message: string }[] = [];
    const out = withConfigPins(g, { tala: { pins } }, (w) => {
      warnings.push(w);
    });
    return { out, warnings };
  };

  it('is the same graph without pins', () => {
    expect(withConfigPins(graph, {}, () => undefined)).toBe(graph);
    expect(withConfigPins(graph, { tala: {} }, () => undefined)).toBe(graph);
  });

  it('pins by id, as the centre of the corner given', () => {
    const { out, warnings } = run({ A: { x: -10, y: 20 } });
    expect(out.nodes[0]!.pin).toEqual({ x: 30, y: 40 });
    expect(warnings).toEqual([]);
  });

  it('leaves a node that the diagram pinned itself', () => {
    expect(run({ B: { x: 0, y: 0 } }).out.nodes[1]!.pin).toEqual({ x: 5, y: 5 });
  });

  it('reports an unknown id and an entry that is no pin, and skips both', () => {
    const { out, warnings } = run({ Z: { x: 0, y: 0 }, C: { x: 0.5, y: 0 } });
    expect(warnings.map((w) => w.code)).toEqual(['PIN_UNKNOWN_NODE', 'PIN_INVALID']);
    expect(out).toBe(graph);
  });

  it('warns once for a pins that is no map, and for the id of a group (not a node)', () => {
    for (const bad of [[1, 2], 'abc', 5, null]) {
      const { out, warnings } = run(bad);
      expect(warnings.map((w) => w.code)).toEqual(['PIN_INVALID']);
      expect(out).toBe(graph);
    }
    const withGroup: LayoutGraph = {
      ...graph,
      groups: [{ id: 'G', padding: { top: 0, right: 0, bottom: 0, left: 0 } }],
    };
    const { warnings } = run({ G: { x: 0, y: 0 } }, withGroup);
    expect(warnings[0]).toMatchObject({ code: 'PIN_UNKNOWN_NODE' });
  });

  it('does nothing on the cell grid', () => {
    const grid: LayoutGraph = { ...graph, grid: 1 };
    expect(run({ A: { x: 0, y: 0 } }, grid).out).toBe(grid);
  });
});

describe('withConfigPins with idsOf', () => {
  it('finds the author id behind the prefix a diagram adds to it', () => {
    const g: LayoutGraph = {
      direction: 'TB',
      nodes: [{ id: 'c:A', width: 80, height: 40 }],
      edges: [],
      groups: [],
      spacing: { node: 10, rank: 10, edge: 10 },
    };
    const warnings: string[] = [];
    const out = withConfigPins(
      g,
      { tala: { pins: { A: { x: 0, y: 0 } } } },
      (w) => {
        warnings.push(w.code);
      },
      (id) => [`c:${id}`]
    );
    expect(out.nodes[0]!.pin).toEqual({ x: 40, y: 20 });
    expect(warnings).toEqual([]);
  });
});

describe('copyPlacement (D879)', () => {
  it('copies only the grid placement keys when present', () => {
    const item: { placement?: LayoutPlacement } = {};
    copyPlacement(item, {
      row: 2,
      column: 3,
      horizontalAlign: 'left',
      verticalAlign: 'top',
      other: 'ignored',
    });
    expect(item.placement).toEqual({
      row: 2,
      column: 3,
      horizontalAlign: 'left',
      verticalAlign: 'top',
    });
  });

  it('leaves placement undefined when data is absent or has no placement keys', () => {
    const empty: { placement?: LayoutPlacement } = {};
    copyPlacement(empty, undefined);
    copyPlacement(empty, { shape: 'rect', label: 'A' });
    expect(empty.placement).toBeUndefined();
  });
});

describe('layoutNode', () => {
  it('builds a layout node with optional parent, span, pin, and grid placement metadata', () => {
    expect(
      layoutNode(
        { id: 'A', w: 80, h: 40, shape: 'rect', parent: 'G' },
        12,
        { x: 10, y: 20 },
        { row: 1, column: 2, shape: 'rect' }
      )
    ).toEqual({
      id: 'A',
      width: 80,
      height: 40,
      shape: 'rect',
      parent: 'G',
      pin: { x: 50, y: 40 },
      span: 12,
      placement: { row: 1, column: 2 },
    });
  });

  it('omits optional fields when absent', () => {
    expect(layoutNode({ id: 'B', w: 60, h: 30, shape: 'rounded' })).toEqual({
      id: 'B',
      width: 60,
      height: 30,
      shape: 'rounded',
    });
  });
});
