// cspell:words cmap hhea hmtx sfnt

// Builds a minimal sfnt with head, hhea, hmtx and a format 4 cmap. Glyph widths and the
// code-to-glyph mapping are given directly, so expected advances are known literals.
export function buildFont(opts: {
  unitsPerEm: number;
  ascender: number;
  descender: number;
  lineGap: number;
  advances: readonly number[]; // by glyph id; numHMetrics = advances.length
  segments: readonly { start: number; end: number; delta: number }[];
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
  const tables: [string, DataView][] = [
    ['cmap', cmap],
    ['head', head],
    ['hhea', hhea],
    ['hmtx', hmtx],
  ];
  const dirSize = 12 + tables.length * 16;
  const total = tables.reduce((n, [, t]) => n + t.byteLength, dirSize);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, tables.length);
  let at = dirSize;
  tables.forEach(([tag, t], i) => {
    for (let k = 0; k < 4; k++) view.setUint8(12 + i * 16 + k, tag.charCodeAt(k));
    view.setUint32(12 + i * 16 + 8, at);
    view.setUint32(12 + i * 16 + 12, t.byteLength);
    out.set(new Uint8Array(t.buffer), at);
    at += t.byteLength;
  });
  return out;
}
