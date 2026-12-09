// cspell:words glyf hhea hmtx loca OTTO sfnt woff ttcf
/**
 * The tables of a font file (D895): TrueType or OpenType (CFF) as they are, WOFF2 decompressed
 * with the Brotli function the caller passes (Node's built-in one in the CLI). Pure: no `node:`
 * module, so `tools/gen-metrics` and the specs read fonts with the same code as the CLI.
 */

/**
 * Decompresses Brotli data, failing when it holds more than `maxLength` bytes; the CLI passes
 * `zlib.brotliDecompressSync` with `maxOutputLength`. The reader asks for no more than the WOFF2
 * table directory declares, which itself must fit in the header's `totalSfntSize`.
 */
export type Brotli = (data: Uint8Array, maxLength: number) => Uint8Array;

/** A font file this reader cannot read; the CLI reports it as a usage error. */
export class FontError extends Error {}

/** A font's tables by tag. */
export interface Sfnt {
  readonly tables: ReadonlyMap<string, DataView>;
  /** WOFF2's transformed `glyf` table (its streams), when the file has one. */
  readonly woff2Glyf?: DataView;
}

const TRUE_TYPE = 0x00010000;
const APPLE_TRUE = 0x74727565; // 'true'
const OTTO = 0x4f54544f; // 'OTTO', CFF outlines
const WOFF2 = 0x774f4632; // 'wOF2'
const WOFF = 0x774f4646; // 'wOFF'
const COLLECTION = 0x74746366; // 'ttcf'

const tagAt = (view: DataView, at: number): string =>
  String.fromCharCode(
    view.getUint8(at),
    view.getUint8(at + 1),
    view.getUint8(at + 2),
    view.getUint8(at + 3)
  );

const viewOf = (bytes: Uint8Array): DataView =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** The tables of a TrueType or OpenType file's table directory. */
function sfntTables(view: DataView): Sfnt {
  const tables = new Map<string, DataView>();
  const count = view.getUint16(4);
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16;
    const offset = view.getUint32(at + 8);
    const length = view.getUint32(at + 12);
    if (offset + length > view.byteLength) throw new FontError('the font file is truncated');
    tables.set(tagAt(view, at), new DataView(view.buffer, view.byteOffset + offset, length));
  }
  return { tables };
}

// WOFF2's known table tags, by the index its directory stores (WOFF2 §5.1).
// cspell:disable
const KNOWN_TAGS = (
  'cmap head hhea hmtx maxp name OS/2 post cvt_ fpgm glyf loca prep CFF_ VORG EBDT EBLC gasp ' +
  'hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL ' +
  'SVG_ sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx ' +
  'opbd prop trak Zapf Silf Glat Gloc Feat Sill'
)
  .split(' ')
  .map((t) => t.replace('_', ' '));
// cspell:enable
const ARBITRARY_TAG = 0x3f;
const MAX_UINT32 = 0xffffffff;
const WOFF2_HEADER = 48;

/** A cursor over a view, for WOFF2's variable-length directory. */
export class Reader {
  constructor(
    readonly view: DataView,
    public at = 0
  ) {}
  u8(): number {
    return this.view.getUint8(this.at++);
  }
  u16(): number {
    const v = this.view.getUint16(this.at);
    this.at += 2;
    return v;
  }
  /** A signed integer of `size` bytes. */
  int(size: 1 | 2 | 4): number {
    const at = this.at;
    this.at += size;
    if (size === 1) return this.view.getInt8(at);
    return size === 2 ? this.view.getInt16(at) : this.view.getInt32(at);
  }
  /** UIntBase128 (WOFF2 §4.1). */
  base128(): number {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const byte = this.u8();
      if (i === 0 && byte === 0x80) break;
      value = value * 128 + (byte & 0x7f);
      if ((byte & 0x80) === 0) return value <= MAX_UINT32 ? value : this.malformed();
    }
    return this.malformed();
  }
  private malformed(): never {
    throw new FontError('the WOFF2 table directory is malformed');
  }
  /** 255UInt16 (WOFF2 §4.2). */
  u255(): number {
    const code = this.u8();
    if (code === 253) return this.u16();
    if (code === 255) return this.u8() + 253;
    if (code === 254) return this.u8() + 506;
    return code;
  }
}

