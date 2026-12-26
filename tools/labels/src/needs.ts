/**
 * The `needs:` labels' workflow rules (D954). Each label has one owner that takes it off on a
 * named event, so none of them goes stale:
 *
 * - `needs: triage` comes back when an open issue's description is edited, or when a maintainer
 *   comments `/retriage`. Only the triage agent takes it off.
 * - `needs: info` comes off when the issue's author comments. After 30 days without that, the
 *   issue is closed as not planned and keeps the label; the author's comment then reopens it.
 *   That close starts no event. A person's close does, and takes `needs: info` off with it, so a
 *   reply to an issue a maintainer closed as completed or duplicate reopens nothing. A person's
 *   reopen takes it off too, so the next daily run does not close the issue again.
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
  /** Reopen the issue: its author answered after it was closed for want of info. */
  readonly reopen: boolean;
}

const NONE: NeedsActions = { add: [], remove: [], reopen: false };

type Comment = NonNullable<NeedsEvent['comment']>;

const isMaintainer = (comment: Comment): boolean => MAINTAINERS.has(comment.author_association);

const isAuthor = (event: NeedsEvent, comment: Comment): boolean =>
  comment.user !== null && comment.user.login === event.issue.user?.login;

/** A maintainer's `/retriage` on an open issue. */
const asksRetriage = (event: NeedsEvent, comment: Comment): boolean =>
  isMaintainer(comment) && event.issue.state === 'open' && /^\/retriage\b/.test(comment.body);

/** A maintainer's comment that starts with `Decision:`. */
const decides = (comment: Comment): boolean =>
  isMaintainer(comment) && comment.body.startsWith('Decision:');

/** The labels a comment takes off: `needs: decision` on a decision, `needs: info` on the reply. */
function commentRemoves(
  event: NeedsEvent,
  comment: Comment,
  has: (l: string) => boolean
): string[] {
  const decided = decides(comment) && has(DECISION);
  const answered = isAuthor(event, comment) && has(INFO);
  return [decided ? [DECISION] : [], answered ? [INFO] : []].flat();
}

/** What a new comment does: `/retriage`, `Decision:`, or the author's reply to `needs: info`. */
function onComment(event: NeedsEvent, has: (label: string) => boolean): NeedsActions {
  const comment = event.comment;
  if (event.action !== 'created' || comment === undefined) return NONE;
  const remove = commentRemoves(event, comment, has);
  return {
    add: asksRetriage(event, comment) && !has(TRIAGE) ? [TRIAGE] : [],
    remove,
    // The author answered an issue that was closed for want of it.
    reopen: remove.includes(INFO) && event.issue.state === 'closed',
  };
}

/** What an `issues` or `issue_comment` event does to the `needs:` labels. Pull requests: nothing. */
export function needsActions(eventName: string, event: NeedsEvent): NeedsActions {
  if (event.issue.pull_request !== undefined && event.issue.pull_request !== null) return NONE;
  const has = (label: string) => event.issue.labels.some((l) => l.name === label);
  if (eventName === 'issue_comment') return onComment(event, has);
  if (eventName !== 'issues') return NONE;
  return onIssue(event, has);
}

/** What a close, a reopen or an edit of the description does. */
function onIssue(event: NeedsEvent, has: (label: string) => boolean): NeedsActions {
  if (event.action === 'closed') return { ...NONE, remove: [DECISION, INFO].filter(has) };
  // Every reopened event comes from a person or another app: the needs job's own reopen uses
  // the workflow token and starts none. A reopened issue starts afresh, so the 30 days do not
  // close it again the next morning.
  if (event.action === 'reopened') return { ...NONE, remove: [INFO].filter(has) };
  const bodyEdited = event.action === 'edited' && event.changes?.body !== undefined;
  if (bodyEdited && event.issue.state === 'open' && !has(TRIAGE)) return { ...NONE, add: [TRIAGE] };
  return NONE;
}

/** One log line per label the actions add or remove, for the workflow's output. */
export function actionLog(number: number, actions: NeedsActions): string {
  const added = actions.add.map((label) => `#${number}: added ${label}\n`);
  const removed = actions.remove.map((label) => `#${number}: removed ${label}\n`);
  const reopened = actions.reopen ? [`#${number}: reopened\n`] : [];
  return [...added, ...removed, ...reopened].join('');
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

export interface Labelled {
  readonly labels: readonly string[];
  readonly labeledAt: Readonly<Record<string, string>>;
}

/**
 * Whether an issue found expired is still the same unanswered request when the job gets to it:
 * open, still with `needs: info`, added at the same time. An author who replied in between
 * took the label off.
 */
export const stillExpired = (
  found: Labelled,
  now: Labelled & { readonly state: string }
): boolean =>
  now.state === 'open' &&
  now.labels.includes(INFO) &&
  now.labeledAt[INFO] === found.labeledAt[INFO];

/**
 * Whether a reopen the comment asked for still applies, read from the issue as it is now: still
 * closed, still with `needs: info`. Another run may have reopened it and a maintainer closed it
 * again since, and then the label is gone and the close stands.
 */
export const stillAwaitingReply = (now: Labelled & { readonly state: string }): boolean =>
  now.state === 'closed' && now.labels.includes(INFO);

/**
 * Whether the issue's author has commented since `needs: info` was added. Then the request is
 * answered, even if the label is still on because the event job stopped halfway (it reopened the
 * issue but failed to take the label off) or never ran.
 */
export const answeredSince = (
  replies: {
    readonly author: string | null;
    readonly comments: readonly { readonly author: string | null; readonly createdAt: string }[];
  },
  since: string | undefined
): boolean =>
  since !== undefined &&
  replies.author !== null &&
  replies.comments.some(
    (c) => c.author === replies.author && Date.parse(c.createdAt) > Date.parse(since)
  );

/** What closing for want of info takes off: `needs: decision`, which a close always clears. */
export const closingRemoves = (issue: Labelled): string[] =>
  issue.labels.includes(DECISION) ? [DECISION] : [];

export const INFO_CLOSE_COMMENT = `We haven't heard back in ${INFO_DAYS} days, so we're closing this for now. If you can still add what's missing, just comment here and the issue reopens.`;
