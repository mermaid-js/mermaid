// cspell:words wght
/**
 * `mermaid font-table` (D895): a `fontTables` entry (D645) from font files. Format 1 covers
 * printable ASCII and Latin-1; `ranges` adds blocks in format 2. Pure: the CLI reads the files
 * and passes Node's Brotli; `tools/gen-metrics` packs the built-in tables with `pack`.
 */
import type { FontRange, FontTable } from '@mermaid-js/core/text';
import { FontError, openFont, type Brotli, type Face, type Font } from './face.ts';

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

/**
 * The advances of `codes` in `face`, two base-36 digits each. A code point the font lacks, or
 * whose advance does not fit, takes what `issue` returns.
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
  /** Names of `RANGES` to add (format 2). */
  readonly ranges?: readonly string[];
}

export interface FontTableResult {
  readonly table: FontTable;
  /** For stderr: ignored options, missing glyphs. */
  readonly warnings: readonly string[];
}

const hex = (code: number): string => `U+${code.toString(16).toUpperCase().padStart(4, '0')}`;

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

/** One weight's columns: format 1 and each range. */
interface Columns {
  latin: string;
  ranges: string[];
}

function columns(
  face: Face,
  label: string,
  blocks: readonly (readonly [number, number])[],
  warnings: string[]
): Columns {
  const missing: number[] = [];
  const wide: number[] = [];
  // The measurer charges a character it has no advance for the mean a–z advance.
  let sum = 0;
  for (let c = 0x61; c <= 0x7a; c++) sum += Math.min(face.advance(c) ?? 0, MAX_ADVANCE);
  const other = Math.round(sum / 26);
  const fill = (code: number, kind: PackIssue): number => {
    (kind === 'missing' ? missing : wide).push(code);
    return kind === 'missing' ? other : MAX_ADVANCE;
  };
  const latin = pack(face, TABLE_CODES, fill);
  const ranges = blocks.map(([from, to]) =>
    pack(
      face,
      Array.from({ length: to - from + 1 }, (_, i) => from + i),
      fill
    )
  );
  if (missing.length)
    warnings.push(`${label}: no glyph for ${codeList(missing)}; measured as the mean a–z advance`);
  if (wide.length)
    warnings.push(`${label}: advance of ${codeList(wide)} over ${MAX_ADVANCE}; capped`);
  return { latin, ranges };
}

const hasWght = (font: Font): boolean => font.axes.some((a) => a.tag === 'wght');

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
  const at = (font: Font, w: number | undefined, label: string): Record<string, number> => {
    if (w === undefined) return {};
    if (hasWght(font)) return { wght: w };
    warnings.push(`the ${label} font has no wght axis; --weight ${w} is ignored`);
    return {};
  };
  if (bold) return [at(regular, r, 'regular'), at(bold, b, 'bold')];
  // One file: the bold column is a second instance of a variable font.
  if (!weights?.length || hasWght(regular))
    return [at(regular, r, 'regular'), b === undefined ? undefined : { wght: b }];
  warnings.push(`the regular font has no wght axis; --weight ${weights.join(',')} is ignored`);
  return [{}, undefined];
}

/** A font file's name, for messages, and its bytes. */
export interface FontFile {
  readonly name: string;
  readonly bytes: Uint8Array;
}

function open({ name, bytes }: FontFile, brotli: Brotli | undefined): Font {
  try {
    return openFont(bytes, brotli);
  } catch (e) {
    if (e instanceof FontError) throw new FontError(`${name}: ${e.message}`, { cause: e });
    throw e;
  }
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
  const regular = open(files.regular, brotli);
  const bold = files.bold && open(files.bold, brotli);
  const [atRegular, atBold] = locations(regular, bold, options.weights, warnings);
  const blocks = (options.ranges ?? []).map((name) => {
    const block = Object.hasOwn(RANGES, name) ? RANGES[name] : undefined;
    if (!block) throw new RangeError(`unknown range "${name}"`);
    return block;
  });
  const family = (options.family ?? regular.family ?? '').trim().toLowerCase();
  if (!family)
    throw new FontError(`${files.regular.name}: the font names no family; pass --family`);
  const rFace = regular.face(atRegular);
  const r = columns(rFace, 'regular', blocks, warnings);
  const b = atBold && columns((bold ?? regular).face(atBold), 'bold', blocks, warnings);
  const ranges = blocks.map(
    ([from, to], i): FontRange => ({
      from,
      to,
      regular: r.ranges[i] as string,
      ...(b ? { bold: b.ranges[i] as string } : {}),
    })
  );
  const table: FontTable = {
    format: blocks.length ? 2 : 1,
    family,
    ...(options.aliases?.length
      ? { aliases: options.aliases.map((a) => a.trim().toLowerCase()) }
      : {}),
    ...rFace.vertical,
    regular: r.latin,
    ...(b ? { bold: b.latin } : {}),
    ...(blocks.length ? { ranges } : {}),
  };
  return { table, warnings };
}
