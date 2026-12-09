import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { treemapValueFormat } from '@mermaid-js/diagram-treemap/testing';
import { REPO_ROOT } from '../corpus.ts';
import { loadD3, v12ValueFormat, type D3 } from './d3.ts';

/**
 * `treemap.valueFormat` (D409, D897, #485): the package's d3-format, with `$0,0` and `$<rest>`
 * on top, formats every value of `corpus/treemap-value-format.json` with every specifier there as
 * d3-format 3.1.2 does. Where v12 threw (`fallbacks`, a `$` and a rest d3 rejects) v13 falls back
 * to `,`. Where v12's `$`-with-comma special case dropped the format type or accepted non-d3
 * strings (`divergences`, D897), v13 passes the full rest after `$` to d3-format and falls back
 * to `,` if d3 rejects it.
 */
interface Table {
  readonly specifiers: readonly string[];
  readonly values: readonly (number | string)[];
  readonly fallbacks: readonly string[];
  readonly divergences: readonly string[];
}
const TABLE = JSON.parse(
  readFileSync(join(REPO_ROOT, 'packages/conformance/corpus/treemap-value-format.json'), 'utf8')
) as Table;
const VALUES = TABLE.values.map(Number);

let d3: D3;
beforeAll(async () => {
  d3 = await loadD3();
});

/** v12's output, or `undefined` where v12 threw. */
function v12(specifier: unknown, value: number): string | undefined {
  try {
    return v12ValueFormat(d3, specifier)(value);
  } catch {
    return undefined;
  }
}

/** Expected v13 output over real d3-format 3.1.2 (D409, D897). */
function v13Oracle(specifier: unknown): (value: number) => string {
  const comma = d3.format(',');
  if (typeof specifier !== 'string' || specifier === '') return comma;
  if (specifier === '$0,0') return (value) => '$' + comma(value);
  const raw = specifier.startsWith('$') ? specifier.slice(1) : specifier;
  try {
    const inner = d3.format(raw);
    return specifier.startsWith('$') ? (value) => '$' + inner(value) : inner;
  } catch {
    return comma;
  }
}

describe('treemap valueFormat against d3-format', () => {
  it('reaches d3-format 3.1.2, as mermaid@12.2.0 resolves it', () => {
    expect(d3.versions.format).toBe('3.1.2');
  });

  it('covers the e2e specifiers, v12 `$` cases and rejected specifiers', () => {
    for (const s of ['$0,0', '.1%', '.2f', '$.2f', '$,.2f', '$,.0f', ',', '']) {
      expect(TABLE.specifiers).toContain(s);
    }
    const rejected = TABLE.specifiers.filter((s) => {
      try {
        d3.format(s);
        return false;
      } catch {
        return true;
      }
    });
    expect(rejected.length).toBeGreaterThan(10);
    expect(VALUES.some(Number.isNaN)).toBe(true);
  });

  it('lists exactly the specifiers v12 threw on', () => {
    const threw = TABLE.specifiers.filter((s) => v12(s, 1) === undefined);
    expect(threw).toEqual(TABLE.fallbacks);
  });

  it('lists exactly the specifiers that diverge from v12 (D897)', () => {
    const comma = d3.format(',');
    const diverged = TABLE.specifiers.filter((s) => {
      const oracle = v13Oracle(s);
      return VALUES.some((value) => oracle(value) !== (v12(s, value) ?? comma(value)));
    });
    expect(diverged).toEqual(TABLE.divergences);
  });

  it.each(TABLE.specifiers)('formats as d3-format with %j', (specifier) => {
    const v13 = treemapValueFormat(specifier);
    const oracle = v13Oracle(specifier);
    const diffs: string[] = [];
    for (const value of VALUES) {
      const want = oracle(value);
      const got = v13(value);
      if (got !== want) diffs.push(`${value}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`);
    }
    expect(diffs).toEqual([]);
  });

  it.each([undefined, null, 5, true, {}])('falls back to `,` for a non-string %j', (s) => {
    expect(treemapValueFormat(s)(1234.5)).toBe(v12(s, 1234.5));
  });
});
