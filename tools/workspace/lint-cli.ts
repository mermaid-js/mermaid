/**
 * `pnpm lint`: oxlint, Prettier and cspell, side by side (`parallel.ts`). Each runs to the end;
 * the exit code is 1 when any failed.
 *
 * oxlint lints the whole workspace in one process, the type-aware rules included (through
 * oxlint-tsgolint), and needs no cache: a cold run takes well under a minute.
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { ROOT } from './diagrams.ts';
import { printResult, runAll, type Task } from './parallel.ts';

const require = createRequire(import.meta.url);
const oxlint = join(dirname(require.resolve('oxlint/package.json')), 'bin', 'oxlint');
const prettier = join(dirname(require.resolve('prettier/package.json')), 'bin', 'prettier.cjs');
const cspell = join(ROOT, 'node_modules', 'cspell', 'bin.mjs');

const tasks: Task[] = [
  {
    label: 'oxlint',
    command: process.execPath,
    args: [oxlint, '--quiet'],
  },
  {
    label: 'prettier --check',
    command: process.execPath,
    args: [prettier, '--cache', '--check', '.'],
  },
  {
    label: 'cspell',
    command: process.execPath,
    args: [
      cspell,
      '--no-progress',
      '--no-summary',
      '--gitignore',
      '--gitignore-root',
      '.',
      '--cache',
      '--cache-strategy',
      'content',
      '--cache-location',
      'node_modules/.cache/cspell/.cspellcache',
      'packages/**/*.ts',
      'tools/**/*.{ts,js}',
    ],
  },
];

const results = await runAll(tasks, { cwd: ROOT, onDone: printResult });
const failed = results.filter((r) => !r.ok);
process.stdout.write(`lint: ${results.length - failed.length} of ${results.length} steps passed\n`);
if (failed.length > 0) process.exitCode = 1;
