import { describe, expect, it } from 'vitest';
import {
  actionLog,
  answeredSince,
  closingRemoves,
  DECISION,
  expiredInfo,
  INFO,
  needsActions,
  stillAwaitingReply,
  stillExpired,
  TRIAGE,
  type NeedsEvent,
} from './needs.ts';

const issue = (labels: string[], extra: Partial<NeedsEvent['issue']> = {}) => ({
  number: 1,
  state: 'open',
  user: { login: 'reporter' },
  labels: labels.map((name) => ({ name })),
  ...extra,
});
const comment = (body: string, login: string, author_association = 'NONE') => ({
  body,
  user: { login },
  author_association,
});
const none = { add: [], remove: [], reopen: false };

describe('the needs rules (D954)', () => {
  it("adds needs: triage when an open issue's description is edited", () => {
    const event = { action: 'edited', issue: issue([]), changes: { body: { from: 'x' } } };
    expect(needsActions('issues', event)).toEqual({ add: [TRIAGE], remove: [], reopen: false });
    expect(
      needsActions('issues', { ...event, changes: { title: { from: 'x' } } } as NeedsEvent)
    ).toEqual(none);
    expect(needsActions('issues', { ...event, issue: issue([], { state: 'closed' }) })).toEqual(
      none
    );
    expect(needsActions('issues', { ...event, issue: issue([TRIAGE]) })).toEqual(none);
  });

  it('adds needs: triage on /retriage from a maintainer only', () => {
    const event = (association: string) => ({
      action: 'created',
      issue: issue([]),
      comment: comment('/retriage please', 'someone', association),
    });
    expect(needsActions('issue_comment', event('MEMBER'))).toEqual({
      add: [TRIAGE],
      remove: [],
      reopen: false,
    });
    expect(needsActions('issue_comment', event('CONTRIBUTOR'))).toEqual(none);
  });

  it('removes needs: info when the author comments, and only then', () => {
    const event = (login: string) => ({
      action: 'created',
      issue: issue([INFO]),
      comment: comment('here', login),
    });
    expect(needsActions('issue_comment', event('reporter'))).toEqual({
      add: [],
      remove: [INFO],
      reopen: false,
    });
    expect(needsActions('issue_comment', event('someone-else'))).toEqual(none);
  });

  it('reopens an issue closed for want of info when its author answers', () => {
    const closed = (labels: string[], login: string) => ({
      action: 'created',
      issue: issue(labels, { state: 'closed' }),
      comment: comment('Here is the diagram.', login),
    });
    expect(needsActions('issue_comment', closed([INFO], 'reporter'))).toEqual({
      add: [],
      remove: [INFO],
      reopen: true,
    });
    expect(needsActions('issue_comment', closed([INFO], 'someone-else'))).toEqual(none);
    // Closed for another reason: a reply does not reopen it.
    expect(needsActions('issue_comment', closed([], 'reporter'))).toEqual(none);
  });

  it('does not reopen an issue a maintainer closed while it needed info', () => {
    // The maintainer closes it as completed: that close takes needs: info off.
    const close = { action: 'closed', issue: issue([INFO], { state: 'closed' }) };
    const onClose = needsActions('issues', close);
    expect(onClose).toEqual({ add: [], remove: [INFO], reopen: false });
    // The author comments afterwards, on the issue as the close left it: nothing reopens.
    const after = {
      action: 'created',
      issue: issue([], { state: 'closed' }),
      comment: comment('Thanks!', 'reporter'),
    };
    expect(needsActions('issue_comment', after)).toEqual(none);
  });

  it("removes needs: decision on close or on a maintainer's Decision: comment", () => {
    expect(
      needsActions('issues', { action: 'closed', issue: issue([DECISION], { state: 'closed' }) })
    ).toEqual({ add: [], remove: [DECISION], reopen: false });
    const decide = (body: string, association: string) => ({
      action: 'created',
      issue: issue([DECISION]),
      comment: comment(body, 'maintainer', association),
    });
    expect(needsActions('issue_comment', decide('Decision: we take it.', 'OWNER'))).toEqual({
      add: [],
      remove: [DECISION],
      reopen: false,
    });
    expect(needsActions('issue_comment', decide('Decision: yes', 'NONE'))).toEqual(none);
    expect(needsActions('issue_comment', decide('No Decision: yet', 'OWNER'))).toEqual(none);
  });

  it("takes needs: info off when a person reopens the issue, so the 30 days don't close it again", () => {
    const reopened = (labels: string[]) => ({ action: 'reopened', issue: issue(labels) });
    expect(needsActions('issues', reopened([INFO, DECISION]))).toEqual({
      add: [],
      remove: [INFO],
      reopen: false,
    });
    expect(needsActions('issues', reopened([DECISION]))).toEqual(none);
  });

  it('adds nothing on /retriage to a closed issue or one that already needs triage', () => {
    const retriage = (labels: string[], state: string) => ({
      action: 'created',
      issue: issue(labels, { state }),
      comment: comment('/retriage', 'maintainer', 'OWNER'),
    });
    expect(needsActions('issue_comment', retriage([], 'open')).add).toEqual([TRIAGE]);
    expect(needsActions('issue_comment', retriage([], 'closed'))).toEqual(none);
    expect(needsActions('issue_comment', retriage([TRIAGE], 'open'))).toEqual(none);
  });

  it('ignores an edited or deleted comment', () => {
    for (const action of ['edited', 'deleted']) {
      const event = {
        action,
        issue: issue([INFO, DECISION]),
        comment: comment('/retriage', 'reporter', 'OWNER'),
      };
      expect(needsActions('issue_comment', event), action).toEqual(none);
      const decided = { ...event, comment: comment('Decision: yes', 'reporter', 'OWNER') };
      expect(needsActions('issue_comment', decided), action).toEqual(none);
    }
  });

  it('leaves pull requests alone', () => {
    const event = {
      action: 'created',
      issue: issue([INFO], { pull_request: { url: 'x' } }),
      comment: comment('/retriage', 'reporter', 'OWNER'),
    };
    expect(needsActions('issue_comment', event)).toEqual(none);
  });

  it('finds needs: info older than 30 days', () => {
    const now = Date.parse('2026-12-31T00:00:00Z');
    const at = (iso: string) => ({ labels: [INFO], labeledAt: { [INFO]: iso } });
    const old = at('2026-11-30T00:00:00Z');
    expect(expiredInfo([old, at('2026-12-02T00:00:00Z')], now)).toEqual([old]);
    // The label came off; the old time stays in the timeline. Not expired.
    const answered = { labels: [], labeledAt: { [INFO]: '2026-11-30T00:00:00Z' } };
    expect(expiredInfo([answered], now)).toEqual([]);
  });

  it('closes only an issue whose request is still the same when the job reaches it', () => {
    const found = { labels: [INFO], labeledAt: { [INFO]: '2026-11-01T00:00:00Z' } };
    expect(stillExpired(found, { ...found, state: 'open' })).toBe(true);
    // The author replied: the event job took the label off.
    expect(stillExpired(found, { state: 'open', labels: [], labeledAt: {} })).toBe(false);
    // Someone asked again: a new request, with a new 30 days.
    const asked = { state: 'open', labels: [INFO], labeledAt: { [INFO]: '2026-12-20T00:00:00Z' } };
    expect(stillExpired(found, asked)).toBe(false);
    expect(stillExpired(found, { ...found, state: 'closed' })).toBe(false);
  });

  it('takes needs: decision off when it closes an issue, and leaves needs: info on', () => {
    expect(closingRemoves({ labels: [INFO, DECISION], labeledAt: {} })).toEqual([DECISION]);
    expect(closingRemoves({ labels: [INFO], labeledAt: {} })).toEqual([]);
  });
});

