/**
 * The `needs:` labels' workflow rules (D954). Each label has one owner that takes it off on a
 * named event, so none of them goes stale:
 *
 * - `needs: triage` comes back when an open issue's description is edited, or when a maintainer
 *   comments `/retriage`. Only the triage agent takes it off.
 * - `needs: info` comes off when the issue's author comments. After 30 days without that, the
 *   issue is closed as not planned.
 * - `needs: decision` comes off when the issue is closed, or when a maintainer's comment starts
 *   with `Decision:`.
 */
export const TRIAGE = 'needs: triage';
export const INFO = 'needs: info';
export const DECISION = 'needs: decision';
export const INFO_DAYS = 30;

const MAINTAINERS: ReadonlySet<string> = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);
const DAY_MS = 24 * 60 * 60 * 1000;

export interface IssuePayload {
  readonly number: number;
  readonly state: string;
  readonly user: { readonly login: string } | null;
  readonly labels: readonly { readonly name: string }[];
  readonly pull_request?: unknown;
}
/** The parts of an `issues` or `issue_comment` event payload that the rules read. */
export interface NeedsEvent {
  readonly action: string;
  readonly issue: IssuePayload;
  readonly changes?: { readonly body?: unknown };
  readonly comment?: {
    readonly body: string;
    readonly user: { readonly login: string } | null;
    readonly author_association: string;
  };
}

export interface NeedsActions {
  readonly add: readonly string[];
  readonly remove: readonly string[];
}

/** What a new comment does: `/retriage`, `Decision:`, or the author's reply to `needs: info`. */
function onComment(event: NeedsEvent, has: (label: string) => boolean): NeedsActions {
  const comment = event.comment;
  if (event.action !== 'created' || comment === undefined) return { add: [], remove: [] };
  const maintainer = MAINTAINERS.has(comment.author_association);
  const retriage = maintainer && event.issue.state === 'open' && /^\/retriage\b/.test(comment.body);
  const decided = maintainer && comment.body.startsWith('Decision:');
  const replied = comment.user !== null && comment.user.login === event.issue.user?.login;
  return {
    add: retriage && !has(TRIAGE) ? [TRIAGE] : [],
    remove: [
      ...(decided && has(DECISION) ? [DECISION] : []),
      ...(replied && has(INFO) ? [INFO] : []),
    ],
  };
}

/** What an `issues` or `issue_comment` event does to the `needs:` labels. Pull requests: nothing. */
export function needsActions(eventName: string, event: NeedsEvent): NeedsActions {
  const none = { add: [], remove: [] };
  if (event.issue.pull_request !== undefined && event.issue.pull_request !== null) return none;
  const has = (label: string) => event.issue.labels.some((l) => l.name === label);
  if (eventName === 'issue_comment') return onComment(event, has);
  if (eventName !== 'issues') return none;
  if (event.action === 'closed' && has(DECISION)) return { add: [], remove: [DECISION] };
  const bodyEdited = event.action === 'edited' && event.changes?.body !== undefined;
  if (bodyEdited && event.issue.state === 'open' && !has(TRIAGE))
    return { add: [TRIAGE], remove: [] };
  return none;
}

/** One log line per label the actions add or remove, for the workflow's output. */
export function actionLog(number: number, actions: NeedsActions): string {
  const added = actions.add.map((label) => `#${number}: added ${label}\n`);
  const removed = actions.remove.map((label) => `#${number}: removed ${label}\n`);
  return [...added, ...removed].join('');
}

/** The open issues whose `needs: info` was added more than {@link INFO_DAYS} days before `now`. */
export function expiredInfo<
  T extends {
    readonly labels: readonly string[];
    readonly labeledAt: Readonly<Record<string, string>>;
  },
>(issues: readonly T[], now: number): T[] {
  return issues.filter((issue) => {
    const since = issue.labeledAt[INFO];
    return (
      issue.labels.includes(INFO) &&
      since !== undefined &&
      now - Date.parse(since) > INFO_DAYS * DAY_MS
    );
  });
}

export const INFO_CLOSE_COMMENT = `We haven't heard back in ${INFO_DAYS} days, so we're closing this for now. If you can still add what's missing, just comment and we'll reopen it.`;
