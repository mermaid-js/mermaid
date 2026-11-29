// #1466: the bench entry of @mermaid-js/layout-tala measures what #1480 will gate. Nothing is
// capped here. The spec checks that each number measures what it says: the package alone, the
// engine apart from what loads with the plugin, and ratios over real corpus graphs.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  measureAdapterShare,
  measureTalaSize,
  measureTalaSpeed,
  talaCorpus,
  type CorpusGraph,
  type TalaSize,
} from './layout-tala.ts';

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

  it('keeps the engine out of what loads with the plugin', () => {
    expect(size.entry.gzip).toBeGreaterThan(0);
    expect(size.engine.gzip).toBeGreaterThan(size.entry.gzip);
  });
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
