/**
 * `pnpm typecheck` CLI: runs all workspace and root TypeScript projects incrementally in a
 * bounded persistent worker pool (`typecheck.ts`). Prints full diagnostics for any failed
 * project and a concise summary line.
 */
import { ROOT } from './diagrams.ts';
import { printFailedOutputs, runTypecheck } from './typecheck.ts';

const summary = await runTypecheck({
  root: ROOT,
  color: process.stdout.isTTY,
});

printFailedOutputs(
  summary.results
    .filter((r) => !r.ok)
    .map((item) => ({ label: item.step.label, ms: item.ms, output: item.output }))
);

if (summary.ok) {
  process.stdout.write(
    `typecheck: ${summary.passed}/${summary.total} projects passed in ${summary.seconds.toFixed(1)} s (${summary.lanes} workers)\n`
  );
} else {
  process.stderr.write(
    `\ntypecheck: ${summary.failed} of ${summary.total} projects failed in ${summary.seconds.toFixed(1)} s\n`
  );
  process.exitCode = 1;
}
