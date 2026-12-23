import { describe, expect, it } from 'vitest';
import {
  BOT,
  gate,
  postPlan,
  reviewedShas,
  withoutMentions,
  type PullRequest,
} from './review-pr.ts';

const SHA = 'a'.repeat(40);
const OLD = 'b'.repeat(40);
const pr: PullRequest = {
  number: 1,
  open: true,
  draft: false,
  base: 'develop',
  author: 'someone',
  authorIsBot: false,
  headSha: SHA,
};
const posted = (sha: string, over: { author?: string; state?: string; id?: number } = {}) => ({
  id: over.id ?? 1,
  author: over.author ?? BOT,
  state: over.state ?? 'COMMENTED',
  body: `<!-- review-pr sha=${sha} red=1 yellow=0 -->\n\n**Verdict: Not ready**`,
});
const three = ['c', 'd', 'e'].map((c, id) => posted(c.repeat(40), { id }));
const review = (verdict: string, tally = '· 🔴 0 · 🟡 1 · 🟢 2 · 💡 0') =>
  `<!-- review-pr sha=${OLD} red=9 yellow=9 -->\n\n**Verdict: ${verdict}** ${tally}\n\nReviewed.`;
const input = { sha: SHA, headSha: SHA, round: 1, ciConclusion: 'success', maintainers: ['maint'] };

describe('gate', () => {
  it('reviews a ready pull request whose CI has finished, green or red', () => {
    expect(gate(pr, [], 'failure')).toMatchObject({ review: true, round: 1 });
    expect(gate(pr, [], 'success').reason).toBe('review 1 of 3');
  });

  it.each([
    [{ ...pr, draft: true }, 'draft'],
    [{ ...pr, labels: ['vetting: blocked'] }, 'a maintainer has to remove vetting: blocked'],
    [{ ...pr, open: false }, 'closed'],
    [{ ...pr, base: 'release/12.4.2' }, 'base'],
    [{ ...pr, authorIsBot: true }, 'bot'],
  ])('skips %o', (candidate, reason) => {
    expect(gate(candidate, [], 'success')).toMatchObject({ review: false });
    expect(gate(candidate, [], 'success').reason).toContain(reason);
  });

  it.each([undefined, 'cancelled', 'action_required', 'skipped', 'timed_out'])(
    'does not review when CI ended as %s',
    (conclusion) => {
      expect(gate(pr, [], conclusion).review).toBe(false);
    }
  );

  it('reviews a commit once', () => {
    expect(gate(pr, [posted(SHA)], 'success').review).toBe(false);
    expect(gate(pr, [posted(OLD)], 'success')).toMatchObject({ review: true, round: 2 });
  });

  it('stops after three automatic reviews, and does not count manual ones', () => {
    expect(gate(pr, three, 'success')).toMatchObject({ review: false, handOver: true });
    const manual = three.map((r) => ({ ...r, author: 'maint' }));
    expect(reviewedShas(manual)).toEqual([]);
    expect(gate(pr, manual, 'success')).toMatchObject({ review: true, handOver: false });
  });

  it('hands over only when the head has no review', () => {
    const head = { ...pr, headSha: 'e'.repeat(40) };
    expect(gate(head, three, 'success').handOver).toBe(false);
    expect(gate({ ...pr, open: false }, three, 'success').handOver).toBe(false);
  });

  it('names its approvals of an older commit, while the pull request is live', () => {
    const reviews = [
      posted(OLD, { id: 5, state: 'APPROVED' }),
      posted(OLD, { id: 6, state: 'DISMISSED' }),
      posted(OLD, { id: 7, state: 'APPROVED', author: 'maint' }),
    ];
    expect(gate(pr, reviews, undefined).staleApprovals).toEqual([5]);
    expect(gate({ ...pr, headSha: OLD }, reviews, 'success').staleApprovals).toEqual([]);
    // The head went back to a commit that has a review: the approval of the other one still goes.
    expect(gate(pr, [...reviews, posted(SHA)], 'success').staleApprovals).toEqual([5]);
    expect(gate({ ...pr, draft: true }, reviews, 'success').staleApprovals).toEqual([]);
  });
});

