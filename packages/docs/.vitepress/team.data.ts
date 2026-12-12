import { execFileSync } from 'node:child_process';
import { defineLoader } from 'vitepress';
import contributorsByCommits from './contributor-names.json' with { type: 'json' };
import { activityYears, splitTeam } from './teamActivity.js';
import { teamMembers } from './teamMembers.js';

declare const data: ReturnType<typeof splitTeam>;
export { data };

function readHistory(now: Date) {
  const git = (...args: string[]) =>
    execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  try {
    // Ignore feature branches and unmerged work in the docs checkout.
    const branches = git(
      'for-each-ref',
      '--format=%(refname)',
      'refs/remotes/origin/develop',
      'refs/remotes/origin/master'
    )
      .trim()
      .split('\n');
    if (!branches[0]) {
      return '';
    }
    // Limit the log size. splitTeam checks the exact cutoff using the author date.
    return git(
      'log',
      `--since=${now.getUTCFullYear() - activityYears - 1}-12-01`,
      '--format=%at%x09%an%x09%ae%x09%P%x09%s',
      ...branches,
      '--'
    );
  } catch {
    // Exported sources may have no Git metadata. Use the verified roster dates.
    return '';
  }
}

export default defineLoader({
  watch: ['./teamMembers.ts', './contributor-names.json'],
  load() {
    const now = new Date();
    return splitTeam(teamMembers, now, readHistory(now), contributorsByCommits);
  },
});
