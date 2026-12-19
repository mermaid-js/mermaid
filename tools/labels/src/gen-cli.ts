/**
 * `pnpm gen:labels`: writes the files that follow from `.github/labels.yml` (render.ts). With
 * `--check` it writes nothing and fails when one of them is stale, for `pnpm check:static`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadSoundLabels, ROOT } from './labels.ts';
import {
  AGENT_DOC,
  CONTRIBUTOR_PAGE,
  DEFINED_LABELS,
  LABELER_FILE,
  renderAgentDoc,
  renderContributorSection,
  renderDefinedLabels,
  renderLabeler,
  spliceSection,
} from './render.ts';

const { file, labels } = loadSoundLabels();
const read = (path: string) =>
  existsSync(join(ROOT, path)) ? readFileSync(join(ROOT, path), 'utf8') : '';
const files = new Map([
  [LABELER_FILE, renderLabeler(labels)],
  [DEFINED_LABELS, renderDefinedLabels(file, labels)],
  [AGENT_DOC, renderAgentDoc(file, labels)],
  [CONTRIBUTOR_PAGE, spliceSection(read(CONTRIBUTOR_PAGE), renderContributorSection(labels))],
]);
// --check writes nothing and fails on the first difference it lists; without it, write them.
const check = process.argv.includes('--check');
for (const [path, text] of files) {
  if (read(path) === text) continue;
  if (check) {
    process.stderr.write(`${path} is stale: run \`pnpm gen:labels\`\n`);
    process.exitCode = 1;
  } else {
    mkdirSync(dirname(join(ROOT, path)), { recursive: true });
    writeFileSync(join(ROOT, path), text);
    process.stdout.write(`wrote ${path}\n`);
  }
}
