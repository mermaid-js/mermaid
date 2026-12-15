import { iconArtworkTransform, checkedPathData } from './glyph.ts';
import {
  assertInert,
  inertProblem,
  pathBuilder,
  scale,
  streamWriter,
  transforms,
  translate,
  treeWriter,
  writeFragment,
} from '@mermaid-js/core/svg';
import { expect, it } from 'vitest';
import { artworkGlyph } from './artwork.ts';

const asset = {
  viewBox: [0, 0, 18, 18],
  nodes: [
    {
      tag: 'g',
      attrs: { transform: { offset: [12.507, 16.705], angle: 134.919 } },
      children: [{ tag: 'path', attrs: { d: 'M1 1H17V17Z', fill: '#123456' } }],
    },
  ],
};

it('draws host artwork with the same checked solid geometry on both writers', () => {
  for (const factory of [streamWriter, treeWriter]) {
    const w = factory({ idPrefix: () => 'art' });
    w.open('svg');
    const pack = { zenumlArtwork: { ec2: asset } };
    const warnings: { code: string; message: string }[] = [];
    const glyph = artworkGlyph(pack, 'ec2', 24, (warning) => warnings.push(warning));
    expect(glyph).toBeDefined();
    if (glyph) writeFragment(w, glyph);
    w.close();
    const svg = w.finish();
    expect(warnings).toEqual([]);
    expect(svg).toContain('viewBox="0 0 18 18" width="24" height="24"');
    expect(svg).toContain('translate(12.51,16.7) rotate(134.92)');
    expect(svg).toContain('fill="#123456"');
    expect(svg).not.toContain('<linearGradient');
    assertInert(svg, { scope: 'art' });
  }
});

it.each([
  { tag: 'script', attrs: {} },
  { tag: 'path', attrs: { d: 'M0 0Z', fill: 'url(https://example.test)' } },
  { tag: 'path', attrs: { d: 'M0 0Z', href: 'https://example.test' } },
  { tag: 'path', attrs: { d: '<path/>' } },
  { tag: 'path', attrs: { d: 'M0 0Z', fill: { gradient: 0 } } },
  { tag: 'path', attrs: { d: 'M0 0Z', transform: { offset: [0, Infinity] } } },
])('rejects unsupported local artwork before registering definitions', (node) => {
  const w = streamWriter();
  const notices: string[] = [];
  w.open('svg');
  expect(
    artworkGlyph(
      { zenumlArtwork: { ec2: { ...asset, nodes: [...asset.nodes, node] } } },
      'ec2',
      24,
      (warning) => notices.push(warning.code)
    )
  ).toBeUndefined();
  expect(notices).toEqual(['ICON_NOT_RENDERED']);
  w.close();
  expect(w.finish()).not.toContain('<defs>');
});

it('formats only checked transform components', () => {
  const pair: [number, number] = [2, 3];
  pair.join = () => 'unexpected serialized input';
  expect(iconArtworkTransform(pair, 4)).toBe('translate(2,3) rotate(4)');
});

it('validates paint and stroke properties while preserving their serialization', () => {
  const w = streamWriter();
  w.open('svg');
  const nodes = [
    {
      tag: 'path',
      attrs: {
        d: 'M0 0H8V8Z',
        fill: '#123456',
        stroke: '#abcdef',
        'stroke-width': '1.25',
        'fill-rule': 'evenodd',
        transform: { angle: 45 },
      },
    },
    {
      tag: 'path',
      attrs: {
        d: 'M0 0H8V8Z',
        fill: 'none',
        'fill-rule': 'nonzero',
        transform: { offset: [2, 3] },
      },
    },
  ];
  const pack = { zenumlArtwork: { sample: { viewBox: [0, 0, 8, 8], nodes } } };
  const glyph = artworkGlyph(pack, 'sample', 8, (warning) => {
    throw Error(warning.message);
  });
  expect(glyph).toBeDefined();
  if (glyph) writeFragment(w, glyph);
  w.close();
  expect(w.finish()).toContain(
    'fill="#123456" stroke="#abcdef" stroke-width="1.25" fill-rule="evenodd" transform="rotate(45)"'
  );
});

it.each([
  { 'stroke-width': false },
  { 'stroke-width': 'var(--stroke-width)' },
  { 'fill-rule': 'inherit' },
  { transform: { offset: [0] } },
  { transform: 'rotate(45)' },
  { transform: { angle: NaN } },
  { transform: { angle: 1_000_001 } },
  { transform: { offset: [1, '2'] } },
  { d: { toString: () => 'M0 0Z' } },
])('rejects invalid geometry and paint values', (attrs) => {
  const nodes = [{ tag: 'path', attrs: { d: 'M0 0Z', ...attrs } }];
  const pack = { zenumlArtwork: { sample: { viewBox: [0, 0, 8, 8], nodes } } };
  const notices: string[] = [];
  expect(artworkGlyph(pack, 'sample', 8, (warning) => notices.push(warning.code))).toBeUndefined();
  expect(notices).toEqual(['ICON_NOT_RENDERED']);
});

it('uses standard icon and geometry precision on both backings', () => {
  for (const writer of [streamWriter(), treeWriter()]) {
    writer.open('svg', { viewBox: [0, 0, 80.1234567, 30] });
    writer.open('g', {
      transform: transforms(translate(-0.1282196044921875, 6.125), scale(7 / 9)),
    });
    writer.leaf('rect', { x: -0.1282196044921875, width: 17.1234567, height: 8 });
    writer.leaf('polyline', { points: [1.1234567, 2.9876543, 3.1234567, 4.9876543] });
    writer.leaf('path', {
      d: pathBuilder().moveTo(1.1234567, 2.9876543).lineTo(3.1234567, 4.9876543).done(),
    });
    writer.close();
    writer.close();
    const svg = writer.finish();
    expect(svg).toBe(
      '<svg viewBox="0 0 80.12 30"><g transform="translate(-0.13,6.13) scale(0.78,0.78)"><rect x="-0.13" width="17.12" height="8"/><polyline points="1.12,2.99 3.12,4.99"/><path d="M1.12,2.99L3.12,4.99"/></g></svg>'
    );
    assertInert(svg);
  }
  expect(scale(7 / 9, 1 / 3)).toBe('scale(0.78,0.33)');
  expect(() => iconArtworkTransform(undefined, Infinity)).toThrow(RangeError);
});

it.each([
  'font-variant-caps:all-small-caps',
  'clip-path:url(#unstated)',
  'clip-path:inset(0 round 4px 4px 0 0)',
])('rejects unsupported styling %s', (style) => {
  expect(inertProblem(`<svg><text style="${style}">Example</text></svg>`)).toBeDefined();
});

it('decodes relative curves and arc flags to checked numeric operations', () => {
  const path = checkedPathData('M1 1q1 2 2 0t2 0c1 0 1 1 2 1s1 1 2 0a3 2 0 011 2z');
  expect(path).toBe(
    pathBuilder()
      .moveTo(1, 1)
      .quadTo(2, 3, 3, 1)
      .quadTo(4, -1, 5, 1)
      .curveTo(6, 1, 6, 2, 7, 2)
      .curveTo(8, 2, 8, 3, 9, 2)
      .arcTo(3, 2, 0, false, true, 10, 4)
      .close()
      .done()
  );
  for (const bad of ['M0 0Z9', 'M1e999 0', 'M0 0L1 NaN', 'M0 0A2 4 0 2 1 1 1', 'M0 0<script>']) {
    expect(() => checkedPathData(bad)).toThrow();
  }
});