describe('the needs log', () => {
  it('writes one line per added and removed label, additions first', () => {
    expect(actionLog(12, { add: [TRIAGE], remove: [INFO, DECISION], reopen: true })).toBe(
      `#12: added ${TRIAGE}\n#12: removed ${INFO}\n#12: removed ${DECISION}\n#12: reopened\n`
    );
  });

  it('writes nothing when nothing changes', () => {
    expect(actionLog(12, { add: [], remove: [], reopen: false })).toBe('');
  });
});

describe('reopening on a reply', () => {
  it('reopens only an issue that is still closed and still waits for info', () => {
    expect(stillAwaitingReply({ state: 'closed', labels: [INFO], labeledAt: {} })).toBe(true);
  });

  it('does not reopen when another run already handled the reply', () => {
    // Run A removed needs: info and reopened; a maintainer closed the issue again.
    expect(stillAwaitingReply({ state: 'closed', labels: [], labeledAt: {} })).toBe(false);
    expect(stillAwaitingReply({ state: 'open', labels: [INFO], labeledAt: {} })).toBe(false);
  });
});

describe('an answered info request', () => {
  const since = '2026-11-01T10:00:00Z';
  const replies = (comments: [string | null, string][]) => ({
    author: 'reporter',
    comments: comments.map(([author, createdAt]) => ({ author, createdAt })),
  });

  it('counts a comment by the author after the label was added', () => {
    expect(answeredSince(replies([['reporter', '2026-11-02T09:00:00Z']]), since)).toBe(true);
  });

  it("ignores comments by others and the author's comments from before the request", () => {
    const others = replies([
      ['maintainer', '2026-11-03T09:00:00Z'],
      ['reporter', '2026-10-30T09:00:00Z'],
      [null, '2026-11-04T09:00:00Z'],
    ]);
    expect(answeredSince(others, since)).toBe(false);
  });

  it('counts nothing without a time for the label or an author', () => {
    expect(answeredSince(replies([['reporter', '2026-11-02T09:00:00Z']]), undefined)).toBe(false);
    expect(
      answeredSince(
        { author: null, comments: [{ author: null, createdAt: '2026-11-02T09:00:00Z' }] },
        since
      )
    ).toBe(false);
  });
});
