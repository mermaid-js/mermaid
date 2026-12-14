// #1466, #1480: the bench entry of @mermaid-js/layout-tala. The spec checks that each number
// measures what it says (the package alone, the engine apart from what loads with the plugin,
// ratios over real corpus graphs), and holds the size cap of D787, which is deterministic; the
// speed caps are instruction counts, which only CI's Bench gates job can take (`tala-gates.ts`).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import talaLayouts from '@mermaid-js/layout-tala';
import {
  checkRenderSize,
  DEFAULT_RENDER_WORK_BUDGET,
  DEFAULT_SEEDS,
  layoutWithTala,
  MAX_RENDER_NODES,
} from '@mermaid-js/layout-tala/adapter';
import { createMermaid } from 'mermaid';
import { loadFixtures } from './fixtures.ts';
import {
  measureAdapterShare,
  measureTalaSize,
  measureTalaSpeed,
  talaCorpus,
  TALA_CORPUS_MAX_NODES,
  type CorpusGraph,
  type TalaSize,
} from './layout-tala.ts';
import { TALA_LIMITS, talaSizeGate, talaSpeedGates, withTalaGates } from './tala-gates.ts';

describe('layout-tala size', () => {
  const outdir = mkdtempSync(join(tmpdir(), 'bench-tala-'));
  let size: TalaSize;

  beforeAll(async () => {
    size = await measureTalaSize(outdir);
  });
  afterAll(() => rmSync(outdir, { recursive: true, force: true }));

  it('is the package alone: core and every other package stay out', () => {
    expect(size.foreign).toEqual([]);
  });

  it('stays under its size cap (D787: the measured size plus 10%)', () => {
    const gate = talaSizeGate(size, 'enforce');
    expect(gate.status, gate.detail).toBe('pass');
  });

  it('keeps the engine out of what loads with the plugin', () => {
    expect(size.entry.gzip).toBeGreaterThan(0);
    expect(size.engine.gzip).toBeGreaterThan(size.entry.gzip);
  });
});

describe('the TALA corpus (D787)', () => {
  it('is the 77 bench flowcharts of at most 200 nodes and groups; four are left out', async () => {
    const corpus = await talaCorpus();
    expect(corpus).toHaveLength(77);
    const ids = new Set(corpus.map((c) => c.id));
    for (const left of [
      'perf/medium2#0',
      'perf/medium3#0',
      'perf/medium4#0',
      'compare/flowchart-500#0',
    ])
      expect(ids.has(left), left).toBe(false);
    expect(ids.has('perf/medium5#0')).toBe(true);
    expect(
      Math.max(...corpus.map((c) => c.graph.nodes.length + c.graph.groups.length))
    ).toBeLessThanOrEqual(TALA_CORPUS_MAX_NODES);
    // D790: every graph of the corpus is one a render gives to TALA. One past the cap would be
    // laid out by `layered`, and the bench would count the fallback.
    expect(MAX_RENDER_NODES).toBe(TALA_CORPUS_MAX_NODES);
    for (const c of corpus) expect(() => checkRenderSize(c.graph), c.id).not.toThrow();
  }, 120_000);

  it('completes all 77 corpus graphs within the default render work budget without fallback (D851)', async () => {
    const corpus = await talaCorpus();
    expect(corpus).toHaveLength(77);
    for (const c of corpus) {
      expect(
        () => layoutWithTala(c.graph, DEFAULT_SEEDS, { workBudget: DEFAULT_RENDER_WORK_BUDGET }),
        c.id
      ).not.toThrow();
    }
  }, 120_000);

  it('has `layered` draw a graph past the cap at once: `perf/medium2`, 260 nodes (D790)', async () => {
    const fixture = loadFixtures().find((f) => f.id === 'perf/medium2');
    const mermaid = createMermaid();
    mermaid.initialize({ layout: 'tala' });
    mermaid.registerLayoutLoaders(talaLayouts);
    const r = await mermaid.render('d', fixture!.source);
    // The fixture also carries its own warnings (HTML labels / icons from #1719); find TALA_INPUT.
    const talaWarning = r.warnings.find((w) => w.code === 'TALA_INPUT');
    expect(talaWarning).toBeDefined();
    expect(talaWarning!.message).toContain(
      '260 nodes and groups are more than the 200 that layout "tala" takes'
    );
    const layered = await createMermaid().render('d', fixture!.source);
    expect(r.svg).toBe(layered.svg);
  }, 120_000);
});

