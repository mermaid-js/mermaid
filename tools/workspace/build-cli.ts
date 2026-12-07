/**
 * `pnpm build` CLI: incremental topological build across all buildable workspace packages
 * (`build.ts`). Pass `--force` (or set `MERMAID_BUILD_FORCE=1`) to bypass the content-hash cache.
 */
import { ROOT } from './diagrams.ts';
import { runBuild } from './build.ts';
import { printFailedOutputs } from './typecheck.ts';

const force = process.argv.includes('--force');

const summary = await runBuild({
  root: ROOT,
  force,
  color: process.stdout.isTTY,
});

printFailedOutputs(
  summary.results
    .filter((r) => !r.ok && !r.skipped)
    .map((item) => ({ label: item.pkg.dir, ms: item.ms, output: item.output }))
);

if (summary.ok) {
  process.stdout.write(
    `build: ${summary.built} built, ${summary.cached} cached (${summary.total} packages) in ${summary.seconds.toFixed(1)} s\n`
  );
} else {
  const skippedNote = summary.skipped > 0 ? `, ${summary.skipped} skipped` : '';
  process.stderr.write(
    `\nbuild: ${summary.failed} failed${skippedNote} of ${summary.total} packages in ${summary.seconds.toFixed(1)} s\n`
  );
  process.exitCode = 1;
}
