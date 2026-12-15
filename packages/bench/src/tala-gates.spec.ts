import { describe, expect, it } from 'vitest';
import { shouldCountTalaInstructions, TALA_SKIP_UNRELATED, talaSpeedGates } from './tala-gates.ts';

describe('shouldCountTalaInstructions', () => {
  it('always counts on non-PR events and local runs', () => {
    for (const event of ['push', 'merge_group', 'workflow_dispatch', undefined]) {
      expect(
        shouldCountTalaInstructions({ event, changedFiles: ['packages/diagram-pie/src/a.ts'] }),
        String(event)
      ).toBe(true);
    }
  });

  it('always counts when forced via BENCH_TALA_INSTRUCTIONS', () => {
    for (const forceEnv of ['1', 'true']) {
      expect(
        shouldCountTalaInstructions({
          event: 'pull_request',
          changedFiles: ['packages/diagram-pie/src/a.ts'],
          forceEnv,
        }),
        forceEnv
      ).toBe(true);
    }
  });

  it('counts when changed files on a PR are unknown or empty', () => {
    expect(shouldCountTalaInstructions({ event: 'pull_request', changedFiles: undefined })).toBe(
      true
    );
    expect(shouldCountTalaInstructions({ event: 'pull_request', changedFiles: [] })).toBe(true);
  });

  it('counts on a PR touching layout-tala, core layout, or bench', () => {
    for (const file of [
      'packages/layout-tala/src/engine/index.ts',
      'packages/core/src/layout/layered.ts',
      'packages/bench/src/tala-instructions.ts',
    ]) {
      expect(
        shouldCountTalaInstructions({
          event: 'pull_request',
          changedFiles: ['packages/diagram-pie/src/a.ts', file],
        }),
        file
      ).toBe(true);
    }
  });

  it('skips on a PR whose changes are outside TALA, core layout, and bench', () => {
    expect(
      shouldCountTalaInstructions({
        event: 'pull_request',
        changedFiles: [
          'packages/diagram-flowchart/src/renderer.ts',
          'packages/core/src/svg/writer.ts',
          'docs/syntax/flowchart.md',
        ],
        forceEnv: '0',
      })
    ).toBe(false);
  });
});

describe('talaSpeedGates skip detail', () => {
  it('uses an explicit skip reason when counts are intentionally skipped on an unrelated PR', () => {
    const gates = talaSpeedGates(undefined, 'enforce', TALA_SKIP_UNRELATED);
    expect(gates.map((g) => [g.id, g.status, g.enforced])).toEqual([
      ['tala-speed', 'skip', false],
      ['tala-adapter', 'skip', false],
    ]);
    for (const gate of gates) {
      expect(gate.detail).toBe(TALA_SKIP_UNRELATED);
    }
  });
});