describe('layout-tala speed', () => {
  let corpus: CorpusGraph[];
  // Since #1479 these lay the corpus out with TALA's own pipeline, three seeds each and the
  // trials of the one selected: seconds on a busy machine, where the stand-in took none.
  // This is the test's patience, not a limit on the engine; #1480 sets the speed gate.
  const LAYOUT_TIMEOUT = 120_000;

  beforeAll(async () => {
    corpus = await talaCorpus(12);
  }, LAYOUT_TIMEOUT);

  it('takes its graphs from the bench corpus', () => {
    expect(corpus.length).toBeGreaterThanOrEqual(12);
    expect(corpus.every((c) => c.graph.nodes.length > 0)).toBe(true);
  });

  it(
    'gives a ratio against layered',
    () => {
      const speed = measureTalaSpeed(corpus, 1);
      expect(speed.graphs).toBe(corpus.length);
      expect(speed.ratio).toBeGreaterThan(0);
      expect(Number.isFinite(speed.ratio)).toBe(true);
    },
    LAYOUT_TIMEOUT
  );

  it(
    'gives the share of the two adapter passes on the largest graph',
    () => {
      const share = measureAdapterShare(corpus, 1);
      expect(share.size).toBe(
        Math.max(
          ...corpus.map((c) => c.graph.nodes.length + c.graph.groups.length + c.graph.edges.length)
        )
      );
      expect(share.share).toBeGreaterThan(0);
      // The passes are part of the whole, so over many runs the share is below 1. One run on a
      // busy machine is too noisy to assert that; #1480 gates the share.
      expect(Number.isFinite(share.share)).toBe(true);
    },
    LAYOUT_TIMEOUT
  );
});

describe('the TALA gates (D787)', () => {
  const counts = {
    graphs: 3,
    layered: 1e6,
    tala: 2e8,
    ratio: 200,
    adapter: { id: 'g', size: 9, inOut: 1e3, whole: 1e6, share: 1e-3 },
  };

  it('skips the speed gates where perf cannot count, and never fails on them', () => {
    const gates = talaSpeedGates(undefined, 'enforce');
    expect(gates.map((g) => [g.id, g.status, g.enforced])).toEqual([
      ['tala-speed', 'skip', false],
      ['tala-adapter', 'skip', false],
    ]);
  });

  it('skips them, saying why, where perf counts nothing (CI, #1480)', () => {
    const none = { ...counts, layered: 0, tala: 0, ratio: Number.NaN };
    const gates = talaSpeedGates(none, 'enforce');
    expect(gates.map((g) => [g.status, g.enforced])).toEqual([
      ['skip', false],
      ['skip', false],
    ]);
    expect(gates[0]?.detail).toContain('counted no instructions');
  });

  it('holds the ratio and the share to their caps', () => {
    const gates = talaSpeedGates(counts, 'enforce');
    const limits = [TALA_LIMITS.instructionRatio, TALA_LIMITS.adapterShare];
    for (const [i, g] of gates.entries()) {
      const limit = limits[i];
      if (limit === null || limit === undefined) expect(g.status).toBe('skip');
      else
        expect(g.status).toBe(
          (i === 0 ? counts.ratio : counts.adapter.share) <= limit ? 'pass' : 'fail'
        );
    }
  });

  it('fails the job on an enforced failure it adds', () => {
    const failing = {
      ...talaSizeGate(
        { entry: { raw: 0, gzip: 0 }, engine: { raw: 0, gzip: 1e9 }, foreign: [] },
        'enforce'
      ),
    };
    const outcome = withTalaGates({ mode: 'enforce', gates: [], exitCode: 0 }, [failing]);
    expect(outcome.exitCode).toBe(1);
    expect(withTalaGates({ mode: 'enforce', gates: [], exitCode: 0 }, []).exitCode).toBe(0);
  });
});
