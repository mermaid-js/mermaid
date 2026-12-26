import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ALL,
  CASES,
  captureReference,
  formatReference,
  referenceAt,
  type Colour,
  type ReferenceTable,
} from './override-matrix.ts';

const SRC = dirname(fileURLToPath(import.meta.url));
const PACKAGES = join(SRC, '../..');

/** Every override spec: D568's and each type's `<type>/theme-overrides.spec.ts`. */
const SPECS = [
  'theme-overrides.spec.ts',
  ...readdirSync(SRC, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(SRC, d.name, 'theme-overrides.spec.ts')))
    .map((d) => `${d.name}/theme-overrides.spec.ts`),
];

describe('the override specs (D654, D658)', () => {
  it.each(SPECS)('%s holds v13 values and no list of differences from v12', (spec) => {
    const text = readFileSync(join(SRC, spec), 'utf8');
    expect(text).toContain('const V13: ReferenceTable = {');
    expect(text).not.toMatch(/mermaid-v12|loadOracle|\bV12\b|\bDIFFERENCES\b|\bRESPONSE_ONLY\b/);
  });

  it.each(SPECS.slice(1))("%s belongs to a diagram package's theme table", (spec) => {
    const type = spec.split('/')[0]!.toLowerCase();
    expect(existsSync(join(PACKAGES, `diagram-${type}`, 'src/theme/table.ts'))).toBe(true);
  });

  it('every diagram theme table has a spec', () => {
    const tables = readdirSync(PACKAGES).filter((dir) =>
      existsSync(join(PACKAGES, dir, 'src/theme/table.ts'))
    );
    const withSpec = SPECS.slice(1).map((spec) => `diagram-${spec.split('/')[0]!.toLowerCase()}`);
    expect(tables.filter((dir) => dir.startsWith('diagram-')).sort()).toEqual(withSpec.sort());
  });
});

/** A resolver that gives `base` everywhere, except where `moved` names a label. */
const resolver =
  (
    base: Readonly<Record<string, Colour>>,
    moved: Readonly<Record<string, Record<string, Colour>>>
  ) =>
  (label: string): Readonly<Record<string, Colour>> => ({ ...base, ...moved[label] });

describe('the override matrix (D568, D654)', () => {
  it('has no override, each base colour and mainBkg set alone to both test colours, and darkMode', () => {
    expect(ALL).toHaveLength(16);
    expect(CASES['primaryColor:light']).toEqual({ primaryColor: '#ffd966' });
    expect(CASES['mainBkg:dark']).toEqual({ mainBkg: '#2a4d69' });
    expect(CASES.darkMode).toEqual({ darkMode: true });
  });

  it('reads a reference: the value with no override unless the override is listed', () => {
    expect(referenceAt('#111111', 'primaryColor:light')).toBe('#111111');
    const ref = { none: '#111111', 'lineColor:dark': '#2a4d69', darkMode: null };
    expect(referenceAt(ref, 'none')).toBe('#111111');
    expect(referenceAt(ref, 'primaryColor:light')).toBe('#111111');
    expect(referenceAt(ref, 'lineColor:dark')).toBe('#2a4d69');
    expect(referenceAt(ref, 'darkMode')).toBeNull();
  });
});

describe('captureReference: the reference values of one theme', () => {
  it('keeps the value with no override, and only the overrides that change it', () => {
    const resolve = resolver(
      { fill: '#111111', ink: '#222222', unset: undefined as unknown as Colour },
      {
        'primaryColor:light': { fill: '#ffd966' },
        'primaryColor:dark': { fill: '#2a4d69' },
        darkMode: { ink: null, unset: '#333333' },
      }
    );
    expect(captureReference(['fill', 'ink', 'unset'], resolve)).toEqual({
      fill: { none: '#111111', 'primaryColor:light': '#ffd966', 'primaryColor:dark': '#2a4d69' },
      ink: { none: '#222222', darkMode: null },
    });
  });
});

describe('formatReference: the table the capture tool prints', () => {
  const table = {
    default: { fill: '#111111', ink: { none: '#222222', 'lineColor:light': '#ffd966' } },
    dark: {},
    forest: { fill: '#111111' },
    neutral: { fill: '#111111' },
    base: {
      fill: {
        none: '#111111',
        'primaryColor:light': '#ffd966',
        'primaryColor:dark': '#2a4d69',
        'secondaryColor:light': '#ffd966',
        darkMode: null,
      },
    },
  } satisfies ReferenceTable;

  it('prints one Prettier-formatted statement, objects broken where they pass 100 columns', () => {
    expect(formatReference('V13', table)).toBe(
      [
        'const V13: ReferenceTable = {',
        '  default: {',
        "    fill: '#111111',",
        "    ink: { none: '#222222', 'lineColor:light': '#ffd966' },",
        '  },',
        '  dark: {},',
        '  forest: {',
        "    fill: '#111111',",
        '  },',
        '  neutral: {',
        "    fill: '#111111',",
        '  },',
        '  base: {',
        '    fill: {',
        "      none: '#111111',",
        "      'primaryColor:light': '#ffd966',",
        "      'primaryColor:dark': '#2a4d69',",
        "      'secondaryColor:light': '#ffd966',",
        '      darkMode: null,',
        '    },',
        '  },',
        '};',
        '',
      ].join('\n')
    );
  });
});
