import { expect, it } from 'vitest';
import {
  assertInert,
  checkColor,
  inertProblem,
  streamWriter,
  treeWriter,
  type IconGradient,
} from './index.ts';

const blend: IconGradient = {
  kind: 'icon',
  x1: -0.1282196044921875,
  y1: 10,
  x2: 2.375,
  y2: -20,
  translate: [1.25, 4],
  scale: [1.2, 0.75],
  stops: [
    { offset: 0, color: checkColor('#123456')! },
    { offset: 0.25, color: checkColor('#234567')! },
    { offset: 1, color: checkColor('#345678')! },
  ],
};

function render(factory: typeof streamWriter | typeof treeWriter): string {
  const w = factory({ idPrefix: () => 'host' });
  w.open('svg');
  const fill = w.linearGradient(blend);
  expect(w.linearGradient(blend)).toBe(fill);
  const stroke = w.linearGradient({ ...blend, y2: 25 });
  expect(stroke).not.toBe(fill);
  w.leaf('rect', { x: 0, y: 0, width: 24, height: 24, fill, stroke });
  w.close();
  return w.finish();
}

it('resolves checked icon paints in one scope with identical writer output', () => {
  const svg = render(streamWriter);
  expect(render(treeWriter)).toBe(svg);
  expect(svg).toContain('gradientTransform="translate(1.25 4) scale(1.2 0.75)"');
  expect(svg.match(/<linearGradient /gu)).toHaveLength(2);
  expect(svg.match(/<stop /gu)).toHaveLength(6);
  assertInert(svg, { scope: 'host' });
});

it('keeps legacy linear gradients in their own ID namespace beside glyph gradients', () => {
  for (const factory of [streamWriter, treeWriter]) {
    const w = factory({ idPrefix: () => 'mixed' });
    w.open('svg');
    const horizontal = w.linearGradient({
      x1: 0,
      x2: 15.125,
      from: checkColor('red')!,
      to: checkColor('blue')!,
    });
    const existing = {
      x1: 0,
      x2: 15.125,
      from: checkColor('red')!,
      to: checkColor('blue')!,
      kind: 'icon',
    };
    expect(w.linearGradient(existing)).toBe(horizontal);
    const glyph = w.linearGradient(blend);
    expect(horizontal).toMatch(/^url\(#mixed-g-[a-z0-9]+\)$/u);
    expect(glyph).toMatch(/^url\(#mixed-ig-[a-z0-9]+\)$/u);
    w.leaf('rect', { width: 24, height: 24, fill: horizontal, stroke: glyph });
    w.close();
    const svg = w.finish();
    expect(svg).toContain('x1="0" y1="0" x2="15.13" y2="0"');
    assertInert(svg, { scope: 'mixed' });
  }
});

it.each([
  { x1: Infinity },
  { y1: 2e6 },
  { scale: [0, 1] as const },
  { translate: [1, Number.NaN] as const },
  { stops: [{ offset: 0, color: checkColor('red')! }] },
  { stops: [...blend.stops, ...Array<(typeof blend.stops)[number]>(16).fill(blend.stops[2]!)] },
  { stops: [...blend.stops].reverse() },
])('rejects unsafe or unbounded gradient data on both backings (%o)', (change) => {
  for (const factory of [streamWriter, treeWriter]) {
    const w = factory();
    w.open('svg');
    expect(() => w.linearGradient({ ...blend, ...change })).toThrow();
    w.close();
    expect(w.finish()).not.toContain('<defs');
  }
});

it.each([
  (s: string) => s.replace('scale(1.2 0.75)', 'skewX(10)'),
  (s: string) => s.replace('scale(1.2 0.75)', 'scale(1 0)'),
  (s: string) => s.replace('x1="-0.1282196044921875"', 'x1="1e999"'),
  (s: string) => s.replace('offset="0.25"', 'offset="1.1"'),
  (s: string) => s.replace('offset="1"', 'offset="0"'),
  (s: string) => s.replace('stop-color="#123456"', 'stop-color="url(https://example.test/a)"'),
  (s: string) => s.replace(/fill="url\(#[^)]+\)"/u, 'fill="url(#other-ig-a)"'),
  (s: string) => s.replace(/(<linearGradient id=")[^"]+/u, '$1other-ig-a'),
])('rejects forged gradient markup during inert verification', (mutate) => {
  expect(inertProblem(mutate(render(streamWriter)), { scope: 'host' })).toBeDefined();
});
