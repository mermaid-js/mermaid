import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { num } from '@mermaid-js/core/svg';
import {
  cliffCurve,
  confusionEllipse,
  curveData,
  ellipseData,
  foldCurve,
  hashString,
  horizonCurve,
  resolveSeed,
  seededRandom,
} from '@mermaid-js/diagram-cynefin/testing';
import { createMermaid } from 'mermaid';
import { REPO_ROOT } from '../corpus.ts';
import { parseSvg } from '../svg-tree.ts';
import {
  HASH_INPUTS,
  RESOLVE_INPUTS,
  SEED_INPUTS,
  V12_CLIFF,
  V12_ELLIPSE,
  V12_FOLD,
  V12_FOLD_800_600_42_8,
  V12_HASH_STRING,
  V12_HORIZON,
  V12_RESOLVE_SEED,
  V12_SEEDED_RANDOM,
} from './v12-boundaries.ts';

/**
 * The boundaries against v12's own generator (spec #423 T3): the fold, the horizon, the cliff
 * and the ellipse equal `mermaid@12.2.0`'s paths after `num()` rounding, the two decimals
 * every v13 path is written with (`core/src/svg/escape.ts`). v12's paths and values are the
 * literals of `v12-boundaries.ts`, printed once from the installed v12 (D863, #1615).
 */

/** A path's commands and numbers, each number as `num()` writes it. */
function rounded(d: string): string[] {
  return (d.match(/[A-Za-z]|-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/g) ?? []).map((t) =>
    /[A-Za-z]/.test(t) ? t : num(Number(t))
  );
}

/** v12's path for `key` in `table`, as {@link rounded} splits one; a case without one fails. */
function v12Path(table: Readonly<Record<string, string>>, key: string): string[] {
  const d = table[key];
  if (d === undefined) throw new Error(`no v12 literal for ${key}`);
  return d.split(' ');
}

const SEEDS = [1, 42, -3, 2 ** 31 - 1];
const AMPLITUDES = [0, 8, 15, 50];
const CANVASES = [
  [800, 600],
  [1000, 700],
  [333, 517],
] as const;

const cases = CANVASES.flatMap(([w, h]) =>
  SEEDS.flatMap((seed) => AMPLITUDES.map((a) => [w, h, seed, a] as const))
);

describe('cynefin boundaries equal v12 after num() rounding', () => {
  it('holds v12’s literals: one per case, rounded from the generator’s output', () => {
    const keys = cases.map(([w, h, seed, a]) => `${w} ${h} ${seed} ${a}`);
    expect(Object.keys(V12_FOLD)).toEqual(keys);
    expect(Object.keys(V12_HORIZON)).toEqual(keys);
    const canvases = CANVASES.map(([w, h]) => `${w} ${h}`);
    expect(Object.keys(V12_CLIFF)).toEqual(canvases);
    expect(Object.keys(V12_ELLIPSE)).toEqual(canvases);
    expect(V12_FOLD_800_600_42_8).toMatch(
      /^M401\.6176600307226,0 C406\.1051963418722,42\.857142857142854 /
    );
    expect(rounded(V12_FOLD_800_600_42_8)).toEqual(v12Path(V12_FOLD, '800 600 42 8'));
  });

  it.each(cases)('fold %d × %d, seed %d, amplitude %d', (w, h, seed, a) => {
    expect(rounded(curveData(foldCurve(w, h, seed, a)))).toEqual(
      v12Path(V12_FOLD, `${w} ${h} ${seed} ${a}`)
    );
  });

  // The renderer seeds the horizon with `seed + 100` (cynefinRenderer.ts :146); the literals
  // were printed so.
  it.each(cases)('horizon %d × %d, seed %d, amplitude %d', (w, h, seed, a) => {
    expect(rounded(curveData(horizonCurve(w, h, seed, a)))).toEqual(
      v12Path(V12_HORIZON, `${w} ${h} ${seed} ${a}`)
    );
  });

  it.each(CANVASES)('cliff and ellipse %d × %d', (w, h) => {
    expect(rounded(curveData(cliffCurve(w, h)))).toEqual(v12Path(V12_CLIFF, `${w} ${h}`));
    const e = confusionEllipse(w, h);
    expect(rounded(ellipseData(e))).toEqual(v12Path(V12_ELLIPSE, `${w} ${h}`));
  });

  it('draws amplitude 0 as straight cubic segments, not lines', () => {
    const d = curveData(foldCurve(800, 600, 42, 0));
    expect(d).toBe(
      'M400,0' +
        [1, 2, 3, 4, 5, 6, 7]
          .map((i) => {
            const y0 = ((i - 1) * 600) / 7;
            const y1 = (i * 600) / 7;
            const mid = num((y0 + y1) / 2);
            return `C400,${mid} 400,${mid} 400,${num(y1)}`;
          })
          .join('')
    );
  });
});

describe('cynefin seed randomness equals v12', () => {
  it('seededRandom', () => {
    expect(SEED_INPUTS.map(seededRandom)).toEqual(V12_SEEDED_RANDOM);
  });

  it('hashString', () => {
    expect(HASH_INPUTS.map(hashString)).toEqual(V12_HASH_STRING);
  });

  it('resolveSeed hashes the id prefix where v12 hashed the element id (D362)', () => {
    expect(RESOLVE_INPUTS.map((seed) => resolveSeed(seed, 'mermaid-9'))).toEqual(V12_RESOLVE_SEED);
  });
});

/** The e2e fixture with `cynefin.seed: 42` in its front matter (US7). */
const SEEDED = readFileSync(
  join(
    REPO_ROOT,
    'e2e/diagrams/cynefin/pr-check/should-render-cynefin-deterministically-with-an-explicit-seed-override.mmd'
  ),
  'utf8'
);

describe('a seeded render draws v12’s boundaries (US7)', () => {
  it('writes v12’s fold, horizon, cliff and ellipse for `seed: 42`, whatever the render id', async () => {
    const m = createMermaid();
    // As v12's renderer calls the generator (cynefinRenderer.ts :140-163) at its defaults: an
    // 800 × 600 canvas, amplitude 8, the horizon seeded `seed + 100`, the ellipse 0.15 a side
    // (`generateConfusionPath(400, 300, 120, 90)`).
    const want = [
      v12Path(V12_FOLD, '800 600 42 8'),
      v12Path(V12_HORIZON, '800 600 42 8'),
      v12Path(V12_CLIFF, '800 600'),
      v12Path(V12_ELLIPSE, '800 600'),
    ];
    for (const id of ['first', 'second']) {
      const tree = parseSvg((await m.render(id, SEEDED)).svg);
      const d = (cls: string) => tree.find({ tag: 'path', class: cls }).map((p) => p.attrs.d ?? '');
      const got = [...d('cynefinBoundary'), ...d('cynefinCliff'), ...d('cynefinConfusion')];
      expect(got.map(rounded), id).toEqual(want);
    }
  });
});
