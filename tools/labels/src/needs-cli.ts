/**
 * `node tools/labels/src/needs-cli.ts`: the `needs:` rules of needs.ts, run by labels-needs.yml.
 *
 *   needs-cli.ts          apply the rules to the event in GITHUB_EVENT_NAME / GITHUB_EVENT_PATH
 *   needs-cli.ts stale    close the open issues whose `needs: info` is older than 30 days
 */
import { readFileSync } from 'node:fs';
import { addLabels, api, openIssues, removeLabel, repo, summary } from './github.ts';
import { expiredInfo, INFO, INFO_CLOSE_COMMENT, needsActions, type NeedsEvent } from './needs.ts';

function onEvent(): void {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH ?? '', 'utf8')) as NeedsEvent;
  const { add, remove } = needsActions(process.env.GITHUB_EVENT_NAME ?? '', event);
  const number = event.issue.number;
  addLabels(number, add);
  for (const label of remove) removeLabel(number, label);
  for (const label of add) process.stdout.write(`#${number}: added ${label}\n`);
  for (const label of remove) process.stdout.write(`#${number}: removed ${label}\n`);
}

function closeExpired(): void {
  const expired = expiredInfo(openIssues([INFO]), Date.now());
  for (const issue of expired) {
    api(['-X', 'POST', `repos/${repo()}/issues/${issue.number}/comments`], {
      body: INFO_CLOSE_COMMENT,
    });
    api(['-X', 'PATCH', `repos/${repo()}/issues/${issue.number}`], {
      state: 'closed',
      state_reason: 'not_planned',
    });
  }
  const lines = expired.map((issue) => `- [#${issue.number}](${issue.url}) ${issue.title}`);
  summary([`## Closed after 30 days of \`${INFO}\` (${expired.length})`, '', ...lines].join('\n'));
}

if (process.argv[2] === 'stale') closeExpired();
else onEvent();
