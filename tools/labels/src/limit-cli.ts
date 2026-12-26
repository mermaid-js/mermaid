/**
 * `node tools/labels/src/limit-cli.ts <number>`: applies the family limit to one issue or PR
 * (limit.ts). Run by `labels-limit.yml` on `labeled` and by `pr-labeler.yml` after the path
 * labeler, whose labels start no workflow of their own.
 */
import { addLabels, api, removeLabel, repo } from './github.ts';
import { collapse } from './limit.ts';

const number = Number(process.argv[2]);
if (!Number.isInteger(number) || number <= 0) {
  process.stderr.write('Usage: limit-cli.ts <issue or PR number> (GH_TOKEN and REPO set)\n');
  process.exit(1);
}
const current = (
  api([`repos/${repo()}/issues/${number}/labels?per_page=100`]) as { name: string }[]
).map((l) => l.name);
const { remove, add } = collapse(current);
addLabels(number, add);
for (const label of remove) removeLabel(number, label);
if (remove.length > 0)
  process.stdout.write(`#${number}: ${remove.join(', ')} → ${add.join(', ') || 'kept several'}\n`);
