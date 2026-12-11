/**
 * D879: the grid engine's reading of placements, at the `LayoutGraph` seam. The cases are v12's
 * rules (develop a9d92c6abe, `utils/gridPlacement.ts` and `layout-algorithms/grid/placement.ts`).
 */
import { describe, expect, it } from 'vitest';
import { MermaidError } from '../../pipeline/errors.ts';
import type { LayoutGraph, LayoutGroup, LayoutNode } from '../types.ts';
import { resolvePlacements } from './placements.ts';

const node = (id: string, placement?: LayoutNode['placement']): LayoutNode => ({
  id,
  width: 10,
  height: 10,
  ...(placement ? { placement } : {}),
});
const group = (id: string, placement?: LayoutGroup['placement']): LayoutGroup => ({
  id,
  padding: { top: 0, right: 0, bottom: 0, left: 0 },
  ...(placement ? { placement } : {}),
});
const graph = (nodes: LayoutNode[], groups: LayoutGroup[] = []): LayoutGraph => ({
  direction: 'TB',
  nodes,
  edges: [],
  groups,
  spacing: { node: 10, rank: 10, edge: 10 },
});

function run(g: LayoutGraph, placements?: unknown) {
  const warnings: { code: string; message: string }[] = [];
  const out = resolvePlacements(g, placements === undefined ? {} : { placements }, (w) => {
    warnings.push(w);
  });
  const of = (id: string) =>
    [...out.nodes, ...out.groups].find((item) => item.id === id)?.placement;
  return { out, of, codes: warnings.map((w) => w.code), warnings };
}

function rejection(f: () => unknown): MermaidError {
  try {
    f();
  } catch (e) {
    expect(e).toBeInstanceOf(MermaidError);
    return e as MermaidError;
  }
  throw new Error('did not throw');
}

