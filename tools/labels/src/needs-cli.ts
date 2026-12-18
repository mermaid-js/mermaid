/**
 * `node tools/labels/src/needs-cli.ts`: the `needs:` rules of needs.ts, run by labels-needs.yml.
 *
 *   needs-cli.ts          apply the rules to the event in GITHUB_EVENT_NAME / GITHUB_EVENT_PATH
 *   needs-cli.ts stale    close the open issues whose `needs: info` is older than 30 days
 */
import { readFileSync } from 'node:fs';
import { addLabels, api, openIssues, removeLabel, repo, summary } from './github.ts';
import {
  actionLog,
  expiredInfo,
  INFO,
  INFO_CLOSE_COMMENT,
  needsActions,
  type NeedsEvent,
} from './needs.ts';

/** The event GitHub Actions hands the workflow: its name and its payload. */
function readEvent(): { name: string; event: NeedsEvent } {
  const path = process.env.GITHUB_EVENT_PATH ?? '';
  const event = JSON.parse(readFileSync(path, 'utf8')) as NeedsEvent;
  return { name: process.env.GITHUB_EVENT_NAME ?? '', event };
}

function onEvent(): void {
  const { name, event } = readEvent();
  const number = event.issue.number;
  const actions = needsActions(name, event);
  addLabels(number, actions.add);
  for (const label of actions.remove) removeLabel(number, label);
  process.stdout.write(actionLog(number, actions));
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