describe('postPlan', () => {
  it('approves on an Approve verdict with green CI, under its own marker', () => {
    const plan = postPlan({ ...input, body: review('Approve') });
    expect(plan).toMatchObject({ post: true, event: 'APPROVE', verdict: 'Approve' });
    if (!plan.post) return;
    expect(plan.body.startsWith(`<!-- review-pr sha=${SHA} red=0 yellow=1 -->`)).toBe(true);
    expect(plan.body).not.toContain(OLD);
    expect(plan.body).toContain('@maint this pull request passed the automatic review');
  });

  it.each([
    ['Approve', '· 🔴 1 · 🟡 0', 'success'],
    ['Approve', '· 🔴 0 · 🟡 3', 'success'],
    ['Approve', '· 🔴 0 · 🟡 0', 'failure'],
    ['Approve', '', 'success'],
    ['Approve', '· 🔴 0', 'success'],
    ['Approve', '· 🔴 **1** · 🟡 0', 'success'],
    ['Approve', '· 🔴 0x · 🟡 0', 'success'],
    ['Not ready', '· 🔴 0 · 🟡 0', 'success'],
    ['Needs maintainer decision', '· 🔴 1 · 🟡 0', 'success'],
  ])('comments on %s with "%s" and CI %s', (verdict, tally, ciConclusion) => {
    const plan = postPlan({ ...input, ciConclusion, body: review(verdict, tally) });
    expect(plan).toMatchObject({ post: true, event: 'COMMENT' });
    if (plan.post) expect(plan.body).not.toContain('@maint');
  });

  it('marks a count it could not read', () => {
    const plan = postPlan({ ...input, body: review('Not ready', '') });
    if (!plan.post) throw new Error(plan.reason);
    expect(plan.body.startsWith(`<!-- review-pr sha=${SHA} red=? yellow=? -->`)).toBe(true);
  });

  it('hands over after the last round without an approval', () => {
    const plan = postPlan({ ...input, round: 3, body: review('Not ready', '· 🔴 1 · 🟡 0') });
    if (!plan.post) throw new Error(plan.reason);
    expect(plan.body).toContain(
      'Automatic review 3 of 3. @maint this was the last automatic review'
    );
    expect(plan.handOver).toBe(true);
    const approved = postPlan({ ...input, round: 3, body: review('Approve') });
    expect(approved).toMatchObject({ event: 'APPROVE', handOver: false });
    const second = postPlan({ ...input, round: 2, body: review('Not ready') });
    expect(second).toMatchObject({ handOver: false });
  });

  it('posts nothing for a stale or unreadable review', () => {
    expect(postPlan({ ...input, headSha: OLD, body: review('Approve') }).post).toBe(false);
    expect(postPlan({ ...input, body: 'Looks good to me.' }).post).toBe(false);
    expect(postPlan({ ...input, body: review('Approve') + 'x'.repeat(60_000) }).post).toBe(false);
  });
});

describe('withoutMentions', () => {
  it.each([
    'cc @someone',
    '`@someone`',
    '\\`@someone\\`',
    '`` ` `` @someone `` ` ``',
    '```\n@someone\n```',
    'path/@someone',
    '&#64;someone &#x40;someone &commat;someone &#0064;someone',
  ])('disarms %j', (text) => {
    const out = withoutMentions(text);
    expect(out).not.toMatch(/@[A-Za-z0-9]/);
    expect(out).not.toMatch(/&(#0*64|#x0*40|commat);/i);
  });

  it('leaves an @ that names nobody', () => {
    expect(withoutMentions('node@{ shape: rect } and a @ b')).toBe(
      'node@{ shape: rect } and a @ b'
    );
  });
});