describe('resolvePlacements (D879)', () => {
  it('reads the map by id, for nodes and groups', () => {
    const { of, codes } = run(graph([node('A'), node('B')], [group('G')]), {
      A: { row: 1, column: 2 },
      G: { row: -3, column: 0, horizontalAlign: 'right', verticalAlign: 'bottom' },
    });
    expect(of('A')).toEqual({ row: 1, column: 2 });
    expect(of('B')).toBeUndefined();
    expect(of('G')).toEqual({
      row: -3,
      column: 0,
      horizontalAlign: 'right',
      verticalAlign: 'bottom',
    });
    expect(codes).toEqual([]);
  });

  it('lets inline values win over the map, key by key', () => {
    const { of } = run(graph([node('A', { row: 5, verticalAlign: 'top' })]), {
      A: { row: 1, column: 2, verticalAlign: 'bottom', horizontalAlign: 'left' },
    });
    expect(of('A')).toEqual({ row: 5, column: 2, verticalAlign: 'top', horizontalAlign: 'left' });
  });

  it('keys the map by LayoutPlacement.key, and drops the key from the result', () => {
    const { of, codes } = run(graph([node('c:Foo', { key: 'Foo' })]), { Foo: { row: 2 } });
    expect(of('c:Foo')).toEqual({ row: 2 });
    expect(codes).toEqual([]);
    const { out } = run(graph([node('c:Bar', { key: 'Bar' })]));
    expect(out.nodes[0]).toEqual(node('c:Bar'));
  });

  it('takes array entries in graph order for a repeated key, and warns of extra entries', () => {
    const g = graph([
      node('n:a', { key: 'a' }),
      node('n:a@2', { key: 'a' }),
      node('n:a@3', { key: 'a' }),
    ]);
    const { of, codes } = run(g, { a: [{ row: 1 }, { row: 2 }] });
    expect([of('n:a'), of('n:a@2'), of('n:a@3')]).toEqual([{ row: 1 }, { row: 2 }, undefined]);
    expect(codes).toEqual([]);
    const extra = run(graph([node('a')]), { a: [{ row: 1 }, { row: 2 }, { row: 3 }] });
    expect(extra.of('a')).toEqual({ row: 1 });
    expect(extra.codes).toEqual(['GRID_PLACEMENT_EXTRA']);
    expect(extra.warnings[0]!.message).toContain('"a"');
  });

  it('treats one object as an array of one', () => {
    const { of } = run(graph([node('a'), node('a')]), { a: { column: 4 } });
    expect(of('a')).toEqual({ column: 4 });
  });

  it('warns of a map key that names nothing, and still resolves the rest', () => {
    const { of, codes, warnings } = run(graph([node('A')]), { A: { row: 1 }, Ghost: { row: 2 } });
    expect(of('A')).toEqual({ row: 1 });
    expect(codes).toEqual(['GRID_PLACEMENT_UNKNOWN_ID']);
    expect(warnings[0]!.message).toContain('"Ghost"');
  });

  it('drops keys that start with __, silently', () => {
    const { of, codes } = run(graph([node('__x')]), { __x: { row: 1 } });
    expect(of('__x')).toBeUndefined();
    expect(codes).toEqual([]);
  });

  it('accepts zero, negative and unsafe-looking but safe integers, and 1.0', () => {
    const { of } = run(graph([node('A', { row: 0, column: -7 }), node('B')]), {
      B: { row: Number.MAX_SAFE_INTEGER, column: 1.0 },
    });
    expect(of('A')).toEqual({ row: 0, column: -7 });
    expect(of('B')).toEqual({ row: Number.MAX_SAFE_INTEGER, column: 1 });
  });

  it.each([
    ['a string', '2', '"2" (string)'],
    ['a fraction', 1.5, '1.5 (number)'],
    ['null', null, 'null (null)'],
    ['an unsafe integer', 2 ** 53, `${2 ** 53} (number)`],
    ['infinity', Infinity, 'Infinity (number)'],
    ['an array', [1], '[array] (object)'],
  ])('rejects %s as a coordinate with GRID_INVALID_COORDINATE', (_, value, received) => {
    const inline = rejection(() => run(graph([node('A', { row: value })])));
    expect(inline.code).toBe('SEMANTIC');
    expect(inline.diagnostics.map((d) => d.code)).toEqual(['GRID_INVALID_COORDINATE']);
    expect(inline.message).toBe(
      `Invalid row for placement "A": expected a safe integer; received ${received}.`
    );
    const mapped = rejection(() => run(graph([node('A')]), { A: [{ row: 1 }, { column: value }] }));
    expect(mapped.message).toContain('Invalid column for placement "A[1]"');
  });

  it('rejects a bad coordinate of an id the diagram does not have', () => {
    const e = rejection(() => run(graph([node('A')]), { Ghost: { row: 'x' } }));
    expect(e.diagnostics[0]!.code).toBe('GRID_INVALID_COORDINATE');
  });

  it('drops alignment names it does not know, as v12 did', () => {
    const { of } = run(graph([node('A', { horizontalAlign: 'middle', verticalAlign: 3 })]), {
      A: { horizontalAlign: 'left', verticalAlign: 'baseline' },
    });
    expect(of('A')).toEqual({ horizontalAlign: 'left' });
  });

  it('warns CONFIG_UNKNOWN_KEY for a grid key it does not know, as core does for its own', () => {
    const warnings: { code: string; message: string }[] = [];
    resolvePlacements(graph([node('A')]), { rowgap: 4, rowGap: 4, placements: {} }, (w) => {
      warnings.push(w);
    });
    expect(warnings).toEqual([
      { code: 'CONFIG_UNKNOWN_KEY', message: 'Unknown config key "grid.rowgap"; ignored.' },
    ]);
  });

  it('checks no keys of a grid section that is not a map', () => {
    for (const grid of ['abc', 3, ['rowgap'], null]) {
      const warnings: unknown[] = [];
      resolvePlacements(graph([node('A')]), grid, (w) => {
        warnings.push(w);
      });
      expect(warnings).toEqual([]);
    }
  });

  it('reads no map from a config without one, or from one that is not a map', () => {
    for (const grid of [undefined, {}, { placements: [] }, { placements: 'A' }]) {
      const out = resolvePlacements(graph([node('A', { row: 1 })]), grid);
      expect(out.nodes[0]!.placement).toEqual({ row: 1 });
    }
  });
});
