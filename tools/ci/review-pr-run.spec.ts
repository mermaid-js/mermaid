import { describe, expect, it } from 'vitest';
import {
  logins,
  runGate,
  runPost,
  type ApiPull,
  type GitHub,
  type ReviewEvent,
} from './review-pr-run.ts';

const SHA = 'a'.repeat(40);
const OLD = 'b'.repeat(40);
const REPO = 'mermaid-js/mermaid';
const BODY = '**Verdict: Approve** · 🔴 0 · 🟡 0\n\nReviewed.';
const NOT_READY = '**Verdict: Not ready** · 🔴 1 · 🟡 0\n\nReviewed.';

const pull = (over: Partial<ApiPull> = {}): ApiPull => ({
  number: 7,
  state: 'open',
  draft: false,
  base: { ref: 'develop' },
  head: { sha: SHA, repo: { full_name: 'fork/mermaid' } },
  user: { login: 'someone', type: 'User' },
  ...over,
});
const botReview = (sha: string) => ({
  user: { login: 'github-actions[bot]' },
  body: `<!-- review-pr sha=${sha} red=1 yellow=0 -->`,
});
const ci = (
  conclusion: string | null,
  status = 'completed',
  created_at = '2026-12-22T10:00:00Z'
) => ({
  name: 'CI',
  status,
  conclusion,
  created_at,
});

interface World {
  pulls?: ApiPull[];
  reviews?: unknown[];
  runs?: unknown[];
}

function fake(world: World) {
  const posts: { path: string; body: unknown }[] = [];
  const pulls = world.pulls ?? [pull()];
  const github: GitHub = {
    repo: REPO,
    get: <T>(path: string) => {
      const value = path.startsWith('/actions/runs')
        ? { workflow_runs: world.runs ?? [ci('success')] }
        : pulls.find((candidate) => path === `/pulls/${candidate.number}`);
      return Promise.resolve(value as T);
    },
    list: <T>(path: string) =>
      Promise.resolve((path.includes('/reviews') ? (world.reviews ?? []) : pulls) as T[]),
    post: (path, body) => {
      posts.push({ path, body });
      return Promise.resolve();
    },
  };
  return { github, posts };
}

const runEvent = (over: Partial<NonNullable<ReviewEvent['workflow_run']>> = {}): ReviewEvent => ({
  workflow_run: {
    head_sha: SHA,
    head_branch: 'fix',
    head_repository: { full_name: 'fork/mermaid', owner: { login: 'fork' } },
    ...over,
  },
});

