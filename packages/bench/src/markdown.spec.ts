import { describe, expect, it } from 'vitest';
import { evaluateGates } from './gates.ts';
import { formatMarkdown } from './markdown.ts';
import type { BenchReport, DiagramResult } from './report.ts';
import { readMaxSizeBudget, readSizeBudget } from './size-budget.ts';

function ok(id: string, warmMs: number, stages?: DiagramResult['stages']): DiagramResult {
  return {
    id,
    set: 'corpus',
    status: 'ok',
    firstMs: warmMs * 3,
    warmMs,
    p95Ms: warmMs * 1.5,
    batch: 1,
    samples: 10,
    stages: stages ?? { parse: null, measure: null, layout: null, serialise: null },
  };
}

const report: BenchReport = {
  schema: 1,
  createdAt: '2026-11-02T00:00:00Z',
  runner: 'test-runner',
  options: { reps: 10 },
  pipeline: { present: true, reason: 'render() returned an <svg>' },
  renderers: [
    {
      renderer: 'v13',
      version: '13.0.0-alpha.0',
      status: 'ready',
      readyAtMs: 9.5,
      initMs: 2,
      size: { raw: 150_000, gzip: 50 * 1024, brotli: 45_000, source: 'loaded', files: [] },
      results: [ok('corpus/a', 0.2)],
    },
    {
      renderer: 'v13-stages',
      version: '13.0.0-alpha.0',
      status: 'ready',
      readyAtMs: 10,
      initMs: 2,
      size: null,
      results: [
        ok('corpus/a', 0.25, { parse: 0.04, measure: 0.06, layout: 0.11, serialise: 0.03 }),
      ],
    },
    {
      renderer: 'v12-frozen',
      version: '12.2.0',
      status: 'ready',
      readyAtMs: 36,
      initMs: 20,
      size: { raw: 900_000, gzip: 213 * 1024, brotli: 180_000, source: 'loaded', files: [] },
      results: [ok('corpus/a', 20)],
    },
  ],
};

