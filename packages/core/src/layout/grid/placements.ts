/**
 * The `grid` engine's reading of an author's placements (D879): the only code that knows the
 * syntax. Diagrams copy inline values onto `LayoutNode.placement` and `LayoutGroup.placement`
 * unchecked; this checks them, adds the `grid.placements` map and reports what it ignores.
 */
import { MermaidError } from '../../pipeline/errors.ts';
import type { LayoutGraph, LayoutPlacement } from '../types.ts';

/** A placement after `resolvePlacements`: checked, with the map's entry merged in. */
export interface GridPlacement {
  /** A row track: a safe integer of any sign. Tracks are ordered, not offsets. */
  row?: number;
  /** A column track, as `row`. */
  column?: number;
  horizontalAlign?: 'left' | 'center' | 'right';
  verticalAlign?: 'top' | 'center' | 'bottom';
}

/** Where `resolvePlacements` reports an id it ignores: the engine's `ctx.warn`. */
export type PlacementWarn = (warning: { code: string; message: string }) => void;

/** The keys of the `grid` config section (D879); core's key check leaves the section open. */
export const GRID_CONFIG_KEYS: ReadonlySet<string> = new Set([
  'placements',
  'columns',
  'rowGap',
  'columnGap',
  'cellGap',
  'containerPadding',
  'titleGap',
  'horizontalAlign',
  'verticalAlign',
  'curve',
  'edgeCornerRadius',
  'lineHops',
]);

const HORIZONTAL: ReadonlySet<unknown> = new Set(['left', 'center', 'right']);
const VERTICAL: ReadonlySet<unknown> = new Set(['top', 'center', 'bottom']);

/**
 * How v12 shows a coordinate it rejects: `"2"` (string), `1.5` (number), `null` (null). Core's
 * config check turns a `null` in `grid.placements` into `NaN` (D879), so `NaN` shows as `null`.
 */
function shown(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value !== 'object' || value === null) return String(value);
  return Array.isArray(value) ? '[array]' : '[object]';
}

/** `GRID_INVALID_COORDINATE`, v12's message: the placement, the field, the value and its type. */
function invalid(id: string, field: string, given: unknown): MermaidError {
  const value = Number.isNaN(given) ? null : given;
  const kind = value === null ? 'null' : typeof value;
  const message = `Invalid ${field} for placement "${id}": expected a safe integer; received ${shown(value)} (${kind}).`;
  return new MermaidError('SEMANTIC', message, {
    diagnostics: [
      { severity: 'error', code: 'GRID_INVALID_COORDINATE', message, range: { start: 0, end: 0 } },
    ],
  });
}

/**
 * The placement in `data` (a map entry or a copied inline placement): its own `row` and `column`,
 * and an alignment that is one of the names (another is dropped, as v12 dropped it). A coordinate
 * that is not a safe integer throws, without coercion or rounding: `"2"`, `1.5`, `null`.
 */
function checked(id: string, data: unknown): GridPlacement {
  const d = Object(data) as Record<string, unknown>;
  const p: GridPlacement = {};
  for (const field of ['row', 'column'] as const) {
    const value = d[field];
    if (!Object.hasOwn(d, field) || value === undefined) continue;
    if (!Number.isSafeInteger(value)) throw invalid(id, field, value);
    p[field] = value as number;
  }
  if (HORIZONTAL.has(d.horizontalAlign)) {
    p.horizontalAlign = d.horizontalAlign as GridPlacement['horizontalAlign'];
  }
  if (VERTICAL.has(d.verticalAlign)) {
    p.verticalAlign = d.verticalAlign as GridPlacement['verticalAlign'];
  }
  return p;
}

const isMap = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * `grid.placements` as occurrence lists by key, every entry checked. Keys that start with `__`
 * are dropped first, as v12's config sanitiser dropped them; a map that is not an object is none.
 */
function placementMap(placements: unknown): Map<string, GridPlacement[]> {
  const map = new Map<string, GridPlacement[]>();
  if (!isMap(placements)) return map;
  for (const [key, value] of Object.entries(placements)) {
    if (key.startsWith('__')) continue;
    const list: unknown[] = Array.isArray(value) ? value : [value];
    map.set(
      key,
      list.map((entry, i) => checked(Array.isArray(value) ? `${key}[${i}]` : key, entry))
    );
  }
  return map;
}

/**
 * `graph` with each node's and group's placement resolved (D879): its inline values (as the
 * diagram copied them) over its `grid.placements` entry, key by key, checked, as a
 * {@link GridPlacement}; an item with neither has none. The map is keyed by
 * `LayoutPlacement.key`, else the item's id; an id that occurs more than once takes the array's
 * entries in graph order (nodes, then groups). `grid` is `ctx.config.grid`.
 *
 * Throws a `MermaidError` whose diagnostic is `GRID_INVALID_COORDINATE` for a `row` or `column`
 * that is not a safe integer, in the map (an entry for an unknown id included) or inline. Warns
 * `GRID_PLACEMENT_UNKNOWN_ID` for a map key no item has, and `GRID_PLACEMENT_EXTRA` for array
 * entries past the last occurrence; both are ignored. A `grid` key that is not one of
 * {@link GRID_CONFIG_KEYS} warns `CONFIG_UNKNOWN_KEY`, as core's key check would.
 */
export function resolvePlacements(
  graph: LayoutGraph,
  grid: unknown,
  warn: PlacementWarn = () => undefined
): LayoutGraph {
  // Core leaves `grid` open (D879), so the engine says what core says of an unknown key. A
  // `grid` that is no map has no keys to check, and no placements.
  const section = isMap(grid) ? grid : {};
  for (const key of Object.keys(section)) {
    if (!GRID_CONFIG_KEYS.has(key)) {
      warn({ code: 'CONFIG_UNKNOWN_KEY', message: `Unknown config key "grid.${key}"; ignored.` });
    }
  }
  const map = placementMap(section.placements);
  const seen = new Map<string, number>();
  const place = <T extends { id: string; placement?: LayoutPlacement }>(item: T): T => {
    const { placement: own, ...rest } = item;
    const key = own?.key ?? item.id;
    const k = seen.get(key) ?? 0;
    seen.set(key, k + 1);
    const p = { ...map.get(key)?.[k], ...checked(item.id, own) };
    return (Object.keys(p).length > 0 ? { ...rest, placement: p } : rest) as T;
  };
  const nodes = graph.nodes.map(place);
  const groups = graph.groups.map(place);
  for (const [key, list] of map) {
    const n = seen.get(key) ?? 0;
    if (n === 0) {
      warn({
        code: 'GRID_PLACEMENT_UNKNOWN_ID',
        message: `grid.placements names "${key}", which is no node or group of this diagram; ignored.`,
      });
    } else if (list.length > n) {
      warn({
        code: 'GRID_PLACEMENT_EXTRA',
        message: `grid.placements has ${list.length} entries for "${key}", which occurs ${n} time(s); the last ${list.length - n} are ignored.`,
      });
    }
  }
  return { ...graph, nodes, groups };
}
