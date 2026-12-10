import { describe, expect, it } from 'vitest';
import { THEME_FAMILIES } from './diagram.ts';
import {
  contrastRatio,
  createTheme,
  DEFAULT_THEME,
  loadTheme,
  loadedTheme,
  parseColor,
  resolveThemeName,
  type DiagramThemeTable,
  type ThemeSpec,
} from './index.ts';

const base = await loadTheme('base');

/**
 * Machado, Oliveira & Fernandes (2009) full-severity (1.0) CVD simulation matrices in linear sRGB.
 * Used to pin the OKLab separation invariant of the default light/dark colour succession (D907).
 */
const MACHADO: Record<
  'full' | 'deutan' | 'protan' | 'tritan',
  readonly [number, number, number, number, number, number, number, number, number]
> = {
  full: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  deutan: [
    0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881,
  ],
  protan: [
    0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998,
  ],
  tritan: [
    1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039,
  ],
};

function toLinear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function oklab(hex: string, mode: keyof typeof MACHADO): [number, number, number] {
  const [r8, g8, b8] = parseColor(hex)!;
  const lr = toLinear(r8);
  const lg = toLinear(g8);
  const lb = toLinear(b8);
  const m = MACHADO[mode];
  const r = Math.min(1, Math.max(0, m[0] * lr + m[1] * lg + m[2] * lb));
  const g = Math.min(1, Math.max(0, m[3] * lr + m[4] * lg + m[5] * lb));
  const b = Math.min(1, Math.max(0, m[6] * lr + m[7] * lg + m[8] * lb));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const mm = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * mm - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * mm + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * mm - 0.808675766 * s,
  ];
}

function minNeighbourDistance(colours: readonly string[], mode: keyof typeof MACHADO): number {
  let min = Infinity;
  for (let i = 0; i < colours.length; i++) {
    const a = oklab(colours[i]!, mode);
    const b = oklab(colours[(i + 1) % colours.length]!, mode);
    const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * 100;
    if (d < min) min = d;
  }
  return min;
}

function ratio(fg: string, bg: string): number {
  return contrastRatio(parseColor(fg)!, parseColor(bg)!);
}

describe('default theme primitives (D907)', () => {
  it('includes default in THEME_FAMILIES and falls back to redux when a table has no default entry', () => {
    expect(THEME_FAMILIES).toContain('default');
    const table: DiagramThemeTable = {
      vars: {
        demoFill: { alias: 'dmf', kind: 'color' },
        demoGap: { alias: 'dmg', kind: 'length' },
      },
      rules: { light: { demoFill: 'mainBkg', demoGap: '4' } },
      families: {
        redux: { values: { demoFill: '#112233' }, tokens: { demoGap: 8 } },
      },
    };
    const spec: ThemeSpec = { ...base, name: 'probe', family: 'default' };
    const t = createTheme(spec, { cssVariables: false, diagram: table });
    expect(t.value('demoFill')).toBe('#112233');
    expect(t.number('demoGap')).toBe(8);

    const ownTable: DiagramThemeTable = {
      ...table,
      families: {
        ...table.families,
        default: { tokens: { demoGap: 10 } },
      },
    };
    const own = createTheme(spec, { cssVariables: false, diagram: ownTable });
    // Defining families.default without fallback: 'redux' takes base rules + default entries only.
    expect(own.value('demoFill')).toBe(own.value('mainBkg'));
    expect(own.number('demoGap')).toBe(10);
  });

  it('supports clusterBorderArray and clusterBkgArray palettes and author overrides', () => {
    const spec: ThemeSpec = {
      ...base,
      palettes: {
        ...base.palettes,
        clusterBorderArray: ['#d3d6e8', '#eabbd0'],
        clusterBkgArray: ['#f8f9fd', '#fdfafb'],
      },
    };
    const t = createTheme(spec, { cssVariables: false });
    expect(t.palette('clusterBorderArray')).toEqual(['#d3d6e8', '#eabbd0']);
    expect(t.palette('clusterBkgArray')).toEqual(['#f8f9fd', '#fdfafb']);

    const overridden = createTheme(spec, {
      cssVariables: false,
      themeVariables: {
        clusterBorderArray: '#111111, #222222',
        clusterBkgArray: [],
      },
    });
    expect(overridden.palette('clusterBorderArray')).toEqual(['#111111', '#222222']);
    expect(overridden.palette('clusterBkgArray')).toEqual([]);
  });

  it('exposes rectRadius, clusterRadius and mutedTextColor', () => {
    const t = createTheme(base, { cssVariables: false });
    expect(t.number('rectRadius')).toBe(0);
    expect(t.number('clusterRadius')).toBe(0);
    expect(t.value('mutedTextColor')).toBe(t.value('textColor'));
  });
});

