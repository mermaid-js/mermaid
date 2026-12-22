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
  sameRepo: false,
};
const posted = (sha: string, author = BOT) => ({
  author,
  body: `<!-- review-pr sha=${sha} red=1 yellow=0 -->\n\n**Verdict: Not ready**`,
});
const review = (verdict: string, tally = '🔴 0 · 🟡 1 · 🟢 2 · 💡 0') =>
  `<!-- review-pr sha=${OLD} red=9 yellow=9 -->\n\n**Verdict: ${verdict}** · ${tally}\n\nReviewed.`;
const input = { sha: SHA, headSha: SHA, round: 1, ciConclusion: 'success', maintainers: ['maint'] };

describe('gate', () => {
  it('reviews a ready pull request whose CI has finished', () => {
    expect(gate(pr, [], 'failure')).toMatchObject({ review: true, round: 1, runCode: false });
  });

  it('lets the code run only for a branch in this repository', () => {
    expect(gate({ ...pr, sameRepo: true }, [], 'success').runCode).toBe(true);
  });

  it.each([
    [{ ...pr, draft: true }, 'draft'],
    [{ ...pr, open: false }, 'closed'],
    [{ ...pr, base: 'release/12.4.2' }, 'base'],
    [{ ...pr, authorIsBot: true }, 'bot'],
  ])('skips %o', (candidate, reason) => {
    expect(gate(candidate, [], 'success')).toMatchObject({ review: false });
    expect(gate(candidate, [], 'success').reason).toContain(reason);
  });

  it('waits for CI, and skips a cancelled run', () => {
    expect(gate(pr, [], undefined).review).toBe(false);
    expect(gate(pr, [], 'cancelled').review).toBe(false);
  });

  it('reviews a commit once', () => {
    expect(gate(pr, [posted(SHA)], 'success').review).toBe(false);
    expect(gate(pr, [posted(OLD)], 'success')).toMatchObject({ review: true, round: 2 });
  });

  it('stops after three automatic reviews, and does not count manual ones', () => {
    const three = ['c', 'd', 'e'].map((c) => posted(c.repeat(40)));
    expect(gate(pr, three, 'success').review).toBe(false);
    const manual = three.map((r) => ({ ...r, author: 'maint' }));
    expect(reviewedShas(manual)).toEqual([]);
    expect(gate(pr, manual, 'success').review).toBe(true);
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
    ['Approve', '🔴 1 · 🟡 0', 'success'],
    ['Approve', '🔴 0 · 🟡 3', 'success'],
    ['Approve', '🔴 0 · 🟡 0', 'failure'],
    ['Not ready', '🔴 0 · 🟡 0', 'success'],
    ['Needs maintainer decision', '🔴 1 · 🟡 0', 'success'],
  ])('comments on %s with %s and CI %s', (verdict, tally, ciConclusion) => {
    const plan = postPlan({ ...input, ciConclusion, body: review(verdict, tally) });
    expect(plan).toMatchObject({ post: true, event: 'COMMENT' });
    if (plan.post) expect(plan.body).not.toContain('@maint');
  });

  it('hands over after the last round', () => {
    const plan = postPlan({ ...input, round: 3, body: review('Not ready', '🔴 1 · 🟡 0') });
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
  it('disarms mentions in prose and keeps code', () => {
    const text = 'cc @someone and `@mermaid-js/core`\n```\n@keep\n```\nmail a@b.c';
    const out = withoutMentions(text);
    expect(out).toContain('cc @\u200bsomeone');
    expect(out).toContain('`@mermaid-js/core`');
    expect(out).toContain('```\n@keep\n```');
    expect(out).toContain('a@b.c');
  });
});
