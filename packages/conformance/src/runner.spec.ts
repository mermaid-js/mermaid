import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { literalOracle, negativePieError, pieV12Db } from './capture/literal-oracle.ts';
import { pieFixtureAdapter } from './fixtures/pie-plugin.ts';
import { inputHash, loadDivergences, parseDivergences, runParity } from './index.ts';
import type { Divergence, RunParityOptions } from './index.ts';

/**
 * The runner and the divergence list, tested with the pie fixture plugin against v12 12.2.0's
 * answers for these sources, written as literals (D863, #1607). This spec tests the harness,
 * not v12, so it loads no v12; the capture's own checks are in `capture/`.
 */

const agreeing = [
  { id: 'pie/basic', source: 'pie\n"a" : 1\n"b" : 2' },
  { id: 'pie/title', source: 'pie showData\ntitle Pets\n"Dogs" : 386\n"Cats" : 85.5' },
  { id: 'pie/broken', source: 'pie\n"a" 1' },
];
// v12 rejects negative slice values; the fixture plugin accepts them.
const negative = { id: 'pie/negative', source: 'pie\n"a" : -1' };
const changedNegative = { id: negative.id, source: 'pie\n"b" : -2' };
const flowchart = { id: 'flow', source: 'flowchart LR\n  A --> B' };

const V12 = literalOracle({
  [agreeing[0]!.source]: {
    diagramType: 'pie',
    db: pieV12Db('', false, [
      ['a', 1],
      ['b', 2],
    ]),
  },
  [agreeing[1]!.source]: {
    diagramType: 'pie',
    db: pieV12Db('Pets', true, [
      ['Dogs', 386],
      ['Cats', 85.5],
    ]),
  },
  [agreeing[2]!.source]: {
    error:
      "Parsing failed:  Parse error on line 2, column 5: Expecting token of type ':' but found `1`.",
  },
  [negative.source]: { error: negativePieError('a', -1) },
  [changedNegative.source]: { error: negativePieError('b', -2) },
  [flowchart.source]: { diagramType: 'flowchart-v2', db: {} },
});

/** `runParity` against v12's literal answers. */
const run = (options: Omit<RunParityOptions, 'oracle'>) => runParity({ ...options, oracle: V12 });

const entry = (over: Partial<Divergence>): Divergence => ({
  id: negative.id,
  inputHash: inputHash(negative.source),
  kind: 'accept',
  reason: 'fixture plugin allows negative values',
  owner: '@knsv',
  since: '2026-11-02',
  ...over,
});

describe('runParity with a fixture diagram plugin', () => {
  it("agrees with v12's answers on accept, reject and model", async () => {
    const report = await run({ adapters: [pieFixtureAdapter], corpus: agreeing });
    expect(report.results.map((r) => [r.id, r.status, r.oracleAccepted])).toEqual([
      ['pie/basic', 'agree', true],
      ['pie/title', 'agree', true],
      ['pie/broken', 'agree', false],
    ]);
    expect(report.ok).toBe(true);
  });
});

describe('divergences', () => {
  it('fails on a divergence the list does not have', async () => {
    const report = await run({ adapters: [pieFixtureAdapter], corpus: [negative] });
    expect(report.ok).toBe(false);
    expect(report.unlisted).toEqual([
      expect.objectContaining({
        id: 'pie/negative',
        kind: 'accept',
        inputHash: inputHash(negative.source),
      }),
    ]);
  });

  it('passes when the divergence is listed', async () => {
    const report = await run({
      adapters: [pieFixtureAdapter],
      corpus: [negative, ...agreeing],
      divergences: [entry({})],
    });
    expect(report.ok).toBe(true);
    expect(report.expected.map((d) => d.id)).toEqual(['pie/negative']);
  });

  it('fails when a listed divergence no longer diverges', async () => {
    const report = await run({
      adapters: [pieFixtureAdapter],
      corpus: agreeing,
      divergences: [entry({ id: 'pie/basic', inputHash: inputHash(agreeing[0]!.source) })],
    });
    expect(report.ok).toBe(false);
    expect(report.disappeared.map((d) => d.id)).toEqual(['pie/basic']);
  });

  it('fails when the listed kind is wrong', async () => {
    const report = await run({
      adapters: [pieFixtureAdapter],
      corpus: [negative],
      divergences: [entry({ kind: 'model' })],
    });
    expect(report.unlisted.map((d) => d.kind)).toEqual(['accept']);
    expect(report.disappeared.map((d) => d.kind)).toEqual(['model']);
  });

  it('treats an entry as stale once its source changes', async () => {
    const report = await run({
      adapters: [pieFixtureAdapter],
      corpus: [changedNegative],
      divergences: [entry({})],
    });
    expect(report.unlisted).toHaveLength(1);
    expect(report.disappeared).toHaveLength(1);
  });

  it('ignores listed entries whose source is not in this run', async () => {
    const report = await run({
      adapters: [pieFixtureAdapter],
      corpus: agreeing,
      divergences: [entry({})],
    });
    expect(report.ok).toBe(true);
  });

  it('reports model divergences with the differing paths', async () => {
    const lossy = {
      ...pieFixtureAdapter,
      normaliseV13: () => ({ title: 'x', showData: false, sections: [] }),
    };
    const report = await run({ adapters: [lossy], corpus: [agreeing[1]!] });
    expect(report.unlisted).toEqual([
      expect.objectContaining({ kind: 'model', detail: 'sections.length, showData, title' }),
    ]);
  });

  it('reports v13 rejecting what the oracle accepts', async () => {
    const strict = {
      ...pieFixtureAdapter,
      parse: () => {
        throw new Error('nope');
      },
    };
    const report = await run({ adapters: [strict], corpus: [agreeing[0]!] });
    expect(report.unlisted).toEqual([expect.objectContaining({ kind: 'reject', detail: 'nope' })]);
  });

  it('skips sources no adapter claims', async () => {
    const report = await run({
      adapters: [pieFixtureAdapter],
      corpus: [flowchart],
    });
    expect(report.results.map((r) => r.status)).toEqual(['skipped']);
    expect(report.ok).toBe(true);
  });
});

describe('divergence list validation', () => {
  it('rejects entries without a reason or owner, unknown kinds and duplicates', () => {
    const ok = entry({});
    expect(parseDivergences([ok])).toEqual([ok]);
    expect(() => parseDivergences([{ ...ok, reason: '' }])).toThrow(
      '"reason" must be a non-empty string'
    );
    expect(() => parseDivergences([{ ...ok, owner: undefined }])).toThrow('"owner"');
    expect(() => parseDivergences([{ ...ok, kind: 'render' }])).toThrow('unknown kind');
    expect(() => parseDivergences([ok, ok])).toThrow('duplicate entry');
  });

  it('reads a folder of per-type files in name order, and refuses an entry in two of them', () => {
    const dir = mkdtempSync(join(tmpdir(), 'divergences-'));
    try {
      const a = entry({ id: 'a-cases/one' });
      const b = entry({ id: 'b-cases/two' });
      writeFileSync(join(dir, 'b.json'), JSON.stringify([b]));
      writeFileSync(join(dir, 'a.json'), JSON.stringify([a]));
      writeFileSync(join(dir, 'notes.txt'), 'not a list');
      expect(loadDivergences(dir)).toEqual([a, b]);
      writeFileSync(join(dir, 'c.json'), JSON.stringify([a]));
      expect(() => loadDivergences(dir)).toThrow(
        'duplicate entry for a-cases/one (accept), also in a.json'
      );
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});
