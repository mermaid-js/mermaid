/**
 * The changesets the next `changeset version` applies (R-REL-2, D944).
 *
 * Outside pre mode that is every changeset file. `.changeset/pre.json` exists only until the
 * first release after the betas: in mode `exit` it consumes every file too, the ones the betas
 * already applied included, and `changeset version` then deletes it. In mode `pre` the files stay
 * after a version, and the ones already applied are listed in `pre.json` `changesets`.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface PreState {
  mode: 'pre' | 'exit';
  tag: string;
  changesets: string[];
}

/** `.changeset/pre.json`, or undefined when Changesets is not in (or leaving) pre mode. */
export function preState(root: string): PreState | undefined {
  const file = join(root, '.changeset', 'pre.json');
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as PreState) : undefined;
}

export function pendingChangesets(root: string): string[] {
  const pre = preState(root);
  const consumed = new Set(pre?.mode === 'pre' ? pre.changesets : []);
  return readdirSync(join(root, '.changeset'))
    .filter((f) => f.endsWith('.md') && f !== 'README.md')
    .map((f) => f.slice(0, -3))
    .filter((id) => !consumed.has(id))
    .sort();
}
