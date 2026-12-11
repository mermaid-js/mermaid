import { describe, expect, it } from 'vitest';
import type { TestSpecification, Vitest } from 'vitest/node';
import { DurationSequencer } from './duration-sequencer.ts';

const ROOT = '/repo';

function makeSpec(
  relPath: string,
  options: { project?: string; groupOrder?: number } = {}
): TestSpecification {
  const { project = 'workspace', groupOrder = 0 } = options;
  return {
    moduleId: `${ROOT}/${relPath}`,
    project: {
      name: project,
      config: { sequence: { groupOrder } },
    },
  } as unknown as TestSpecification;
}

function makeCtx(shard?: { index: number; count: number }): Vitest {
  return { config: { root: ROOT, shard } } as unknown as Vitest;
}

describe('DurationSequencer', () => {
  describe('sort', () => {
    it('sorts files descending by recorded duration', async () => {
      const durations = {
        'a.spec.ts': 100,
        'b.spec.ts': 5000,
        'c.spec.ts': 1200,
      };
      const sequencer = new DurationSequencer(makeCtx(), durations);
      const sorted = await sequencer.sort([
        makeSpec('a.spec.ts'),
        makeSpec('b.spec.ts'),
        makeSpec('c.spec.ts'),
      ]);
      expect(sorted.map((s) => s.moduleId)).toEqual([
        `${ROOT}/b.spec.ts`,
        `${ROOT}/c.spec.ts`,
        `${ROOT}/a.spec.ts`,
      ]);
    });

    it('falls back to the table median for unknown files and breaks ties deterministically by key', async () => {
      // Median of [100, 500, 900] is 500.
      const durations = {
        'fast.spec.ts': 100,
        'mid.spec.ts': 500,
        'slow.spec.ts': 900,
      };
      const sequencer = new DurationSequencer(makeCtx(), durations);
      const sorted = await sequencer.sort([
        makeSpec('fast.spec.ts'),
        makeSpec('z-unknown.spec.ts'),
        makeSpec('a-unknown.spec.ts'),
        makeSpec('mid.spec.ts'),
        makeSpec('slow.spec.ts'),
      ]);
      expect(sorted.map((s) => s.moduleId)).toEqual([
        `${ROOT}/slow.spec.ts`,
        `${ROOT}/a-unknown.spec.ts`,
        `${ROOT}/mid.spec.ts`,
        `${ROOT}/z-unknown.spec.ts`,
        `${ROOT}/fast.spec.ts`,
      ]);
    });

    it('breaks ties across projects by project name then path', async () => {
      const durations = { 'gantt.spec.ts': 1000 };
      const sequencer = new DurationSequencer(makeCtx(), durations);
      const sorted = await sequencer.sort([
        makeSpec('gantt.spec.ts', { project: 'gantt-utc' }),
        makeSpec('gantt.spec.ts', { project: 'gantt-la' }),
      ]);
      expect(sorted.map((s) => s.project.name)).toEqual(['gantt-la', 'gantt-utc']);
    });

    it('keeps lower sequence.groupOrder projects ahead of higher ones regardless of duration', async () => {
      const durations = {
        'fast-default.spec.ts': 10,
        'slow-budget.spec.ts': 50_000,
        'slow-default.spec.ts': 3000,
      };
      const sequencer = new DurationSequencer(makeCtx(), durations);
      const sorted = await sequencer.sort([
        makeSpec('slow-budget.spec.ts', { project: 'language-budget', groupOrder: 1 }),
        makeSpec('fast-default.spec.ts', { project: 'workspace', groupOrder: 0 }),
        makeSpec('slow-default.spec.ts', { project: 'timing', groupOrder: 0 }),
      ]);
      expect(sorted.map((s) => s.moduleId)).toEqual([
        `${ROOT}/slow-default.spec.ts`,
        `${ROOT}/fast-default.spec.ts`,
        `${ROOT}/slow-budget.spec.ts`,
      ]);
    });
  });

  describe('shard', () => {
    it('returns all files untouched when shard is unset', async () => {
      const sequencer = new DurationSequencer(makeCtx(), { 'a.spec.ts': 100 });
      const files = [makeSpec('b.spec.ts'), makeSpec('a.spec.ts')];
      expect(await sequencer.shard(files)).toEqual(files);
    });

    it('balances specs by recorded duration across shards', async () => {
      const durations = {
        'long.spec.ts': 1000,
        's1.spec.ts': 400,
        's2.spec.ts': 400,
        's3.spec.ts': 200,
      };
      const files = [
        makeSpec('s3.spec.ts'),
        makeSpec('long.spec.ts'),
        makeSpec('s1.spec.ts'),
        makeSpec('s2.spec.ts'),
      ];
      const shard1 = await new DurationSequencer(makeCtx({ index: 1, count: 2 }), durations).shard(
        files
      );
      const shard2 = await new DurationSequencer(makeCtx({ index: 2, count: 2 }), durations).shard(
        files
      );
      expect(shard1.map((s) => s.moduleId)).toEqual([`${ROOT}/long.spec.ts`]);
      expect(shard2.map((s) => s.moduleId)).toEqual([
        `${ROOT}/s1.spec.ts`,
        `${ROOT}/s2.spec.ts`,
        `${ROOT}/s3.spec.ts`,
      ]);
    });
  });
});
