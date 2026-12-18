/**
 * `node tools/labels/src/needs-cli.ts`: the `needs:` rules of needs.ts, run by labels-needs.yml.
 *
 *   needs-cli.ts          apply the rules to the event in GITHUB_EVENT_NAME / GITHUB_EVENT_PATH
 *   needs-cli.ts stale    close the open issues whose `needs: info` is older than 30 days
 */
import { readFileSync } from 'node:fs';
import { addLabels, api, removeLabel, repo, summary } from './github.ts';
import { openIssues, readIssue, readReplies, type IssueRecord } from './issues.ts';
import {
  actionLog,
  answeredSince,
  closingRemoves,
  expiredInfo,
  INFO,
  INFO_CLOSE_COMMENT,
  needsActions,
  stillAwaitingReply,
  stillExpired,
  type NeedsEvent,
} from './needs.ts';

const setState = (number: number, state: 'open' | 'closed'): void => {
  const reason = state === 'closed' ? { state_reason: 'not_planned' } : {};
  api(['-X', 'PATCH', `repos/${repo()}/issues/${number}`], { state, ...reason });
};

/** The event GitHub Actions hands the workflow: its name and its payload. */
function readEvent(): { name: string; event: NeedsEvent } {
  const path = process.env.GITHUB_EVENT_PATH ?? '';
  const event = JSON.parse(readFileSync(path, 'utf8')) as NeedsEvent;
  return { name: process.env.GITHUB_EVENT_NAME ?? '', event };
}

/**
 * The author's reply to a closed issue: reopen it before taking `needs: info` off, so a failed
 * reopen leaves the label on and the next reply tries again. Read the issue first: if the label is
 * gone, another run handled the reply and a later close stands.
 */
function reopenIfAwaiting(number: number): boolean {
  if (!stillAwaitingReply(readIssue(number))) return false;
  setState(number, 'open');
  return true;
}

function onEvent(): void {
  const { name, event } = readEvent();
  const number = event.issue.number;
  const planned = needsActions(name, event);
  const actions = planned.reopen ? { ...planned, reopen: reopenIfAwaiting(number) } : planned;
  addLabels(number, actions.add);
  for (const label of actions.remove) removeLabel(number, label);
  process.stdout.write(actionLog(number, actions));
}

/**
 * Closes one expired issue, after reading it again: an author who replied since the list was
 * read took `needs: info` off, and then the issue stays open. If the author commented after the
 * label was added and the label is still on, the reply was not fully handled: the label comes
 * off and the issue stays open. A close made with the workflow's
 * token starts no event job, so `needs: decision` comes off here. `needs: info` stays on, so the
 * author's reply can reopen the issue.
 */
function closeIfStillExpired(found: IssueRecord): boolean {
  const now = readIssue(found.number);
  if (!stillExpired(found, now)) return false;
  if (answeredSince(readReplies(found.number), now.labeledAt[INFO])) {
    // The author answered but the label stayed on: finish what the event job started.
    removeLabel(found.number, INFO);
    process.stdout.write(`#${found.number}: answered, removed ${INFO}\n`);
    return false;
  }
  api(['-X', 'POST', `repos/${repo()}/issues/${found.number}/comments`], {
    body: INFO_CLOSE_COMMENT,
  });
  setState(found.number, 'closed');
  for (const label of closingRemoves(now)) removeLabel(found.number, label);
  return true;
}

function closeExpired(): void {
  const closed = expiredInfo(openIssues([INFO]), Date.now()).filter(closeIfStillExpired);
  const lines = closed.map((issue) => `- [#${issue.number}](${issue.url}) ${issue.title}`);
  summary([`## Closed after 30 days of \`${INFO}\` (${closed.length})`, '', ...lines].join('\n'));
}

if (process.argv[2] === 'stale') closeExpired();
else onEvent();
