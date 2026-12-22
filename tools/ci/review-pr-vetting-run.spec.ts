import { describe, expect, it } from 'vitest';
import type { ApiPull } from './review-pr-run.ts';
import { clearNeedsHuman, runGuard, runStop, type VettingGitHub } from './review-pr-vetting-run.ts';

const SHA = 'a'.repeat(40);
const pull = (over: Partial<ApiPull> = {}): ApiPull => ({
  number: 7,
  state: 'open',
  draft: false,
  base: { ref: 'develop' },
  head: { sha: SHA, repo: { full_name: 'fork/mermaid' } },
  user: { login: 'someone', type: 'User' },
  node_id: 'PR_node',
  ...over,
});

function fake(found: ApiPull = pull(), comments: unknown[] = []) {
  const calls: string[] = [];
  const bodies: unknown[] = [];
  const note = (call: string, body?: unknown): Promise<void> => {
    calls.push(call);
    bodies.push(body);
    return Promise.resolve();
  };
  const github: VettingGitHub = {
    get: <T>() => Promise.resolve(found as T),
    list: <T>() => Promise.resolve(comments as T[]),
    post: (path, body) => note(`POST ${path}`, body),
    put: (path) => note(`PUT ${path}`),
    delete: (path) => note(`DELETE ${path}`),
    graphql: (query, variables) => note(`GRAPHQL ${/\w+(?=\(input)/.exec(query)?.[0]}`, variables),
  };
  return { github, calls, bodies };
}

describe('runStop', () => {
  const request = { pr: 7, sha: SHA, pathsOnly: false, maintainers: ['maint'] };

  it('labels and comments for a person, and leaves the pull request ready', async () => {
    const { github, calls, bodies } = fake();
    const outcome = await runStop({ ...request, outcome: 'needs-human' }, github);
    expect(calls).toEqual(['POST /issues/7/labels', 'POST /issues/7/comments']);
    expect(bodies[0]).toEqual({ labels: ['vetting: needs human'] });
    expect(outcome).toMatchObject({ log: '#7: added vetting: needs human.', failed: false });
  });

  it('labels first, then comments, then makes a blocked pull request a draft', async () => {
    const { github, calls, bodies } = fake();
    await runStop({ ...request, outcome: 'blocked' }, github);
    expect(calls).toEqual([
      'POST /issues/7/labels',
      'POST /issues/7/comments',
      'GRAPHQL convertPullRequestToDraft',
    ]);
    expect(bodies[2]).toEqual({ id: 'PR_node' });
  });

  it('does not comment twice on one commit', async () => {
    const first = fake();
    await runStop({ ...request, outcome: 'needs-human' }, first.github);
    const said = { user: { login: 'github-actions[bot]' }, ...(first.bodies[1] as object) };
    const second = fake(pull(), [said, { user: null, body: null }]);
    await runStop({ ...request, outcome: 'needs-human' }, second.github);
    expect(second.calls).toEqual(['POST /issues/7/labels']);
  });

  it('does nothing to a pull request that has moved on or is closed', async () => {
    for (const found of [pull({ state: 'closed' }), pull({ head: { sha: 'b', repo: null } })]) {
      const { github, calls } = fake(found);
      const outcome = await runStop({ ...request, outcome: 'blocked' }, github);
      expect(calls).toEqual([]);
      expect(outcome.failed).toBe(false);
    }
  });
});

describe('runGuard and clearNeedsHuman', () => {
  const change = {
    number: 7,
    actor: 'someone',
    action: 'labeled',
    label: 'vetting: blocked',
    maintainers: ['maint'],
  } as const;

  it('removes a label that someone else added, and puts back one they removed', async () => {
    const added = fake();
    await runGuard(change, added.github);
    expect(added.calls).toEqual(['DELETE /issues/7/labels/vetting%3A%20blocked']);
    const removed = fake();
    await runGuard({ ...change, action: 'unlabeled' }, removed.github);
    expect(removed.calls).toEqual(['POST /issues/7/labels']);
    expect(removed.bodies[0]).toEqual({ labels: ['vetting: blocked'] });
  });

  it("leaves a maintainer's change, the workflow's own and other labels alone", async () => {
    for (const over of [
      { actor: 'maint' },
      { actor: 'github-actions[bot]' },
      { label: 'needs: decision' },
    ]) {
      const { github, calls } = fake();
      await runGuard({ ...change, ...over }, github);
      expect(calls).toEqual([]);
    }
  });

  it('takes the label for a person off a commit that passed', async () => {
    const { github, calls } = fake();
    await clearNeedsHuman(7, github);
    expect(calls).toEqual(['DELETE /issues/7/labels/vetting%3A%20needs%20human']);
  });
});
