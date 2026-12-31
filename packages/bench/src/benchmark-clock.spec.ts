// Clock selection for the language and TALA benchmarks (R-LANG-4, D787).
// The clocks advance by scripted amounts, independent of machine load.
import { performance } from 'node:perf_hooks';
import { describe, expect, it, vi } from 'vitest';
import { bestOfEach } from './language.ts';
import { measureTalaSpeed, sizeOfGraph, talaCorpus } from './layout-tala.ts';

describe('bestOfEach', () => {
  it.each([
    { zero: 'warm-up', ratio: 4 },
    { zero: 'measurement', ratio: 4 },
    { zero: 'neither', ratio: 2 },
  ])('uses one clock for both functions (zero in $zero)', ({ zero, ratio }) => {
    let cpu = 0;
    let wall = 0;
    const usage = vi
      .spyOn(process, 'cpuUsage')
      .mockImplementation(() => ({ user: cpu, system: 0 }));
    const now = vi.spyOn(performance, 'now').mockImplementation(() => wall);
    const short = (run: number) => {
      // Ten alternating warm-up rounds precede the first sample.
      const phase = run < 20 ? 'warm-up' : 'measurement';
      if (phase !== zero) cpu += 12_000;
      wall += 4;
      if (wall > 1000) throw new Error('Too many calls for a single sample');
    };
    const long = () => {
      cpu += 24_000;
      wall += 16;
    };
    try {
      const [a, b] = bestOfEach(1, short, long);
      expect(b! / a!).toBe(ratio);
    } finally {
      usage.mockRestore();
      now.mockRestore();
    }
  });

  it('reports a sample too short for either clock', () => {
    const usage = vi.spyOn(process, 'cpuUsage').mockReturnValue({ user: 0, system: 0 });
    const now = vi.spyOn(performance, 'now').mockReturnValue(0);
    try {
      expect(() => bestOfEach(1, () => 0)).toThrow('too short for either clock');
    } finally {
      usage.mockRestore();
      now.mockRestore();
    }
  });

  // As in layout-tala.spec.ts, allow for loading the corpus and running real layouts.
  it('gives a finite TALA ratio when neither layout advances the CPU clock', async () => {
    const corpus = await talaCorpus(12);
    const smallest = corpus.reduce((a, b) => (sizeOfGraph(a.graph) < sizeOfGraph(b.graph) ? a : b));
    const usage = vi.spyOn(process, 'cpuUsage').mockReturnValue({ user: 0, system: 0 });
    let tick = 0;
    const now = vi.spyOn(performance, 'now').mockImplementation(() => tick++);
    try {
      const { ratio } = measureTalaSpeed([smallest], 1);
      expect(ratio).toBeGreaterThan(0);
      expect(Number.isFinite(ratio)).toBe(true);
    } finally {
      usage.mockRestore();
      now.mockRestore();
    }
  }, 120_000);
});
