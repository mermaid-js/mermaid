import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkColor } from '@mermaid-js/core/svg';
import { c4 } from '@mermaid-js/diagram-c4';
import { createTheme, loadTheme } from '@mermaid-js/core/theme';
import {
  C4_CONFIG_DEFAULTS,
  C4_ELEMENT_KINDS,
  paletteVariable,
} from '@mermaid-js/diagram-c4/testing';
import { REPO_ROOT } from './index.ts';
import { numericLiterals } from './literals.ts';

// The C4 custom layout takes every length from its metrics table or the `c4` config (spec #522,
// pitfall 13): no file in `packages/diagram-c4/src/layout/` but `metrics.ts`, nor the config
// reader `src/config.ts`, holds a length literal. The numbers they may still write are counts,
// multipliers and tolerances. The config reader's defaults are the schema's
// (`C4DiagramConfig`), checked against it here instead.
const ALLOWED: Readonly<Record<string, string>> = {
  '0': 'empty sizes, comparisons, the first index',
  '1': 'the next index; a whole; the top level (-1)',
  '2': 'halving, doubling, x and y pairs',
  '3': 'a cylinder is three cap radii taller than its text (two above, one below)',
  '4': 'a quarter: where a bent line leaves a side',
  '6': 'the index of the last x in an elbow’s four corners',
  '7': 'the index of the last y in an elbow’s four corners',
  '1e-6': 'the float tolerance of the invariant checks',
  '0.01': 'how far an end may lie off its outline in the invariant checks',
};

const DIR = join(REPO_ROOT, 'packages/diagram-c4/src/layout');
// The table itself, specs and spec helpers are not layout code.
const SOURCES = readdirSync(DIR).filter(
  (f) =>
    f.endsWith('.ts') &&
    !f.endsWith('.spec.ts') &&
    !f.endsWith('.fixtures.ts') &&
    f !== 'metrics.ts'
);

const CONFIG = join(REPO_ROOT, 'packages/diagram-c4/src/config.ts');
const SCHEMA = join(REPO_ROOT, 'packages/core/schema/config.schema.yaml');

/** A `C4DiagramConfig` key's schema `minimum`, as written. */
function schemaMinimum(schema: string, key: string): string | undefined {
  const section = schema.slice(schema.indexOf('  C4DiagramConfig:'));
  return new RegExp(`\\n      ${key}:\\n(?:        .*\\n)*?        minimum: (\\S+)`).exec(
    section
  )?.[1];
}

/** A `C4DiagramConfig` key's schema default, as written. */
function schemaDefault(schema: string, key: string): string | undefined {
  const section = schema.slice(schema.indexOf('  C4DiagramConfig:'));
  return new RegExp(`\\n      ${key}:\\n(?:        .*\\n)*?        default: (\\S+)`).exec(
    section
  )?.[1];
}

