// cspell:words hhea
// Integrator font tables (D645): checks the entries and builds their table measurer. Loaded only
// when `fontTables` is set, so it costs the static bundle nothing (R-PERF-1).
import { MermaidError } from '../pipeline/errors.ts';
import { familyNames } from './fonts.ts';
import {
  builtInRow,
  tableMeasurerWith,
  type Ranges,
  type Row,
  type SliceMeasurer,
} from './table.ts';

/**
 * Advances for the code points `from` to `to` (both included, past Latin-1 and within the BMP),
 * packed as in `FACES`: two base-36 digits each (D895). Without `bold`, bold text uses `regular`.
 */
export interface FontRange {
  readonly from: number;
  readonly to: number;
  readonly regular: string;
  readonly bold?: string;
}

/**
 * A font table an integrator adds (D645): the family, the names also measured with it, hhea
 * ascent, descent and line gap in thousandths of an em, and the regular and bold advances packed
 * as in `FACES`. Without `bold`, bold text uses the regular advances. Format 2 adds `ranges`,
 * advances for more blocks (D895); characters outside them are measured as in format 1.
 */
export interface FontTable {
  readonly format: 1 | 2;
  readonly family: string;
  readonly aliases?: readonly string[];
  readonly ascent: number;
  readonly descent: number;
  readonly lineGap: number;
  readonly regular: string;
  readonly bold?: string;
  /** Format 2 only. Where ranges overlap, the first one that has a code point wins. */
  readonly ranges?: readonly FontRange[];
}

export interface TableMeasurerOptions {
  /** Looked up before the built-in tables, in order; the first table with a name wins. */
  readonly faces?: readonly FontTable[];
}

/** Advances per weight: printable ASCII and Latin-1 from U+00A0, two base-36 digits each. */
const DIGITS = (0x7f - 0x20 + 0x100 - 0xa0) * 2;
const RE_PACKED = /^[0-9a-z]*$/i;

/** One family name as `familyNames` gives it (unquoted, trimmed, lower case), or undefined. */
function familyName(name: unknown): string | undefined {
  const names = typeof name === 'string' ? familyNames(name) : [];
  return names.length === 1 ? names[0] : undefined;
}

function isPacked(value: unknown, digits = DIGITS): value is string {
  return typeof value === 'string' && value.length === digits && RE_PACKED.test(value);
}

type Entry = Partial<Record<keyof FontTable, unknown>>;

const isNumber = (v: unknown): boolean => typeof v === 'number' && v >= 0 && v < Infinity;
const NUMBER = 'a number, 0 or more';
const PACKED = `${DIGITS} base-36 digits`;
// Each field's check and what it must be, in the order they are checked.
const FIELDS: readonly [keyof FontTable, (v: unknown) => unknown, string][] = [
  ['format', (v) => v === 1 || v === 2, '1 or 2'],
  ['family', familyName, 'one family name'],
  [
    'aliases',
    (v) => v === undefined || (Array.isArray(v) && v.every(familyName)),
    'a list of family names',
  ],
  ['ascent', isNumber, NUMBER],
  ['descent', isNumber, NUMBER],
  ['lineGap', isNumber, NUMBER],
  ['regular', isPacked, PACKED],
  ['bold', (v) => v === undefined || isPacked(v), PACKED],
];

// Range bounds: past Latin-1, which format 1 covers, and within the BMP, which the measurer
// reads by UTF-16 code unit.
const RANGE_FROM = 0x100;
const RANGE_TO = 0xffff;
const RANGE = `a list of { from, to, regular, bold? } with ${RANGE_FROM} <= from <= to <= ${RANGE_TO} and two base-36 digits per code point`;

const isBound = (v: unknown): v is number =>
  Number.isInteger(v) && (v as number) >= RANGE_FROM && (v as number) <= RANGE_TO;

/** Whether `v` is one well-formed range. */
function isRange(v: unknown): boolean {
  const r = (v ?? {}) as Partial<Record<keyof FontRange, unknown>>;
  if (!isBound(r.from) || !isBound(r.to) || r.from > r.to) return false;
  const digits = (r.to - r.from + 1) * 2;
  return isPacked(r.regular, digits) && (r.bold === undefined || isPacked(r.bold, digits));
}

