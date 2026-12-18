/**
 * `pnpm exec tsx tools/labels/src/sync-cli.ts`: reports, in the job summary, what making the
 * repository's labels match `.github/labels.yml` would take (sync.ts). Report only: it reads the
 * repository's labels and writes nothing to GitHub. It fails when the labels file has a problem.
 *
 *   sync-cli.ts --apply --dry-run   print the calls of migration step 2 (apply.ts); send none
 *   sync-cli.ts --apply             rename, then create, the labels the plan lists; never delete
 *
 * `--apply` is run by hand, by a maintainer, as `tools/labels/README.md` says. No workflow runs it.
 */
import { applyCalls, renderApply, renderCall, sendInOrder } from './apply.ts';
import { repo, repoLabels, sendLabelCall, summary } from './github.ts';
import { loadSoundLabels } from './labels.ts';
import { planSync, renderReport, type RepoLabel } from './sync.ts';

const { file, labels } = loadSoundLabels();
const plan = planSync(file, labels, repoLabels<RepoLabel>());

function apply(dryRun: boolean): void {
  const calls = applyCalls(plan, labels, repo());
  const head = `${plan.rename.length} renames, then ${plan.create.length} creates, in ${repo()}. Nothing is deleted; ${plan.collide.length} blocked renames are left alone.`;
  if (dryRun) {
    process.stdout.write(`Dry run: ${head}\n${calls.map(renderCall).join('\n')}\n`);
    return;
  }
  process.stdout.write(`Applying: ${head}\n`);
  const result = sendInOrder(calls, sendLabelCall);
  process.stdout.write(`${renderApply(result, calls.length)}\n`);
  if (result.failed !== undefined) process.exitCode = 1;
}

if (process.argv.includes('--apply')) apply(process.argv.includes('--dry-run'));
else summary(renderReport(plan, repo()));
