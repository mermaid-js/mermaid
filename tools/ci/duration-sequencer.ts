/**
 * The workspace's vitest sequencer (`sequence.sequencer` in vitest.config.ts, #984). Both
 * `shard()` and `sort()` use the per-file durations in `test-durations.json`:
 * - A `--shard=i/n` run takes bin `i` of `balance()` instead of an equal number of files.
 * - `sort()` orders files longest-first within each `sequence.groupOrder` so long files start
 *   immediately on fresh runners that have no Vitest duration cache.
 * A file the table does not know is planned at the table's median.
 *
 * Refresh the table from CI's reports with `tools/ci/durations-cli.ts`.
 */
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { BaseSequencer, type TestSpecification, type Vitest } from 'vitest/node';
import { balance, median } from './shard.ts';

const TABLE = join(import.meta.dirname, 'test-durations.json');

interface WeightedSpec {
  readonly spec: TestSpecification;
  readonly key: string;
  readonly ms: number;
  readonly groupOrder: number;
}

/** Milliseconds by test file, relative to the repository root. Empty when it cannot be read. */
export function readDurations(path = TABLE): Record<string, number> {
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
    if (typeof parsed !== 'object' || parsed === null) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, number] => typeof entry[1] === 'number'
      )
    );
  } catch {
    return {};
  }
}

export class DurationSequencer extends BaseSequencer {
  private readonly durations: Record<string, number>;

  constructor(ctx: Vitest, durations?: Record<string, number>) {
    super(ctx);
    this.durations = durations ?? readDurations();
  }

  private weight(files: readonly TestSpecification[]): WeightedSpec[] {
    const { root } = this.ctx.config;
    const fallback = median(Object.values(this.durations));
    return files.map((spec) => {
      const path = relative(root, spec.moduleId).split('\\').join('/');
      // gantt's specs run in two projects (vitest.config.ts): the project keeps the key unique.
      return {
        spec,
        key: `${spec.project.name}:${path}`,
        ms: this.durations[path] ?? fallback,
        groupOrder: spec.project.config.sequence.groupOrder,
      };
    });
  }

  override shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { shard } = this.ctx.config;
    // vitest calls shard() only when --shard is set; without it every file runs.
    if (!shard) return Promise.resolve(files);
    const bin = balance(this.weight(files), shard.count)[shard.index - 1] ?? [];
    return Promise.resolve(bin.map(({ spec }) => spec));
  }

  override sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const ordered = this.weight(files).sort(
      (a, b) =>
        a.groupOrder - b.groupOrder || b.ms - a.ms || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
    );
    return Promise.resolve(ordered.map(({ spec }) => spec));
  }
}