interface Woff2Entry {
  tag: string;
  length: number;
  transformed: boolean;
}

/** The entries of a WOFF2 table directory and where the directory ends. */
function woff2Directory(view: DataView): { entries: Woff2Entry[]; end: number } {
  const r = new Reader(view, WOFF2_HEADER);
  const entries: Woff2Entry[] = [];
  for (let i = view.getUint16(12); i > 0; i--) {
    const flags = r.u8();
    const known = flags & ARBITRARY_TAG;
    let tag = KNOWN_TAGS[known] ?? '';
    if (known === ARBITRARY_TAG) {
      tag = tagAt(view, r.at);
      r.at += 4;
    }
    const version = flags >> 6;
    const origLength = r.base128();
    // glyf and loca are transformed at version 0, every other table at any other version.
    const transformed = tag === 'glyf' || tag === 'loca' ? version === 0 : version !== 0;
    const length = transformed ? r.base128() : origLength;
    entries.push({ tag, length, transformed });
  }
  return { entries, end: r.at };
}

/** Rebuilds a plain `hmtx` (advances, side bearings 0) from WOFF2's transformed one. */
function plainHmtx(transformed: DataView, numHMetrics: number): DataView {
  const out = new DataView(new ArrayBuffer(numHMetrics * 4));
  for (let g = 0; g < numHMetrics; g++) out.setUint16(g * 4, transformed.getUint16(1 + g * 2));
  return out;
}

function woff2Tables(view: DataView, brotli: Brotli | undefined): Sfnt {
  if (!brotli) throw new FontError('WOFF2 needs a Brotli decompressor');
  if (view.getUint32(4) === COLLECTION) throw new FontError('font collections are not supported');
  // The compressed stream starts where the directory ends, and must lie within the file.
  const { entries, end } = woff2Directory(view);
  const size = view.getUint32(20);
  if (end + size > view.byteLength) throw new FontError('the WOFF2 data is truncated');
  const compressed = new Uint8Array(view.buffer, view.byteOffset + end, size);
  // The tables are decompressed back to back: no more than their declared lengths, and those
  // no more than the font the header says the file holds.
  const declared = entries.reduce((sum, e) => sum + e.length, 0);
  if (declared > view.getUint32(16))
    throw new FontError('the WOFF2 table directory declares more data than the font holds');
  let data: Uint8Array;
  try {
    data = brotli(compressed, declared);
  } catch (e) {
    throw new FontError('the WOFF2 data does not decompress', { cause: e });
  }
  const tables = new Map<string, DataView>();
  let at = 0;
  for (const { tag, length } of entries) {
    if (at + length > data.byteLength) throw new FontError('the WOFF2 data is truncated');
    tables.set(tag, new DataView(data.buffer, data.byteOffset + at, length));
    at += length;
  }
  const hmtx = entries.find((e) => e.tag === 'hmtx');
  const hhea = tables.get('hhea');
  if (hmtx?.transformed && hhea)
    tables.set('hmtx', plainHmtx(tables.get('hmtx') as DataView, hhea.getUint16(34)));
  const glyf = entries.find((e) => e.tag === 'glyf');
  if (!glyf?.transformed) return { tables };
  const woff2Glyf = tables.get('glyf');
  tables.delete('glyf');
  tables.delete('loca');
  return { tables, woff2Glyf };
}

/** The tables of a TTF, OTF or WOFF2 file, or a `FontError` that says why there are none. */
export function readSfnt(bytes: Uint8Array, brotli?: Brotli): Sfnt {
  if (bytes.byteLength < 12) throw new FontError('not a font file');
  const view = viewOf(bytes);
  const signature = view.getUint32(0);
  try {
    if (signature === TRUE_TYPE || signature === APPLE_TRUE || signature === OTTO)
      return sfntTables(view);
    if (signature === WOFF2) return woff2Tables(view, brotli);
  } catch (e) {
    if (e instanceof FontError) throw e;
    throw new FontError('the font file is malformed', { cause: e });
  }
  if (signature === WOFF) throw new FontError('WOFF 1 is not supported; use WOFF2, TTF or OTF');
  if (signature === COLLECTION) throw new FontError('font collections are not supported');
  throw new FontError('not a TTF, OTF or WOFF2 font');
}
