import { describe, expect, it } from 'vitest';
import { contrastRatio, formatColor, invertColor, mixColors, parseColor } from './index.ts';
import { adjustChannels, hslToRgb, rgbToHsl, shiftHsl } from './color.ts';

describe('colour maths (no khroma)', () => {
  it('parses hex, named, rgb() and hsl() colours', () => {
    expect(parseColor('#ECECFF')).toEqual([236, 236, 255, 1]);
    expect(parseColor('#abc')).toEqual([170, 187, 204, 1]);
    expect(parseColor('#00000080')).toEqual([0, 0, 0, 128 / 255]);
    expect(parseColor('lightgrey')).toEqual([211, 211, 211, 1]);
    expect(parseColor('LightGray')).toEqual([211, 211, 211, 1]);
    expect(parseColor('cyan')).toEqual([0, 255, 255, 1]);
    expect(parseColor('transparent')).toEqual([0, 0, 0, 0]);
    expect(parseColor('rgb(255, 0, 0)')).toEqual([255, 0, 0, 1]);
    expect(parseColor('rgba(232,232,232, 0.8)')).toEqual([232, 232, 232, 0.8]);
    expect(parseColor('rgb(100% 50% 0% / 50%)')).toEqual([255, 127.5, 0, 0.5]);
    expect(parseColor('hsl(0, 0%, 80%)')).toEqual([204, 204, 204, 1]);
    expect(parseColor('hsl(120deg 100% 25%)')).toEqual([0, 127.5, 0, 1]);
  });

  it('reads channels with every decimal JavaScript prints', () => {
    expect(parseColor(`rgb(${100 / 3}, 0, ${200 / 3})`)).toEqual([100 / 3, 0, 200 / 3, 1]);
    expect(parseColor(`hsl(120, 100%, 25%, ${2 / 3})`)).toEqual([0, 127.5, 0, 2 / 3]);
    // Four of the longest channels fit in the function's length limit.
    const small = String(0.0000012345678901234567);
    const c = Number(small);
    expect(parseColor(`rgba(${[small, small, small, small].join(', ')})`)).toEqual([c, c, c, c]);
    const long = `+0000000120.${'0'.repeat(22)}`;
    expect(parseColor(`hsla(${long}deg, ${long}%, ${long}%, ${long}%)`)).toEqual([
      255, 255, 255, 1,
    ]);
  });

  it('leaves colours it cannot compute to CSS', () => {
    for (const c of ['oklch(70% 0.1 200)', 'var(--mermaid-x)', 'notacolor', '#12', 'rgb(1,2)'])
      expect(parseColor(c)).toBeUndefined();
  });

  it('keeps HSL steps finite from colours next to white and black', () => {
    const step = (c: string, dl: number): string =>
      formatColor(hslToRgb(shiftHsl(rgbToHsl(parseColor(c)!), 0, dl), 1));
    expect(step('rgb(255, 254.99999999999997, 255)', 0)).toBe('#ffffff');
    expect(step('rgb(255, 254.99999999999997, 255)', -10)).toBe('#ffccff');
    expect(step('rgb(0, 0, 0.00000000000001)', 0)).toBe('#000000');
    expect(step('rgb(0, 0, 0.00000000000001)', 10)).toBe('#000033');
  });

  it('mixes like color-mix(in srgb) with premultiplied alpha', () => {
    // color-mix(in srgb, white 50%, black) = rgb(127.5 127.5 127.5)
    expect(mixColors([255, 255, 255, 1], [0, 0, 0, 1], 0.5)).toEqual([127.5, 127.5, 127.5, 1]);
    // color-mix(in srgb, red 25%, transparent): colour stays red, alpha 0.25
    expect(mixColors([255, 0, 0, 1], [0, 0, 0, 0], 0.25)).toEqual([255, 0, 0, 0.25]);
    expect(formatColor([127.5, 127.5, 127.5, 1])).toBe('#808080');
    expect(formatColor([255, 0, 0, 0.25])).toBe('#ff000040');
    expect(invertColor([255, 0, 16, 1])).toEqual([0, 255, 239, 1]);
  });

  it('adds per-channel offsets clamped to 0–255, keeping alpha (khroma adjust, D232)', () => {
    // khroma 2.1.0 adjust('#336699', { r: 10, g: -20, b: 0 }) = #3d5299
    expect(adjustChannels([51, 102, 153, 1], 10, -20, 0)).toEqual([61, 82, 153, 1]);
    expect(adjustChannels([250, 5, 128, 0.5], 10, -10, 2.5)).toEqual([255, 0, 130.5, 0.5]);
    expect(adjustChannels([0, 255, 9, 1], -255, 255, 0)).toEqual([0, 255, 9, 1]);
  });

  it('computes WCAG 2 contrast ratios', () => {
    expect(contrastRatio([0, 0, 0, 1], [255, 255, 255, 1])).toBeCloseTo(21, 5);
    expect(contrastRatio([255, 255, 255, 1], [255, 255, 255, 1])).toBeCloseTo(1, 5);
    // WebAIM checker: #777777 on white is 4.48
    expect(contrastRatio([119, 119, 119, 1], [255, 255, 255, 1])).toBeCloseTo(4.48, 2);
  });
});
