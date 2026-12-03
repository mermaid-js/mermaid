/**
 * `@mermaid-js/shared/layout/placement`: an author's grid placement as `LayoutNode.placement` and
 * `LayoutGroup.placement` (D871). The only code that reads the syntax: a node's or subgraph's own
 * `row`, `column`, `horizontalAlign` and `verticalAlign` (flowchart and agentflow shape data) and
 * the `grid.placements` map, which every graph diagram reads through it.
 */
import { MermaidError } from '@mermaid-js/core';
import type { GridPlacement, LayoutGraph } from '@mermaid-js/core/layout';

/** Where a placement problem is reported to: a diagram's `ctx.warn`. */
export type PlacementWarn = (warning: { code: string; message: string }) => void;

/** What a diagram tells {@link withPlacements} about its ids and its inline syntax. */
export interface PlacementSources {
  /**
   * The id an author writes for the layout node or group `id`, which keys `grid.placements`;
   * the id itself by default. Undefined for an item the map cannot name.
   */
  readonly keyOf?: (id: string) => string | undefined;
  /** The inline shape data of a node or group (flowchart, agentflow). */
  readonly dataOf?: (id: string, group: boolean) => object | undefined;
  /** Whether the diagram knows a key of that shape data; with it, any other key warns. */
  readonly known?: (key: string, group: boolean) => boolean;
}

const HORIZONTAL: readonly unknown[] = ['left', 'center', 'right'];
const VERTICAL: readonly unknown[] = ['top', 'center', 'bottom'];

/** How v12 shows a coordinate it rejects: `"2"` (string), `1.5` (number), `null` (null). */
function shown(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value !== 'object' || value === null) return String(value);
  return Array.isArray(value) ? '[array]' : '[object]';
}

/**
 * The placement in `data` (a map entry or shape data): its own `row` and `column`, and an
 * alignment that is one of the names (another is dropped, as v12 dropped it). A coordinate that
 * is not a safe integer rejects the render with `GRID_INVALID_COORDINATE`, without coercion.
 */
function read(id: string, data: unknown): GridPlacement {
  const d = Object(data) as Record<string, unknown>;
  const p: GridPlacement = {};
  for (const field of ['row', 'column'] as const) {
    const value = d[field];
    if (!Object.hasOwn(d, field) || value === undefined) continue;
    if (!Number.isSafeInteger(value)) {
      const kind = value === null ? 'null' : typeof value;
      const message = `Invalid ${field} for placement "${id}": expected a safe integer; received ${shown(value)} (${kind}).`;
      const range = { start: 0, end: 0 };
      throw new MermaidError('SEMANTIC', message, {
        diagnostics: [{ severity: 'error', code: 'GRID_INVALID_COORDINATE', message, range }],
      });
    }
    p[field] = value as number;
  }
  if (HORIZONTAL.includes(d.horizontalAlign)) {
    p.horizontalAlign = d.horizontalAlign as GridPlacement['horizontalAlign'];
  }
  if (VERTICAL.includes(d.verticalAlign)) {
    p.verticalAlign = d.verticalAlign as GridPlacement['verticalAlign'];
  }
  return p;
}

/** `grid.placements` as occurrence lists by key; `__` keys are dropped, as v12's sanitiser did. */
function placementMap(config: object): Map<string, GridPlacement[]> {
  const raw = (config as { grid?: { placements?: unknown } }).grid?.placements;
  const map = new Map<string, GridPlacement[]>();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return map;
  for (const [key, value] of Object.entries(raw)) {
    if (key.startsWith('__')) continue;
    const list: unknown[] = Array.isArray(value) ? value : [value];
    map.set(
      key,
      list.map((entry, i) => read(Array.isArray(value) ? `${key}[${i}]` : key, entry))
    );
  }
  return map;
}

/**
 * `graph` with each node's and group's placement (D871), when `grid` lays it out: its own inline
 * values over its `grid.placements` entry, key by key. An id that occurs more than once takes the
 * map's array entries in graph order. Any other layout, and text output, gets `graph` unchanged.
 * A coordinate that is not a safe integer, in the map or inline, throws `GRID_INVALID_COORDINATE`;
 * a map key that names nothing warns `GRID_PLACEMENT_UNKNOWN_ID`, array entries past the last
 * occurrence `GRID_PLACEMENT_EXTRA`, and with `known` an unknown shape data key `GRID_UNKNOWN_KEY`.
 */
export function withPlacements(
  graph: LayoutGraph,
  config: object,
  warn: PlacementWarn,
  { keyOf = (id) => id, dataOf, known }: PlacementSources = {}
): LayoutGraph {
  if ((config as { layout?: unknown }).layout !== 'grid' || graph.grid !== undefined) return graph;
  const map = placementMap(config);
  const seen = new Map<string, number>();
  const place = <T extends { id: string; placement?: GridPlacement }>(item: T, group: boolean) => {
    const key = keyOf(item.id);
    const k = key === undefined ? 0 : (seen.get(key) ?? 0);
    if (key !== undefined) seen.set(key, k + 1);
    const data = dataOf?.(item.id, group);
    for (const name of known && data ? Object.keys(data) : []) {
      if (!known!(name, group))
        warn({
          code: 'GRID_UNKNOWN_KEY',
          message: `Unknown shape data key "${name}" on ${group ? 'subgraph' : 'node'} "${item.id}" with grid layout; ignored.`,
        });
    }
    const p = { ...(key === undefined ? undefined : map.get(key)?.[k]), ...read(item.id, data) };
    return Object.keys(p).length > 0 ? { ...item, placement: p } : item;
  };
  const nodes = graph.nodes.map((n) => place(n, false));
  const groups = graph.groups.map((g) => place(g, true));
  for (const [key, list] of map) {
    const n = seen.get(key) ?? 0;
    if (n === 0)
      warn({
        code: 'GRID_PLACEMENT_UNKNOWN_ID',
        message: `grid.placements names "${key}", which is no node or group; ignored.`,
      });
    else if (list.length > n)
      warn({
        code: 'GRID_PLACEMENT_EXTRA',
        message: `grid.placements has ${list.length} entries for "${key}", which occurs ${n} time(s); the last ${list.length - n} are ignored.`,
      });
  }
  return { ...graph, nodes, groups };
}