describe('default and dark themes (D907)', () => {
  it('makes default the default theme, preloads it, and maps auto to default and dark', () => {
    expect(DEFAULT_THEME).toBe('default');
    expect(loadedTheme('default')?.name).toBe('default');
    expect(resolveThemeName(undefined)).toEqual({ name: 'default' });
    expect(resolveThemeName('auto')).toEqual({ name: 'default', dark: 'dark' });
  });

  it('defines exact base colours, tokens and palettes for default (light)', async () => {
    const spec = await loadTheme('default');
    expect(spec.dark).toBe(false);
    expect(spec.family).toBe('default');
    const t = createTheme(spec, { cssVariables: false });
    expect(t.value('background')).toBe('#ffffff');
    expect(t.value('primaryColor')).toBe('#f0f1fe');
    expect(t.value('mainBkg')).toBe('#f0f1fe');
    expect(t.value('primaryBorderColor')).toBe('#6a6fdc');
    expect(t.value('nodeBorder')).toBe('#6a6fdc');
    expect(t.value('primaryTextColor')).toBe('#1f2240');
    expect(t.value('textColor')).toBe('#1f2240');
    expect(t.value('nodeTextColor')).toBe('#1f2240');
    expect(t.value('titleColor')).toBe('#565b7a');
    expect(t.value('mutedTextColor')).toBe('#454a68');
    expect(t.value('lineColor')).toBe('#6b7090');
    expect(t.value('arrowheadColor')).toBe('#33375a');
    expect(t.value('clusterBkg')).toBe('#f8f9fd');
    expect(t.value('clusterBorder')).toBe('#d3d6e8');
    expect(t.value('edgeLabelBackground')).toBe('#ffffff');
    expect(t.value('noteBkgColor')).toBe('#fff7dc');
    expect(t.value('noteBorderColor')).toBe('#e3bd5c');
    expect(t.value('noteTextColor')).toBe('#4a3a08');
    expect(t.value('frameBorder')).toBe('#b9bdf0');
    expect(t.value('mutedBkg')).toBe('#dfe1fb');
    expect(t.value('mutedBorder')).toBe('#6a6fdc');
    expect(t.value('nestedBkg')).toBe('#f8f9fd');
    expect(t.value('rowBkg')).toBe('#ffffff');
    expect(t.value('rowAltBkg')).toBe('#f7f8ff');
    expect(t.value('dropShadow')).toBe('drop-shadow(0 1px 2px rgb(31 34 64 / 0.12))');
    expect(t.number('strokeWidth')).toBe(1.5);
    expect(t.number('clusterStrokeWidth')).toBe(1);
    expect(t.number('radius')).toBe(8);
    expect(t.number('rectRadius')).toBe(8);
    expect(t.number('clusterRadius')).toBe(8);
    expect(t.number('arrowheadLength')).toBe(9);
    expect(t.number('arrowheadWidth')).toBe(8.5);
    expect(t.number('arrowheadGap')).toBe(3);

    expect(t.palette('borderColorArray')[0]).toBe('#6a6fdc');
    expect(t.palette('bkgColorArray')[0]).toBe('#f0f1fe');
    expect(t.palette('clusterBorderArray')[0]).toBe('#d3d6e8');
    expect(t.palette('clusterBkgArray')[0]).toBe('#f8f9fd');
    expect(t.palette('cScale')[0]).toBe('#a9adf0');
    expect(t.palette('cScaleLabel')).toEqual(Array(12).fill('#1f2240'));
  });

  it('defines exact base colours, tokens and palettes for dark', async () => {
    const spec = await loadTheme('dark');
    expect(spec.dark).toBe(true);
    expect(spec.family).toBe('default');
    const t = createTheme(spec, { cssVariables: false });
    expect(t.value('background')).toBe('#13141f');
    expect(t.value('primaryColor')).toBe('#23254a');
    expect(t.value('mainBkg')).toBe('#23254a');
    expect(t.value('primaryBorderColor')).toBe('#8a8ff5');
    expect(t.value('nodeBorder')).toBe('#8a8ff5');
    expect(t.value('primaryTextColor')).toBe('#e8e9f7');
    expect(t.value('textColor')).toBe('#e8e9f7');
    expect(t.value('nodeTextColor')).toBe('#e8e9f7');
    expect(t.value('titleColor')).toBe('#a3a7c6');
    expect(t.value('mutedTextColor')).toBe('#c5c8e2');
    expect(t.value('lineColor')).toBe('#8e93b5');
    expect(t.value('arrowheadColor')).toBe('#d5d7ee');
    expect(t.value('clusterBkg')).toBe('#191a29');
    expect(t.value('clusterBorder')).toBe('#34374f');
    expect(t.value('edgeLabelBackground')).toBe('#13141f');
    expect(t.value('noteBkgColor')).toBe('#3a3214');
    expect(t.value('noteBorderColor')).toBe('#a8893a');
    expect(t.value('noteTextColor')).toBe('#f5e6b8');
    expect(t.value('frameBorder')).toBe('#4a4d86');
    expect(t.value('mutedBkg')).toBe('#34377a');
    expect(t.value('mutedBorder')).toBe('#8a8ff5');
    expect(t.value('nestedBkg')).toBe('#191a29');
    expect(t.value('rowBkg')).toBe('#1b1c2c');
    expect(t.value('rowAltBkg')).toBe('#20223a');
    expect(t.value('dropShadow')).toBe('none');
    expect(t.number('strokeWidth')).toBe(1.5);
    expect(t.number('clusterStrokeWidth')).toBe(1);
    expect(t.number('radius')).toBe(8);
    expect(t.number('rectRadius')).toBe(8);
    expect(t.number('clusterRadius')).toBe(8);
    expect(t.number('arrowheadLength')).toBe(9);
    expect(t.number('arrowheadWidth')).toBe(8.5);
    expect(t.number('arrowheadGap')).toBe(3);

    expect(t.palette('borderColorArray')[0]).toBe('#8a8ff5');
    expect(t.palette('bkgColorArray')[0]).toBe('#23254a');
    expect(t.palette('clusterBorderArray')[0]).toBe('#34374f');
    expect(t.palette('clusterBkgArray')[0]).toBe('#191a29');
    expect(t.palette('cScale')[0]).toBe('#a9adf0');
    expect(t.palette('cScaleLabel')).toEqual(Array(12).fill('#1f2240'));
  });

  it('meets WCAG 2 contrast targets in default and dark', async () => {
    const light = createTheme(await loadTheme('default'), { cssVariables: false });
    const dark = createTheme(await loadTheme('dark'), { cssVariables: false });

    expect(ratio(light.value('nodeTextColor'), light.value('mainBkg'))).toBeGreaterThanOrEqual(
      13.7
    );
    expect(ratio(dark.value('nodeTextColor'), dark.value('mainBkg'))).toBeGreaterThanOrEqual(12.1);

    for (const fill of light.palette('bkgColorArray'))
      expect(ratio(light.value('nodeTextColor'), fill), fill).toBeGreaterThanOrEqual(13.4);
    for (const fill of dark.palette('bkgColorArray'))
      expect(ratio(dark.value('nodeTextColor'), fill), fill).toBeGreaterThanOrEqual(10.9);

    for (const data of light.palette('cScale'))
      expect(ratio('#1f2240', data), data).toBeGreaterThanOrEqual(7.29);

    for (const stroke of light.palette('borderColorArray'))
      expect(ratio(stroke, light.value('background')), stroke).toBeGreaterThanOrEqual(3.7);
    for (const stroke of dark.palette('borderColorArray'))
      expect(ratio(stroke, dark.value('background')), stroke).toBeGreaterThanOrEqual(6.38);

    expect(ratio(light.value('lineColor'), light.value('background'))).toBeGreaterThanOrEqual(4.8);
    expect(ratio(dark.value('lineColor'), dark.value('background'))).toBeGreaterThanOrEqual(6.0);
    expect(
      ratio(light.value('mutedTextColor'), light.value('edgeLabelBackground'))
    ).toBeGreaterThanOrEqual(8.6);
    expect(
      ratio(dark.value('mutedTextColor'), dark.value('edgeLabelBackground'))
    ).toBeGreaterThanOrEqual(11.0);
    expect(ratio(light.value('titleColor'), light.value('clusterBkg'))).toBeGreaterThanOrEqual(6.2);
    expect(ratio(dark.value('titleColor'), dark.value('clusterBkg'))).toBeGreaterThanOrEqual(7.2);
    expect(ratio(light.value('noteTextColor'), light.value('noteBkgColor'))).toBeGreaterThanOrEqual(
      10.3
    );
    expect(ratio(dark.value('noteTextColor'), dark.value('noteBkgColor'))).toBeGreaterThanOrEqual(
      9.0
    );
  });

  it('keeps neighbouring palette colours separated by OKLab >= 7 under full vision and CVD (Machado 2009)', async () => {
    const light = createTheme(await loadTheme('default'), { cssVariables: false });
    const dark = createTheme(await loadTheme('dark'), { cssVariables: false });
    const modes = ['full', 'deutan', 'protan', 'tritan'] as const;

    for (const mode of modes) {
      expect(
        minNeighbourDistance(light.palette('cScale'), mode),
        `cScale ${mode}`
      ).toBeGreaterThanOrEqual(7);
      expect(
        minNeighbourDistance(light.palette('borderColorArray'), mode),
        `light border ${mode}`
      ).toBeGreaterThanOrEqual(7);
      expect(
        minNeighbourDistance(dark.palette('borderColorArray'), mode),
        `dark border ${mode}`
      ).toBeGreaterThanOrEqual(7);
    }
  });
});
