// cspell:words cmap fvar glyf gvar hhea hmtx loca maxp sfnt wght

/** An sfnt (TrueType) file of `tables`, in the order given. */
export function buildSfnt(tables: readonly (readonly [string, Uint8Array])[]): Uint8Array {
  const dirSize = 12 + tables.length * 16;
  const padded = (n: number): number => (n + 3) & ~3;
  const total = tables.reduce((n, [, t]) => n + padded(t.byteLength), dirSize);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, tables.length);
  let at = dirSize;
  tables.forEach(([tag, t], i) => {
    for (let k = 0; k < 4; k++) view.setUint8(12 + i * 16 + k, tag.charCodeAt(k));
    view.setUint32(12 + i * 16 + 8, at);
    view.setUint32(12 + i * 16 + 12, t.byteLength);
    out.set(t, at);
    at += padded(t.byteLength);
  });
  return out;
}

const bytesOf = (view: DataView): Uint8Array => new Uint8Array(view.buffer);

// Builds a minimal sfnt with head, hhea, hmtx and a format 4 cmap. Glyph widths and the
// code-to-glyph mapping are given directly, so expected advances are known literals. `tables`
// adds more.
export function buildFont(opts: {
  unitsPerEm: number;
  ascender: number;
  descender: number;
  lineGap: number;
  advances: readonly number[]; // by glyph id; numHMetrics = advances.length
  segments: readonly { start: number; end: number; delta: number }[];
  tables?: readonly (readonly [string, Uint8Array])[];
}): Uint8Array {
  const head = new DataView(new ArrayBuffer(54));
  head.setUint16(18, opts.unitsPerEm);
  const hhea = new DataView(new ArrayBuffer(36));
  hhea.setInt16(4, opts.ascender);
  hhea.setInt16(6, opts.descender);
  hhea.setInt16(8, opts.lineGap);
  hhea.setUint16(34, opts.advances.length);
  const hmtx = new DataView(new ArrayBuffer(opts.advances.length * 4));
  opts.advances.forEach((a, i) => hmtx.setUint16(i * 4, a));
  const segments = [...opts.segments, { start: 0xffff, end: 0xffff, delta: 1 }];
  const segX2 = segments.length * 2;
  const sub = new DataView(new ArrayBuffer(16 + segX2 * 4));
  sub.setUint16(0, 4);
  sub.setUint16(2, sub.byteLength);
  sub.setUint16(6, segX2);
  segments.forEach((s, i) => {
    sub.setUint16(14 + i * 2, s.end);
    sub.setUint16(16 + segX2 + i * 2, s.start);
    sub.setInt16(16 + segX2 * 2 + i * 2, s.delta);
    sub.setUint16(16 + segX2 * 3 + i * 2, 0);
  });
  const cmap = new DataView(new ArrayBuffer(12 + sub.byteLength));
  cmap.setUint16(2, 1);
  cmap.setUint16(4, 3);
  cmap.setUint16(6, 1);
  cmap.setUint32(8, 12);
  new Uint8Array(cmap.buffer).set(new Uint8Array(sub.buffer), 12);
  return buildSfnt([
    ['cmap', bytesOf(cmap)],
    ['head', bytesOf(head)],
    ['hhea', bytesOf(hhea)],
    ['hmtx', bytesOf(hmtx)],
    ...(opts.tables ?? []),
  ]);
}

/** Big-endian bytes of unsigned 16-bit values. */
const u16 = (...values: number[]): number[] => values.flatMap((v) => [(v >> 8) & 255, v & 255]);
const u32 = (v: number): number[] => [...u16(Math.floor(v / 65536)), ...u16(v % 65536)];

/** One tuple of a glyph's gvar data, its peak at wght 900 (normalised 1). */
export interface Tuple {
  /** The points it moves, private to it; 'all' for every point and the four phantom ones. */
  readonly points: readonly number[] | 'all';
  /** The x delta of each listed point (of each point for 'all'). */
  readonly xs: readonly number[];
  /** The data size its header declares; default its real size. */
  readonly size?: number;
}

/** A glyph of `buildVariableFont`: its outline point count (0: no outline) and its tuples. */
export interface VarGlyph {
  readonly points: number;
  readonly tuples?: readonly Tuple[];
  /** Write each tuple's data only once, for tuples whose header declares no data. */
  readonly sharedData?: boolean;
}

