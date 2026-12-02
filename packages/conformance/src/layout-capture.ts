/**
 * v12's side of the layout specs that run over a corpus (D863, #1615), read from the capture's
 * `layout` field (`capture/format.ts`) instead of a live `mermaid@12`.
 *
 * A type with such specs describes them in `<type>/layout-capture.ts`, exporting
 * `layoutCapture` ({@link LayoutCapture}): the runs the specs make (their items, and the
 * settings each is compared under, a clock, a time zone or a config) and how v12's values are
 * read for one item. The specs take their items from the same runs, so a corpus change leaves
 * them uncaptured and they fail as stale until `pnpm capture:v12 <type>` runs.
 *
 * A line no run holds has `layout: null`; reading it ({@link layoutV12}) fails as stale. A run
 * with settings writes a field per setting, `layout@<name>=<value>;…`, and no plain field.
 * A number JSON cannot hold (`NaN`, `±Infinity`, which v12 drew in places) is written as
 * `{"$number": "NaN"}` and read back as the number.
 *
 * Loads no v12: the command passes the oracle in.
 */
import {
  loadCapture,
  StaleCaptureError,
  captureCommand,
  CAPTURED_V12_DIR,
} from './capture/reader.ts';
import type { CapturedLayout, Setting } from './capture/format.ts';
import type { Oracle } from './oracle.ts';
import type { CorpusItem } from './types.ts';

/** One run of a type's layout specs: the items it compares, under each of its settings. */
export interface LayoutRun {
  items(): Promise<CorpusItem[]>;
  /** The settings the items are compared under; the plain field when left out. */
  settings?: readonly Setting[];
}

/** What a type's `layout-capture.ts` exports as `layoutCapture`. */
export interface LayoutCapture {
  runs: readonly LayoutRun[];
  /**
   * v12's values for `item` (under `setting`, for a run with settings): plain JSON, only what
   * the specs compare, and never null (a rejection is a value of its own).
   */
  v12(item: CorpusItem, oracle: Oracle, setting?: Setting): Promise<CapturedLayout>;
}

/** The runs with their items read: each run's sources by id. */
export type LayoutPlan = readonly {
  sources: ReadonlyMap<string, string>;
  settings?: readonly Setting[];
}[];

/** Every item of every run, in run order. */
export async function layoutItems(capture: LayoutCapture): Promise<CorpusItem[]> {
  const items: CorpusItem[] = [];
  for (const run of capture.runs) items.push(...(await run.items()));
  return items;
}

/** The runs' items, read once for a type's capture. */
export async function planLayout(capture: LayoutCapture): Promise<LayoutPlan> {
  return Promise.all(
    capture.runs.map(async (run) => ({
      sources: new Map((await run.items()).map((i) => [i.id, i.source])),
      ...(run.settings ? { settings: run.settings } : {}),
    }))
  );
}

/** The tag a number JSON cannot hold is written under. */
const NUMBER = '$number';

/** `value` with each non-finite number tagged, so that JSON keeps it. */
function encode(value: unknown): unknown {
  if (typeof value === 'number')
    return Number.isFinite(value) ? value : { [NUMBER]: String(value) };
  if (Array.isArray(value)) return value.map(encode);
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encode(v)]));
  return value;
}

/** `value` with each tagged number read back. */
function decode(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decode);
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value);
    if (entries.length === 1 && entries[0]![0] === NUMBER) return Number(entries[0]![1]);
    return Object.fromEntries(entries.map(([k, v]) => [k, decode(v)]));
  }
  return value;
}

/** A line's layout fields: the plain one (`undefined`: none), and one per setting. */
export interface LayoutFields {
  plain: CapturedLayout | undefined;
  at: (readonly [Setting, CapturedLayout])[];
}

/** `item`'s layout fields: v12's values for each run that holds it, `null` where none does. */
export async function captureLayout(
  item: CorpusItem,
  oracle: Oracle,
  capture: LayoutCapture,
  plan: LayoutPlan
): Promise<LayoutFields> {
  const runs = plan.filter((run) => run.sources.get(item.id) === item.source);
  if (runs.length === 0) return { plain: null, at: [] };
  const read = async (setting?: Setting): Promise<CapturedLayout> => {
    const value = await capture.v12(item, oracle, setting);
    if (value === null) throw new Error(`"${item.id}": v12 gave no layout`);
    return encode(value) as CapturedLayout;
  };
  const fields: LayoutFields = { plain: undefined, at: [] };
  const seen = new Set<string>();
  for (const run of runs) {
    if (!run.settings) {
      fields.plain ??= await read();
      continue;
    }
    for (const setting of run.settings) {
      const key = JSON.stringify(Object.entries(setting).sort());
      if (seen.has(key)) continue;
      seen.add(key);
      fields.at.push([setting, await read(setting)]);
    }
  }
  return fields;
}

/** v12's layout values for a type's layout specs, from its capture. Every read can throw stale. */
export interface LayoutV12 {
  /** v12's values for the item. */
  get(item: CorpusItem): Readonly<Record<string, unknown>>;
  /** v12's values for the item under `setting`. */
  getAt(item: CorpusItem, setting: Setting): Readonly<Record<string, unknown>>;
}

/** `type`'s layout values, from `captured/v12/` unless `dir` says. */
export function layoutV12(type: string, { dir = CAPTURED_V12_DIR } = {}): LayoutV12 {
  const capture = loadCapture(type, { dir });
  const run = `run \`${captureCommand(type)}\` in packages/conformance`;
  const held = (item: CorpusItem, value: CapturedLayout): Readonly<Record<string, unknown>> => {
    if (value === null)
      throw new StaleCaptureError(`"${item.id}" has no layout in ${type}.jsonl: ${run}`);
    return decode(value) as Readonly<Record<string, unknown>>;
  };
  return {
    get: (item) => held(item, capture.get(item, 'layout')),
    getAt: (item, setting) => held(item, capture.getAt(item, 'layout', setting)),
  };
}