/** The index of the first malformed range of a format 2 entry, -1 for none, or 'list'. */
function badRange(ranges: unknown): number | 'list' {
  return Array.isArray(ranges) ? ranges.findIndex((r) => !isRange(r)) : 'list';
}

/** The advances of well-formed `ranges` by code point, for one weight. */
function rangeMap(ranges: readonly FontRange[], weight: 'regular' | 'bold'): Map<number, number> {
  const out = new Map<number, number>();
  for (const r of ranges) {
    const packed = r[weight] ?? r.regular;
    for (let c = r.from; c <= r.to; c++) {
      const at = (c - r.from) * 2;
      if (!out.has(c)) out.set(c, parseInt(packed.slice(at, at + 2), 36));
    }
  }
  return out;
}

/** What is wrong with `e`'s ranges, or undefined when nothing is. */
function rangesProblem(e: Entry): string | undefined {
  if (e.format === 1)
    return e.ranges === undefined ? undefined : 'ranges must be absent in format 1';
  const bad = badRange(e.ranges);
  if (bad === -1) return undefined;
  return bad === 'list' ? `ranges must be ${RANGE}` : `ranges[${bad}] must be ${RANGE}`;
}

/** A row, its names, and the key that identifies its measurements, of a checked entry. */
type Checked = [names: string[], row: Row, key: unknown];

/** `entry` as a row and its names, or a `SEMANTIC` `MermaidError` naming the entry and what is wrong. */
function checked(entry: FontTable, i: number): Checked {
  // An integrator's value: anything at all, whatever its type says.
  const e = ((entry as unknown) ?? {}) as Entry;
  const name = typeof e.family === 'string' ? ` ("${e.family}")` : '';
  const fail = (problem: string): never => {
    throw new MermaidError('SEMANTIC', `Font table ${i}${name}: ${problem}.`);
  };
  for (const [key, ok, what] of FIELDS) if (!ok(e[key])) fail(`${key} must be ${what}`);
  const problem = rangesProblem(e);
  if (problem) fail(problem);
  const { family, aliases = [], ascent, descent, lineGap, ranges = [] } = entry;
  const regular = entry.regular.toLowerCase();
  const names = [family, ...aliases].map(familyName) as string[];
  const bold = entry.bold?.toLowerCase() ?? regular;
  const row: Row = [ascent, descent, lineGap, regular, bold];
  if (!ranges.length) return [names, row, [names, row]];
  const maps: Ranges = [rangeMap(ranges, 'regular'), rangeMap(ranges, 'bold')];
  // Maps have no JSON: the key holds their entries.
  const key = [names, row, maps.map((m) => [...m])];
  return [names, [ascent, descent, lineGap, regular, bold, maps], key];
}

/** FNV-1a (32-bit) of `text` in base 36, the same on every host (R-ARCH-6). */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/**
 * A table measurer (DESIGN §5.1, D645) that looks a family up in `faces` (by family and
 * aliases), then in the built-in tables and their aliases (D644), then falls back to Arial.
 * Its `id` is `table` without faces and `table:<hash of the faces>` with them (R-ARCH-6).
 * Throws `MermaidError { code: 'SEMANTIC' }` naming the first malformed entry.
 */
export function createTableMeasurer(options: TableMeasurerOptions = {}): SliceMeasurer {
  const { faces: list = [] } = options;
  if (!Array.isArray(list)) throw new MermaidError('SEMANTIC', 'Font tables must be a list.');
  const rows: Checked[] = list.map(checked);
  const given = new Map<string, Row>();
  for (const [names, row] of rows) for (const n of names) if (!given.has(n)) given.set(n, row);
  return tableMeasurerWith(
    (name) => given.get(name) ?? builtInRow(name),
    rows.length ? `table:${hash(JSON.stringify(rows.map(([, , key]) => key)))}` : 'table'
  );
}
