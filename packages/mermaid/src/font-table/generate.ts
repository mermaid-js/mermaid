// cspell:words wght
/**
 * `mermaid font-table` (D895): a `fontTables` entry (D645) from font files. Format 1 covers
 * printable ASCII and Latin-1; `ranges` adds blocks in format 2. Pure: the CLI reads the files
 * and passes Node's Brotli; `tools/gen-metrics` packs the built-in tables with `pack`.
 */
import type { FontRange, FontTable } from '@mermaid-js/core/text';
import { FontError, openFont, type Axis, type Brotli, type Face, type Font } from './face.ts';

export { FontError } from './face.ts';

/** Code points in a format 1 table: printable ASCII (0x20–0x7E), then Latin-1 (0xA0–0xFF). */
export const TABLE_CODES: readonly number[] = [
  ...Array.from({ length: 0x7f - 0x20 }, (_, i) => 0x20 + i),
  ...Array.from({ length: 0x100 - 0xa0 }, (_, i) => 0xa0 + i),
];

/** The blocks `--ranges` can add, by name. */
export const RANGES: Readonly<Record<string, readonly [from: number, to: number]>> = {
  'latin-ext': [0x100, 0x24f],
  greek: [0x370, 0x3ff],
  cyrillic: [0x400, 0x4ff],
};

// Measured as zero-width by the table measurer whatever the font says.
const SOFT_HYPHEN = 0xad;
// Two base-36 digits.
const MAX_ADVANCE = 36 * 36 - 1;

/** Why `pack` could not take a code point's advance from the font. */
export type PackIssue = 'missing' | 'too wide';

const hex = (code: number): string => `U+${code.toString(16).toUpperCase().padStart(4, '0')}`;

/**
 * The advances of `codes` in `face`, two base-36 digits each, so at most 1295 thousandths of an
 * em. A code point the font lacks, or whose advance does not fit, takes what `issue` returns.
 * Throws a `FontError` for a negative advance.
 */
export function pack(
  face: Face,
  codes: readonly number[],
  issue: (code: number, kind: PackIssue) => number
): string {
  let out = '';
  for (const code of codes) {
    let w = code === SOFT_HYPHEN ? 0 : face.advance(code);
    if (w === undefined) w = issue(code, 'missing');
    else if (w < 0) throw new FontError(`${hex(code)} has a negative advance (${w})`);
    else if (w > MAX_ADVANCE) w = issue(code, 'too wide');
    out += w.toString(36).padStart(2, '0');
  }
  return out;
}

export interface FontTableOptions {
  /** The family; else the name table's. */
  readonly family?: string;
  readonly aliases?: readonly string[];
  /** `wght` of the regular column and of the bold one, for variable fonts. */
  readonly weights?: readonly number[];
  /** Names of `RANGES` to add (format 2); a name given twice adds its block once. */
  readonly ranges?: readonly string[];
}

export interface FontTableResult {
  readonly table: FontTable;
  /** For stderr: ignored or clamped options, missing glyphs, capped advances. */
  readonly warnings: readonly string[];
}

/** `codes` as a short list of hex code points and runs. */
function codeList(codes: readonly number[]): string {
  const runs: [number, number][] = [];
  for (const c of codes) {
    const last = runs.at(-1);
    if (last && last[1] === c - 1) last[1] = c;
    else runs.push([c, c]);
  }
  return runs.map(([a, b]) => (a === b ? hex(a) : `${hex(a)}–${hex(b)}`)).join(', ');
}

const A_TO_Z = Array.from({ length: 26 }, (_, i) => 0x61 + i);
// Unicode's unassigned code points (General_Category Cn): no font has them, so no warning.
const UNASSIGNED = /^\p{Cn}$/u;
const HALF_EM = 500;

/** The rounded mean of positive advances `face` has for `codes`, capped as in the table. */
function meanAdvance(face: Face, codes: readonly number[]): number | undefined {
  let sum = 0;
  let n = 0;
  for (const code of codes) {
    const w = code === SOFT_HYPHEN ? undefined : face.advance(code);
    if (w === undefined || w <= 0) continue;
    sum += Math.min(w, MAX_ADVANCE);
    n++;
  }
  return n ? Math.round(sum / n) : undefined;
}

/**
 * What a code point the font lacks is measured as, and how that was found: the mean a–z
 * advance, as the measurer charges a character it has no advance for; for a font without a–z
 * (a Cyrillic subset, say), the mean of the advances it has among `codes`; for a font with none
 * of them, half an em. Never 0.
 */
function fallback(face: Face, codes: readonly number[]): [units: number, how: string] {
  const az = meanAdvance(face, A_TO_Z);
  if (az !== undefined) return [az, 'the mean a–z advance'];
  const mean = meanAdvance(face, codes);
  if (mean !== undefined) return [mean, 'the mean advance of the characters it has'];
  return [HALF_EM, 'half an em'];
}

/** One weight's columns: format 1 and each range. */
interface Columns {
  latin: string;
  ranges: string[];
}

