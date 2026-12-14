import { iconArtworkTransform } from '@mermaid-js/core/svg/glyph';
import { assertInert, streamWriter, treeWriter, writeFragment } from '@mermaid-js/core/svg';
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
    expect(svg).toContain('scale(1.3333333333333333)');
    expect(svg).toContain('translate(12.507 16.705) rotate(134.919)');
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
  expect(iconArtworkTransform(pair, 4)).toBe('translate(2 3) rotate(4)');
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
])('rejects invalid geometry and paint values', (attrs) => {
  const nodes = [{ tag: 'path', attrs: { d: 'M0 0Z', ...attrs } }];
  const pack = { zenumlArtwork: { sample: { viewBox: [0, 0, 8, 8], nodes } } };
  const notices: string[] = [];
  expect(artworkGlyph(pack, 'sample', 8, (warning) => notices.push(warning.code))).toBeUndefined();
  expect(notices).toEqual(['ICON_NOT_RENDERED']);
});