describe('runGate', () => {
  it('reviews the pull request a ready_for_review event names', async () => {
    const { github } = fake({});
    const outcome = await runGate({ pull_request: { number: 7 } }, github);
    expect(outcome.outputs).toEqual({
      review: 'true',
      pr: '7',
      sha: SHA,
      round: '1',
      run_code: '',
    });
    expect(outcome.log).toBe('#7 at aaaaaaa: review 1 of 3');
  });

  it('takes the number of a manual run', async () => {
    const { github } = fake({});
    expect((await runGate({ inputs: { pr: '7' } }, github)).outputs.pr).toBe('7');
  });

  it('finds the pull request of a CI run by commit and repository, preferring develop', async () => {
    const other = pull({ number: 8, base: { ref: 'release/12.4.2' } });
    const elsewhere = pull({ number: 9, head: { sha: SHA, repo: { full_name: 'x/mermaid' } } });
    const { github } = fake({ pulls: [elsewhere, other, pull()] });
    expect((await runGate(runEvent(), github)).outputs.pr).toBe('7');
    const { github: single } = fake({ pulls: [other] });
    expect((await runGate(runEvent(), single)).outputs).toMatchObject({ pr: '8', review: '' });
  });

  it('reviews nothing when the event has no pull request', async () => {
    const { github } = fake({ pulls: [pull({ head: { sha: OLD, repo: null } })] });
    expect((await runGate(runEvent(), github)).outputs).toEqual({ review: '' });
    expect((await runGate(runEvent({ head_repository: null }), github)).outputs.review).toBe('');
    expect((await runGate(runEvent({ head_branch: null }), github)).outputs.review).toBe('');
    expect((await runGate({}, github)).outputs.review).toBe('');
  });

  it('lets the code run for a branch in this repository', async () => {
    const { github } = fake({ pulls: [pull({ head: { sha: SHA, repo: { full_name: REPO } } })] });
    expect((await runGate({ pull_request: { number: 7 } }, github)).outputs.run_code).toBe('true');
  });

  it('reads the newest CI run, and waits while it runs', async () => {
    const newest = ci(null, 'in_progress', '2026-12-22T11:00:00Z');
    const { github } = fake({ runs: [ci('success'), newest, { ...newest, name: 'Other' }] });
    const outcome = await runGate({ pull_request: { number: 7 } }, github);
    expect(outcome.log).toContain('CI has not finished');
    const { github: none } = fake({ runs: [] });
    expect((await runGate({ pull_request: { number: 7 } }, none)).outputs.review).toBe('');
    const { github: odd } = fake({ runs: [ci(null)] });
    expect((await runGate({ pull_request: { number: 7 } }, odd)).outputs.review).toBe('');
  });

  it('counts the reviews it posted, whoever else reviewed', async () => {
    const reviews = [
      botReview(OLD),
      { user: null, body: null },
      { user: { login: 'x' }, body: 'ok' },
    ];
    const { github } = fake({ reviews });
    expect((await runGate({ pull_request: { number: 7 } }, github)).outputs.round).toBe('2');
  });
});

describe('runPost', () => {
  const request = { pr: 7, sha: SHA, body: BODY, maintainers: ['maint'] };

  it('submits an approval for the reviewed commit', async () => {
    const { github, posts } = fake({});
    const outcome = await runPost(request, github);
    expect(outcome).toMatchObject({ log: 'Posted APPROVE on #7: Approve.', failed: false });
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({
      path: '/pulls/7/reviews',
      body: { commit_id: SHA, event: 'APPROVE' },
    });
  });

  it('adds the hand-over label after the third review without an approval', async () => {
    const reviews = ['c', 'd'].map((c) => botReview(c.repeat(40)));
    const { github, posts } = fake({ reviews });
    await runPost({ ...request, body: NOT_READY }, github);
    expect(posts.map((post) => post.path)).toEqual(['/pulls/7/reviews', '/issues/7/labels']);
    expect(posts[1]?.body).toEqual({ labels: ['needs: decision'] });
  });

  it('posts nothing when another run reviewed the commit meanwhile', async () => {
    const { github, posts } = fake({ reviews: [botReview(SHA)] });
    const outcome = await runPost(request, github);
    expect(outcome).toMatchObject({ failed: false });
    expect(outcome.log).toContain('already has an automatic review');
    expect(posts).toEqual([]);
  });

  it('drops a review of a commit that is no longer the head, without failing', async () => {
    const { github, posts } = fake({});
    const outcome = await runPost({ ...request, sha: OLD }, github);
    expect(outcome).toMatchObject({ failed: false });
    expect(outcome.log).toContain('new commits');
    expect(posts).toEqual([]);
  });

  it('fails on a review it cannot read and on malformed input', async () => {
    const { github, posts } = fake({});
    expect(await runPost({ ...request, body: 'LGTM' }, github)).toMatchObject({ failed: true });
    expect(await runPost({ ...request, pr: 0 }, github)).toMatchObject({ failed: true });
    expect(await runPost({ ...request, pr: 1.5 }, github)).toMatchObject({ failed: true });
    expect(await runPost({ ...request, sha: 'abc' }, github)).toMatchObject({ failed: true });
    expect(posts).toEqual([]);
  });
});

describe('logins', () => {
  it('splits on spaces and commas and drops what is not a login', () => {
    expect(logins('a, b-c  d_e @x ../y')).toEqual(['a', 'b-c', 'd_e']);
    expect(logins(undefined)).toEqual([]);
  });
});