function columns(
  face: Face,
  label: string,
  blocks: readonly (readonly number[])[],
  warnings: string[]
): Columns {
  const missing: number[] = [];
  const wide: number[] = [];
  const [other, how] = fallback(face, [...TABLE_CODES, ...blocks.flat()]);
  const fill = (code: number, kind: PackIssue): number => {
    if (kind === 'too wide') wide.push(code);
    else if (!UNASSIGNED.test(String.fromCodePoint(code))) missing.push(code);
    return kind === 'missing' ? other : MAX_ADVANCE;
  };
  const latin = pack(face, TABLE_CODES, fill);
  const ranges = blocks.map((codes) => pack(face, codes, fill));
  if (missing.length)
    warnings.push(`${label}: no glyph for ${codeList(missing)}; measured as ${how}`);
  if (wide.length)
    warnings.push(
      `${label}: advance of ${codeList(wide)} over ${MAX_ADVANCE}, the most a table holds; capped`
    );
  return { latin, ranges };
}

const wghtAxis = (font: Font): Axis | undefined => font.axes.find((a) => a.tag === 'wght');

/** The `wght` location of `w` in `font`: clamped to the axis with a warning, none without one. */
function weightAt(
  font: Font,
  w: number | undefined,
  label: string,
  warnings: string[]
): Record<string, number> {
  if (w === undefined) return {};
  const axis = wghtAxis(font);
  if (!axis) {
    warnings.push(`the ${label} font has no wght axis; --weight ${w} is ignored`);
    return {};
  }
  const clamped = Math.min(axis.max, Math.max(axis.min, w));
  if (clamped !== w) {
    const range = `${axis.min}–${axis.max}`;
    warnings.push(
      `${label}: --weight ${w} is outside the wght axis (${range}); measured at ${clamped}`
    );
  }
  return { wght: clamped };
}

/**
 * The `wght` locations of the regular and bold faces; none for bold when there is no bold font
 * and no second weight of a variable regular font.
 */
function locations(
  regular: Font,
  bold: Font | undefined,
  weights: readonly number[] | undefined,
  warnings: string[]
): [Record<string, number>, Record<string, number> | undefined] {
  const [r, b] = weights ?? [];
  if (bold) return [weightAt(regular, r, 'regular', warnings), weightAt(bold, b, 'bold', warnings)];
  // One file: the bold column is a second instance of a variable font.
  if (!weights?.length || wghtAxis(regular))
    return [
      weightAt(regular, r, 'regular', warnings),
      b === undefined ? undefined : weightAt(regular, b, 'bold', warnings),
    ];
  warnings.push(`the regular font has no wght axis; --weight ${weights.join(',')} is ignored`);
  return [{}, undefined];
}

/** A font file's name, for messages, and its bytes. */
export interface FontFile {
  readonly name: string;
  readonly bytes: Uint8Array;
}

/** `step()`, with a `FontError` it throws prefixed with the file's name. */
function named<T>(file: FontFile, step: () => T): T {
  try {
    return step();
  } catch (e) {
    if (e instanceof FontError) throw new FontError(`${file.name}: ${e.message}`, { cause: e });
    throw e;
  }
}

/** The code points of each range `names` names, once each, in order. */
function rangeCodes(names: readonly string[] | undefined): number[][] {
  return [...new Set(names)].map((name) => {
    const block = Object.hasOwn(RANGES, name) ? RANGES[name] : undefined;
    if (!block) throw new RangeError(`unknown range "${name}"`);
    const [from, to] = block;
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  });
}

/** One weight of one file. */
interface Weight {
  readonly file: FontFile;
  readonly font: Font;
  readonly location: Record<string, number>;
  readonly label: string;
}

/** The face and the columns of `weight`; errors name its file. */
function measure(
  weight: Weight,
  blocks: readonly number[][],
  warnings: string[]
): { face: Face; columns: Columns } {
  const { file, font, location, label } = weight;
  return named(file, () => {
    if (Object.keys(location).length)
      for (const note of font.notes) warnings.push(`${file.name}: ${note}`);
    const face = font.face(location);
    return { face, columns: columns(face, label, blocks, warnings) };
  });
}

/**
 * A `fontTables` entry from a regular font file and an optional bold one. Throws a `FontError`
 * that names a file it cannot read.
 */
export function fontTable(
  files: { readonly regular: FontFile; readonly bold?: FontFile },
  options: FontTableOptions,
  brotli?: Brotli
): FontTableResult {
  const warnings: string[] = [];
  const open = (file: FontFile): Font => named(file, () => openFont(file.bytes, brotli));
  const regular = { file: files.regular, font: open(files.regular) };
  const bold = files.bold ? { file: files.bold, font: open(files.bold) } : undefined;
  const [atRegular, atBold] = locations(regular.font, bold?.font, options.weights, warnings);
  const blocks = rangeCodes(options.ranges);
  const family = (options.family ?? regular.font.family ?? '').trim().toLowerCase();
  if (!family)
    throw new FontError(`${files.regular.name}: the font names no family; pass --family`);
  const r = measure({ ...regular, location: atRegular, label: 'regular' }, blocks, warnings);
  const b =
    atBold && measure({ ...(bold ?? regular), location: atBold, label: 'bold' }, blocks, warnings);
  const ranges = blocks.map(
    (codes, i): FontRange => ({
      from: codes[0] as number,
      to: codes.at(-1) as number,
      regular: r.columns.ranges[i] as string,
      ...(b ? { bold: b.columns.ranges[i] as string } : {}),
    })
  );
  const table: FontTable = {
    format: blocks.length ? 2 : 1,
    family,
    ...(options.aliases?.length
      ? { aliases: options.aliases.map((a) => a.trim().toLowerCase()) }
      : {}),
    ...r.face.vertical,
    regular: r.columns.latin,
    ...(b ? { bold: b.columns.latin } : {}),
    ...(blocks.length ? { ranges } : {}),
  };
  return { table, warnings };
}
