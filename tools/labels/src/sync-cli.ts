/**
 * `pnpm exec tsx tools/labels/src/sync-cli.ts`: reports, in the job summary, what making the
 * repository's labels match `.github/labels.yml` would take (sync.ts). Report only: it reads the
 * repository's labels and writes nothing to GitHub. It fails when the labels file has a problem.
 */
import { api, repo, summary } from './github.ts';
import { loadSoundLabels } from './labels.ts';
import { planSync, renderReport, type RepoLabel } from './sync.ts';

const { file, labels } = loadSoundLabels();
const pages = api([
  `repos/${repo()}/labels?per_page=100`,
  '--paginate',
  '--slurp',
]) as RepoLabel[][];
summary(renderReport(planSync(file, labels, pages.flat()), repo()));