describe('markdown report', () => {
  const md = formatMarkdown(
    report,
    evaluateGates({ report, baseline: undefined, mode: 'report', corpusSize: 1 })
  );

  it('has parse, measure, layout and serialise columns (R-PERF-5)', () => {
    const header = md.split('\n').find((l) => l.startsWith('| Diagram'));
    expect(header).toBeDefined();
    expect(header).toMatch(/\| Parse \| Measure \| Layout \| Serialise \|/);
    const row = md.split('\n').find((l) => l.startsWith('| corpus/a'));
    expect(row).toContain('| 0.04 | 0.06 | 0.11 | 0.03 |');
  });

  it('summarises each renderer with Ready at, loaded size and speedup', () => {
    expect(md).toMatch(
      /\| v13 \| 13\.0\.0-alpha\.0 \| 9\.5 ms \| 2 ms \| 50 KB \| 1\/0\/0\/0 \|.*\| 100× \|/
    );
    expect(md).toMatch(/\| v12-frozen \| 12\.2\.0 \| 36 ms \|/);
  });

  it('lists fixtures of types without a v13 package apart from the results', () => {
    const withUnsupported: BenchReport = {
      ...report,
      unsupported: [{ id: 'compare/sequence', set: 'compare', type: 'sequence' }],
    };
    const out = formatMarkdown(
      withUnsupported,
      evaluateGates({ report: withUnsupported, baseline: undefined, mode: 'report', corpusSize: 1 })
    );
    expect(out).toContain('## Not run: no v13 package for the type');
    expect(out).toContain('| compare/sequence | compare | sequence |');
    expect(out.split('\n').filter((l) => l.startsWith('| compare/sequence'))).toHaveLength(1);
    expect(md).not.toContain('Not run');
  });

  it('adds v13-base and compare columns only when those renderers ran', () => {
    expect(md).not.toContain('vs v13-base');
    expect(md).not.toContain('compare warm');
    const run = (renderer: 'v13-base' | 'compare', version: string, warmMs: number) => ({
      renderer,
      version,
      status: 'ready' as const,
      readyAtMs: 5,
      initMs: 1,
      size: null,
      results: [ok('corpus/a', warmMs)],
    });
    const withBoth: BenchReport = {
      ...report,
      renderers: [
        ...report.renderers,
        run('v13-base', '13.0.0-alpha.0 (abc123456)', 0.4),
        run('compare', '1.13.0', 0.1),
      ],
    };
    const out = formatMarkdown(
      withBoth,
      evaluateGates({ report: withBoth, baseline: undefined, mode: 'report', corpusSize: 1 })
    );
    // v13 at 0.2 ms: twice as fast as the base (0.4 ms), half as fast as compare (0.1 ms).
    expect(out).toMatch(/\| v13 \| 13\.0\.0-alpha\.0 \|.*\| 100× \| 2× \|/);
    expect(out).toMatch(/\| v13-base \| 13\.0\.0-alpha\.0 \(abc123456\) \|.*\| 1× \|/);
    expect(out).toMatch(/\| v13-base warm \| vs base \| compare warm \| vs compare \|$/m);
    const row = out.split('\n').find((l) => l.startsWith('| corpus/a'));
    expect(row).toMatch(/\| 0\.4 \| 2× \| 0\.1 \| 0\.5× \|$/);
  });

  it('prints the loaded size, core static closure and max entry closure, each against its budget file', () => {
    const withCore: BenchReport = {
      ...report,
      coreSize: { raw: 0, gzip: 75 * 1024, brotli: 0, source: 'static', files: [] },
      maxSize: { raw: 0, gzip: 78 * 1024, brotli: 0, source: 'static', files: [] },
    };
    const out = formatMarkdown(
      withCore,
      evaluateGates({ report: withCore, baseline: undefined, mode: 'report', corpusSize: 1 })
    );
    const { core, loaded } = readSizeBudget();
    const { entry: maxEntry } = readMaxSizeBudget();
    // Exact bytes, as the budgets are written: a rounded KB hides a 4 B overrun.
    const b = (n: number) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} B`;
    expect(out).toMatch(
      new RegExp(
        `\\| R-PERF-1 \\| Loaded size.*\\| 51,200 B fetched by the runner for one flowchart render \\(limit ${b(loaded.gzipBytes)}\\)`
      )
    );
    expect(out).toMatch(
      new RegExp(
        `\\| R-PERF-8 \\| Core.*\\| 76,800 B in 0 file\\(s\\), no diagram chunk \\(budget ${b(core.gzipBytes)}\\)`
      )
    );
    expect(out).toMatch(
      new RegExp(
        `\\| D910 \\| Max.*\\| 79,872 B in 0 file\\(s\\), no diagram or plugin body \\(budget ${b(maxEntry.gzipBytes)}\\)`
      )
    );
  });

  it('ends with the size report when the run measured it (#814)', () => {
    expect(md).not.toContain('## Code size');
    const withCode: BenchReport = {
      ...report,
      codeSize: {
        lines: {
          packages: [{ pkg: 'core', total: 10, byCategory: { parsing: 10 } }],
          byCategory: { parsing: 10 },
          total: 10,
          unclassified: [],
        },
      },
    };
    const out = formatMarkdown(
      withCode,
      evaluateGates({ report: withCode, baseline: undefined, mode: 'report', corpusSize: 1 })
    );
    expect(out).toContain('## Code size');
    expect(out).toContain('| core | 10 | 10 |');
  });

  it('says the gates are only reporting while the pipeline is missing', () => {
    expect(md).toContain('Gates: report');
    expect(md).toMatch(/\| R-PERF-1 \| Loaded size, core \+ flowchart \(gzip\) \| pass \| no \|/);
  });
});