describe('c4 layout', () => {
  it('finds a length literal the scan is meant to catch', () => {
    expect(numericLiterals("const PAD = 20; // 8\nx = w + 12 + 'a 4' + 1e4;")).toEqual([
      '20',
      '12',
      '1e4',
    ]);
  });

  it('scans the layout sources', () => {
    expect(SOURCES).toEqual(
      expect.arrayContaining([
        'layout.ts',
        'grid.ts',
        'route.ts',
        'shapes.ts',
        'path.ts',
        'invariants.ts',
      ])
    );
  });

  it.each(SOURCES)('%s holds no length literal outside the metrics table', (file) => {
    const stray = numericLiterals(readFileSync(join(DIR, file), 'utf8')).filter(
      (n) => !(n in ALLOWED)
    );
    expect(stray).toEqual([]);
  });

  it('the config reader holds no length literal: its defaults are the generated ones', () => {
    const stray = numericLiterals(readFileSync(CONFIG, 'utf8')).filter((n) => !(n in ALLOWED));
    expect(stray).toEqual([]);
  });

  it('the config reader’s defaults are the schema’s, read from the generated section defaults', () => {
    const schema = readFileSync(SCHEMA, 'utf8');
    for (const [key, value] of Object.entries(C4_CONFIG_DEFAULTS))
      expect(String(value), key).toBe(schemaDefault(schema, key));
    // Each font falls back to its own key's default size.
    for (const prefix of [...C4_ELEMENT_KINDS, 'boundary', 'message'])
      expect(String(c4.configDefaults[`${prefix}FontSize`]), prefix).toBe(
        schemaDefault(schema, `${prefix}FontSize`)
      );
  });

  it('the lengths a value below 0 falls back for are those whose schema minimum is 0', () => {
    const source = readFileSync(CONFIG, 'utf8');
    const schema = readFileSync(SCHEMA, 'utf8');
    expect(/const LENGTH_MIN = (\d+);/.exec(source)![1]).toBe('0');
    const lengths = /const LENGTHS = \[([^\]]*)\]/.exec(source)![1]!.match(/\w+/g)!;
    expect(lengths).toHaveLength(5);
    for (const key of lengths) expect(schemaMinimum(schema, key), key).toBe('0');
    expect(schemaMinimum(schema, 'nextLinePaddingX')).toBeUndefined();
  });

  it('the element palette has no schema default; the theme table still draws v12’s colours in `classic`, and no plugin default (#542, D909, D942)', async () => {
    const schema = readFileSync(SCHEMA, 'utf8');
    const c4Section = schema.slice(schema.indexOf('  C4DiagramConfig:'));
    const classic = createTheme(await loadTheme('classic'), {
      diagram: c4.theme,
      cssVariables: false,
    });
    // v12's palette by group, as the classic family of the theme table holds it: a `_db` and a
    // `_queue` kind take their group's colours, as v12's defaults gave the three one colour.
    // The theme variable is pinned per part too: `system` and `container` borders share
    // `#3C7FC0`, and `external_system` and `external_person` borders share `#8A8A8A`, so a
    // colour check alone would not tell a kind mapped to another group's variable.
    const v12Palette: Readonly<Record<string, readonly [string, string]>> = {
      person: ['#08427B', '#073B6F'],
      external_person: ['#686868', '#8A8A8A'],
      system: ['#1168BD', '#3C7FC0'],
      external_system: ['#999999', '#8A8A8A'],
      container: ['#438DD5', '#3C7FC0'],
      external_container: ['#B3B3B3', '#A6A6A6'],
      component: ['#85BBF0', '#78A8D8'],
      external_component: ['#CCCCCC', '#BFBFBF'],
    };
    for (const kind of C4_ELEMENT_KINDS) {
      for (const part of ['bg', 'border'] as const) {
        const key = `${kind}_${part}_color`;
        // The key is present in the schema's C4 section, so a deleted or renamed palette key
        // cannot pass as "no default".
        expect(c4Section, key).toMatch(new RegExp(`\\n      ${key}:\\n`));
        // The schema documents no default (D942); the theme's variable for the kind draws it,
        // in every theme that sets no other (`diagram-c4/src/theme/table.spec.ts`).
        const drawn = classic.value(paletteVariable(kind, part));
        expect(schemaDefault(schema, key), key).toBeUndefined();
        expect(checkColor(drawn), key).toBeDefined();
        // The variable the kind maps to still draws v12's colour for its group, so a kind that
        // mapped to another group's variable would fail here.
        const group = kind.replace(/_(?:db|queue)$/, '');
        const groupVariable = group
          .split('_')
          .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
          .join('');
        expect(paletteVariable(kind, part), key).toBe(
          `c4${groupVariable}${part === 'bg' ? 'BgColor' : 'BorderColor'}`
        );
        const expected = v12Palette[group]?.[part === 'bg' ? 0 : 1];
        expect(expected, key).toBeDefined();
        expect(drawn, key).toBe(expected);
        // The key is in the resolved config only when an author set it, so that it can win over
        // the theme's colour.
        expect(c4.configDefaults, key).not.toHaveProperty(key);
      }
    }
  });
});