/** Packed deltas, 64 to a run: a run of zeros as zeros, any other as words. */
function packedDeltas(values: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < values.length; i += 64) {
    const run = values.slice(i, i + 64);
    if (run.every((v) => v === 0)) out.push(0x80 | (run.length - 1));
    else out.push(0x40 | (run.length - 1), ...u16(...run.map((v) => v & 0xffff)));
  }
  return out;
}

/** A tuple's serialized data: private point numbers (words), x deltas, then zero y deltas. */
function tupleData(t: Tuple): number[] {
  const points: number[] = [];
  if (t.points === 'all') points.push(0);
  else {
    const listed = t.points;
    points.push(listed.length);
    // Each number is stored as the difference from the one before it.
    const steps = listed.map((p, i) => p - (listed[i - 1] ?? 0));
    for (let i = 0; i < steps.length; i += 128) {
      const run = steps.slice(i, i + 128);
      points.push(0x80 | (run.length - 1), ...u16(...run));
    }
  }
  const ys = t.xs.map(() => 0);
  return [...points, ...packedDeltas(t.xs), ...packedDeltas(ys)];
}

/** One glyph's variation data (gvar "GlyphVariationData"). */
function glyphData(g: VarGlyph): number[] {
  const tuples = g.tuples ?? [];
  if (!tuples.length) return [];
  const bodies = tuples.map(tupleData);
  const headers = tuples.flatMap((t, i) => [
    ...u16(t.size ?? bodies[i]?.length ?? 0),
    ...u16(0xa000), // embedded peak, private points
    ...u16(0x4000), // peak 1.0
  ]);
  const body = g.sharedData ? (bodies[0] ?? []) : bodies.flat();
  const out = [...u16(tuples.length, 4 + headers.length), ...headers, ...body];
  return out.length % 2 ? [...out, 0] : out;
}

/**
 * A TrueType font with a wght axis (100 to 900, default 400) whose advances vary through gvar
 * phantom points only, for the reader's hostile-input specs. Glyph `i` has `glyphs[i].points`
 * outline points (one contour) and advance `advances[i]`. `maxp` gives the point and component
 * limits (default 65535).
 */
export function buildVariableFont(opts: {
  advances: readonly number[];
  segments: readonly { start: number; end: number; delta: number }[];
  glyphs: readonly VarGlyph[];
  maxPoints?: number;
  maxComponents?: number;
}): Uint8Array {
  const fvar = [
    ...u16(1, 0, 16, 2, 1, 20, 0, 8),
    ...[...'wght'].map((c) => c.charCodeAt(0)),
    ...u32(100 * 65536),
    ...u32(400 * 65536),
    ...u32(900 * 65536),
    ...u16(0, 256),
  ];
  const outlines = opts.glyphs.map((g) =>
    g.points ? [...u16(1, 0, 0, 0, 0, g.points - 1, 0)] : []
  );
  const glyfOffsets = [0];
  for (const o of outlines) glyfOffsets.push((glyfOffsets.at(-1) ?? 0) + o.length);
  const maxp = Array.from({ length: 32 }, () => 0);
  maxp.splice(0, 8, ...u32(0x00010000), ...u16(opts.glyphs.length, opts.maxPoints ?? 0xffff));
  maxp.splice(28, 2, ...u16(opts.maxComponents ?? 0xffff));
  const bodies = opts.glyphs.map(glyphData);
  const dataOffsets = [0];
  for (const d of bodies) dataOffsets.push((dataOffsets.at(-1) ?? 0) + d.length);
  const count = opts.glyphs.length;
  const gvarHead = 20 + (count + 1) * 2;
  const dataAt = gvarHead + (gvarHead % 4);
  const gvar = [
    ...u16(1, 0, 1, 0),
    ...u32(20),
    ...u16(count, 0),
    ...u32(dataAt),
    ...u16(...dataOffsets.map((o) => o / 2)),
    ...Array.from({ length: dataAt - gvarHead }, () => 0),
    ...bodies.flat(),
  ];
  const font = buildFont({
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    lineGap: 0,
    advances: opts.advances,
    segments: opts.segments,
    tables: [
      ['fvar', new Uint8Array(fvar)],
      ['glyf', new Uint8Array(outlines.flat())],
      ['gvar', new Uint8Array(gvar)],
      ['loca', new Uint8Array(u16(...glyfOffsets.map((o) => o / 2)))],
      ['maxp', new Uint8Array(maxp)],
    ],
  });
  return font;
}
