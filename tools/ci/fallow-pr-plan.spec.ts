import { describe, expect, it } from 'vitest';
import {
  buildChunkedCrapResult,
  formatTimeoutNote,
  planCoverageChunks,
  shouldWidenChunk,
} from './fallow-pr-plan.ts';
import type { HealthFinding } from './fallow-pr.ts';

const CONFORMANCE_DIRS = ['c4', 'gantt', 'pie'];

const EXPAND: Record<string, readonly string[]> = {
  'packages/diagram-pie': ['packages/diagram-pie/src/pie.spec.ts'],
  'packages/conformance/src/pie': ['packages/conformance/src/pie/parity.spec.ts'],
  'packages/diagram-c4': ['packages/diagram-c4/src/ascii.spec.ts'],
  'packages/conformance/src/c4': ['packages/conformance/src/c4/ascii.spec.ts'],
  'packages/diagram-gantt': ['packages/diagram-gantt/src/schedule.spec.ts'],
  'packages/conformance/src/gantt': ['packages/conformance/src/gantt/ascii.spec.ts'],
  'packages/core/src/svg': ['packages/core/src/svg/writer.spec.ts'],
  'packages/bench': ['packages/bench/src/cli/args.spec.ts'],
};

const expand = (target: string): readonly string[] => EXPAND[target] ?? [target];

describe('planCoverageChunks', () => {
  it('packs fast same-project packages into one chunk and separates distinct projects and unmapped files', () => {
    const plan = planCoverageChunks(
      [
        'packages/diagram-c4/src/ascii/text.ts',
        'packages/diagram-c4/src/ascii/draw.ts',
        'packages/diagram-pie/src/model.ts',
        'packages/diagram-gantt/src/ascii.ts',
        'scripts/unmapped.ts',
      ],
      CONFORMANCE_DIRS,
      expand,
      {
        'packages/diagram-pie/src/pie.spec.ts': 100,
        'packages/conformance/src/pie/parity.spec.ts': 200,
        'packages/diagram-c4/src/ascii.spec.ts': 300,
        'packages/conformance/src/c4/ascii.spec.ts': 400,
        'packages/diagram-gantt/src/schedule.spec.ts': 500,
        'packages/conformance/src/gantt/ascii.spec.ts': 600,
      },
      25_000
    );

    expect(plan.unmapped).toEqual(['scripts/unmapped.ts']);
    expect(plan.chunks).toEqual([
      {
        candidates: [
          'packages/diagram-c4/src/ascii/draw.ts',
          'packages/diagram-c4/src/ascii/text.ts',
          'packages/diagram-pie/src/model.ts',
        ],
        specs: [
          'packages/conformance/src/c4/ascii.spec.ts',
          'packages/conformance/src/pie/parity.spec.ts',
          'packages/diagram-c4/src/ascii.spec.ts',
          'packages/diagram-pie/src/pie.spec.ts',
        ],
        projects: ['workspace'],
        canWiden: false,
        estimatedMs: 1000,
      },
      {
        candidates: ['packages/diagram-gantt/src/ascii.ts'],
        specs: [
          'packages/conformance/src/gantt/ascii.spec.ts',
          'packages/diagram-gantt/src/schedule.spec.ts',
        ],
        projects: ['gantt-la', 'gantt-utc'],
        canWiden: false,
        estimatedMs: 2200,
      },
    ]);
  });

  it('splits large workspace sets into fastest-first chunks bounded by chunkTargetMs and preserves canWiden', () => {
    const plan = planCoverageChunks(
      [
        'packages/core/src/svg/writer.ts',
        'packages/bench/src/cli/args.ts',
        'packages/diagram-c4/src/ascii/text.ts',
      ],
      CONFORMANCE_DIRS,
      expand,
      {
        'packages/bench/src/cli/args.spec.ts': 500,
        'packages/core/src/svg/writer.spec.ts': 4000,
        'packages/diagram-c4/src/ascii.spec.ts': 10_000,
      },
      5000
    );

    expect(plan.chunks.map((c) => c.candidates)).toEqual([
      ['packages/bench/src/cli/args.ts', 'packages/core/src/svg/writer.ts'],
      ['packages/diagram-c4/src/ascii/text.ts'],
    ]);
    expect(plan.chunks[0]!.canWiden).toBe(true);
    expect(plan.chunks[1]!.canWiden).toBe(false);
    // Missing duration for c4/ascii.spec.ts uses the default fallback (250 ms).
    expect(plan.chunks[1]!.estimatedMs).toBe(10_250);
  });
});

describe('formatTimeoutNote, shouldWidenChunk, and buildChunkedCrapResult', () => {
  const finding: HealthFinding = {
    path: 'packages/core/src/svg/writer.ts',
    name: 'write',
    line: 10,
    cyclomatic: 8,
    cognitive: 7,
    line_count: 20,
    crap: 40,
  };

  it('formats concise timeout notes with a 5-file sample', () => {
    expect(formatTimeoutNote(2, 4, ['a.ts', 'b.ts'], 210)).toBe(
      'Scoped coverage exceeded 210 s PR budget after checking 2/4 file(s); unchecked (will be checked nightly): `a.ts`, `b.ts`.'
    );
    expect(
      formatTimeoutNote(1, 7, ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts', 'f.ts'], 210)
    ).toContain('(+1 more)');
  });

  it('widens only when narrow measurement succeeded with findings, canWiden is true, and within cutoff', () => {
    expect(shouldWidenChunk({ findings: [finding], timedOut: false }, true, 10_000, 90_000)).toBe(
      true
    );
    expect(shouldWidenChunk({ findings: [], timedOut: false }, true, 10_000, 90_000)).toBe(false);
    expect(shouldWidenChunk({ findings: [finding], timedOut: true }, true, 10_000, 90_000)).toBe(
      false
    );
    expect(
      shouldWidenChunk(
        { findings: [finding], timedOut: false, error: 'boom' },
        true,
        10_000,
        90_000
      )
    ).toBe(false);
    expect(shouldWidenChunk({ findings: [finding], timedOut: false }, false, 10_000, 90_000)).toBe(
      false
    );
    expect(shouldWidenChunk({ findings: [finding], timedOut: false }, true, 95_000, 90_000)).toBe(
      false
    );
  });

  it('builds normalized chunked CRAP results preserving partial findings on timeout', () => {
    expect(
      buildChunkedCrapResult({
        findings: [],
        checkedCount: 0,
        unchecked: ['a.ts'],
        notes: [undefined, 'timed out'],
      })
    ).toEqual({
      findings: [],
      skipped: true,
      unchecked: ['a.ts'],
      note: 'timed out',
    });

    expect(
      buildChunkedCrapResult({
        findings: [finding],
        checkedCount: 1,
        unchecked: ['b.ts'],
        notes: ['note 1', 'note 2'],
        error: 'err',
      })
    ).toEqual({
      findings: [finding],
      skipped: false,
      unchecked: ['b.ts'],
      note: 'note 1 note 2',
      error: 'err',
    });

    expect(
      buildChunkedCrapResult({
        findings: [],
        checkedCount: 2,
        unchecked: [],
        notes: [],
      })
    ).toEqual({
      findings: [],
      skipped: false,
    });
  });
});
