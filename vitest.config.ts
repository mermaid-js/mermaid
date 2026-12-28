import { defineConfig } from 'vitest/config';
import { DurationSequencer } from './tools/ci/duration-sequencer.ts';
import { noLiveV12 } from './tools/vitest/no-live-v12.ts';

// Workspace packages resolve to their TypeScript sources via the `mermaid-source` export
// condition, so no build is needed before testing.
const resolve = { conditions: ['mermaid-source'] };
// D863: no conformance spec loads mermaid@12; v12's results come from the capture.
const plugins = [noLiveV12()];
const ssr = { resolve: { conditions: ['mermaid-source'], externalConditions: ['mermaid-source'] } };
const exclude = ['**/node_modules/**', '**/dist/**', 'tools/**/fixtures/**'];

// Gantt computes in local time (D270), so its specs run twice: pinned to UTC, and in a zone
// with DST changes. Every `*.spec.ts` under the package, gantt's conformance specs (the
// schedule parity among them) and the interactions plugin's gantt spec join both runs and no
// other; a case for one zone reads the zone (`Intl.DateTimeFormat().resolvedOptions().timeZone`)
// and skips in the other.
const GANTT_SPECS = [
  'packages/diagram-gantt/src/**/*.spec.ts',
  'packages/conformance/src/gantt/**/*.spec.ts',
  'packages/plugin-interactions/src/gantt.spec.ts',
];
const GANTT_ZONES = { 'gantt-utc': 'UTC', 'gantt-la': 'America/Los_Angeles' };

// R-LANG-4's PR check times an editing cycle against bare parses, as a ratio of CPU times
// (bench's language.ts). With other spec files busy on the other cores the cycle's CPU cost
// rises more than a parse's, and packet's read 4.59–4.93 against its 4.5 bar on busy CI
// runners (quiet runs: 4.0–4.1). These files run in a project of their own, one file at a
// time, after every other project has finished (`groupOrder` 1), so nothing runs beside them.
// (`VITEST_MAX_WORKERS` overrides the project's single worker too: they still run last.)
const LANGUAGE_BUDGET_SPECS = ['packages/bench/src/language-budget*.spec.ts'];

// The stress specs check that a parser or layout is linear in its input as a ratio of two
// timings, against a bar a busy CI runner's noise can cross (24.55 and 24.94 against 24, a
// small run read as 0 ms). On CI a failed one is measured again, up to twice, before it
// fails; locally a failure shows at once. The budget specs above are retried the same way.
const TIMING_SPECS = ['packages/*/src/**/*stress*.spec.ts', 'packages/*/src/**/*-linear.spec.ts'];
const timingRetry = process.env.CI ? 2 : 0;

// CI's runners are slower and noisier than a laptop, so a test gets 20 s there, not the 5 s
// default. Locally the default stays, so a test that grows slow shows at once.
const testTimeout = process.env.CI ? 20_000 : 5000;

// One root config for the whole workspace. Tests run in plain Node: there is no DOM
// shim anywhere (R-ARCH-1).
export default defineConfig({
  resolve,
  ssr,
  plugins,
  test: {
    environment: 'node',
    testTimeout,
    // Off unless asked for (`--coverage`). fallow reads the Istanbul JSON for its CRAP scores
    // (#722): the PR's structural audit and the nightly run. A failed test still writes it.
    coverage: { provider: 'v8', reporter: ['json'], reportOnFailure: true },
    // `--shard=i/n` (CI's unit shards) splits the files by their measured durations, not into
    // equal counts (#984); tools/ci/test-durations.json holds the durations.
    sequence: { sequencer: DurationSequencer },
    projects: [
      {
        resolve,
        ssr,
        plugins,
        test: {
          name: 'workspace',
          environment: 'node',
          testTimeout,
          include: [
            'packages/*/src/**/*.spec.ts',
            'tools/**/*.spec.ts',
            // Unit tests of the Playwright helpers the v13 visual baseline uses (R-TEST-5).
            'e2e/helpers/mmd-snapshots.spec.ts',
            'e2e/helpers/applitools.spec.ts',
            'e2e/helpers/argos-metadata.spec.ts',
            'e2e/helpers/platform-harness.spec.ts',
          ],
          exclude: [...exclude, ...GANTT_SPECS, ...LANGUAGE_BUDGET_SPECS, ...TIMING_SPECS],
        },
      },
      {
        resolve,
        ssr,
        plugins,
        test: {
          name: 'timing',
          environment: 'node',
          testTimeout,
          include: TIMING_SPECS,
          exclude: [...exclude, ...GANTT_SPECS],
          retry: timingRetry,
        },
      },
      ...Object.entries(GANTT_ZONES).map(([name, TZ]) => ({
        resolve,
        ssr,
        plugins,
        test: {
          name,
          environment: 'node' as const,
          testTimeout,
          include: GANTT_SPECS,
          exclude,
          env: { TZ },
        },
      })),
      {
        resolve,
        ssr,
        plugins,
        test: {
          name: 'language-budget',
          environment: 'node',
          testTimeout,
          include: LANGUAGE_BUDGET_SPECS,
          exclude,
          fileParallelism: false,
          maxWorkers: 1,
          sequence: { groupOrder: 1 },
          retry: timingRetry,
        },
      },
    ],
  },
});
