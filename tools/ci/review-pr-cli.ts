/**
 * `node tools/ci/review-pr-cli.ts gate|post`: the GitHub side of the automatic pull request
 * review (`.github/workflows/review-pr.yml`, D958). Runs on plain Node with no `node_modules`.
 *
 * - `gate` finds the pull request of the event and writes `review`, `pr`, `sha`, `round` and
 *   `run_code` to `GITHUB_OUTPUT`.
 * - `post` reads the review file the model wrote (`REVIEW_FILE`) for `PR` at `SHA` and submits
 *   it as a review: an approval when the verdict is Approve, a comment otherwise. After the
 *   last automatic review without an approval it adds the label `needs: decision`.
 *
 * Everything is decided from GitHub's own data and `review-pr.ts`. The review file is untrusted.
 */
import { appendFileSync, readFileSync } from 'node:fs';
import {
  gate,
  HAND_OVER_LABEL,
  postPlan,
  type PostedReview,
  type PullRequest,
} from './review-pr.ts';

const REPO = process.env.GITHUB_REPOSITORY ?? '';
const API = `https://api.github.com/repos/${REPO}`;

interface ApiPull {
  number: number;
  state: string;
  draft: boolean;
  base: { ref: string };
  head: { sha: string; repo: { full_name: string } | null };
  user: { login: string; type: string };
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path.startsWith('https://') ? path : `${API}${path}`, {
    ...init,
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${process.env.GITHUB_TOKEN ?? ''}`,
      'x-github-api-version': '2022-11-28',
      ...(init.body ? { 'content-type': 'application/json' } : {}),
    },
  });
  if (!response.ok) {
    throw new Error(`${init.method ?? 'GET'} ${path}: ${response.status} ${await response.text()}`);
  }
  return (await response.json()) as T;
}

async function pages<T>(path: string): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; ; page++) {
    const batch = await api<T[]>(
      `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`
    );
    all.push(...batch);
    if (batch.length < 100) return all;
  }
}

function toPullRequest(pull: ApiPull): PullRequest {
  return {
    number: pull.number,
    open: pull.state === 'open',
    draft: pull.draft,
    base: pull.base.ref,
    author: pull.user.login,
    authorIsBot: pull.user.type === 'Bot',
    headSha: pull.head.sha,
    sameRepo: pull.head.repo?.full_name === REPO,
  };
}

async function reviewsOf(pr: number): Promise<PostedReview[]> {
  const reviews = await pages<{ user: { login: string } | null; body: string | null }>(
    `/pulls/${pr}/reviews`
  );
  return reviews.map((review) => ({ author: review.user?.login ?? '', body: review.body ?? '' }));
}

/** The conclusion of the newest `CI` run on the commit, or undefined while it runs. */
async function ciConclusion(sha: string): Promise<string | undefined> {
  const { workflow_runs: runs } = await api<{
    workflow_runs: {
      name: string;
      event: string;
      status: string;
      conclusion: string | null;
      created_at: string;
    }[];
  }>(`/actions/runs?head_sha=${sha}&event=pull_request&per_page=100`);
  const newest = runs
    .filter((run) => run.name === 'CI')
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  return newest?.status === 'completed' ? (newest.conclusion ?? undefined) : undefined;
}

interface Event {
  pull_request?: { number: number };
  inputs?: { pr?: string };
  workflow_run?: {
    head_sha: string;
    head_branch: string | null;
    head_repository: { full_name: string; owner: { login: string } } | null;
  };
}

/** The pull request the event is about. A `workflow_run` names only the commit and branch. */
async function eventPull(event: Event): Promise<ApiPull | undefined> {
  const number = event.pull_request?.number ?? Number(event.inputs?.pr ?? 0);
  if (number > 0) return api<ApiPull>(`/pulls/${number}`);
  const run = event.workflow_run;
  if (!run?.head_repository || !run.head_branch) return undefined;
  const head = `${run.head_repository.owner.login}:${run.head_branch}`;
  const pulls = await pages<ApiPull>(`/pulls?state=open&head=${encodeURIComponent(head)}`);
  const matches = pulls.filter(
    (pull) =>
      pull.head.sha === run.head_sha && pull.head.repo?.full_name === run.head_repository?.full_name
  );
  return matches.find((pull) => pull.base.ref === 'develop') ?? matches[0];
}

function output(values: Record<string, string>): void {
  const text = Object.entries(values)
    .map(([key, value]) => `${key}=${value}\n`)
    .join('');
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, text);
  process.stdout.write(text);
}

async function runGate(): Promise<void> {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH ?? '', 'utf8')) as Event;
  const pull = await eventPull(event);
  if (!pull) {
    console.log('No open pull request for this event.');
    return output({ review: '' });
  }
  const pr = toPullRequest(pull);
  const result = gate(pr, await reviewsOf(pr.number), await ciConclusion(pr.headSha));
  console.log(`#${pr.number} at ${pr.headSha.slice(0, 7)}: ${result.reason}`);
  output({
    review: result.review ? 'true' : '',
    pr: String(pr.number),
    sha: pr.headSha,
    round: String(result.round),
    run_code: result.runCode ? 'true' : '',
  });
}

async function runPost(): Promise<void> {
  const number = Number(process.env.PR);
  const sha = process.env.SHA ?? '';
  if (!Number.isInteger(number) || number <= 0 || !/^[0-9a-f]{40}$/.test(sha)) {
    throw new Error('PR or SHA is missing or malformed.');
  }
  const pr = toPullRequest(await api<ApiPull>(`/pulls/${number}`));
  // Asked again here: another run may have posted while this one was reviewing.
  const reviews = await reviewsOf(number);
  const ci = await ciConclusion(sha);
  const check = gate(pr, reviews, ci);
  if (!check.review && pr.headSha === sha) {
    console.log(`Not posting: ${check.reason}.`);
    return;
  }
  const plan = postPlan({
    body: readFileSync(process.env.REVIEW_FILE ?? '', 'utf8'),
    sha,
    headSha: pr.headSha,
    round: check.round,
    ciConclusion: ci,
    maintainers: (process.env.MAINTAINERS ?? '').split(/[\s,]+/).filter((l) => /^[\w-]+$/.test(l)),
  });
  if (!plan.post) {
    console.log(`Not posting: ${plan.reason}.`);
    // A stale review is normal. A review that cannot be read is a failure someone should see.
    if (pr.headSha === sha) process.exitCode = 1;
    return;
  }
  await api(`/pulls/${number}/reviews`, {
    method: 'POST',
    body: JSON.stringify({ commit_id: sha, event: plan.event, body: plan.body }),
  });
  if (plan.handOver) {
    await api(`/issues/${number}/labels`, {
      method: 'POST',
      body: JSON.stringify({ labels: [HAND_OVER_LABEL] }),
    });
  }
  console.log(`Posted ${plan.event} on #${number}: ${plan.verdict}.`);
}

const command = process.argv[2];
if (command === 'gate') await runGate();
else if (command === 'post') await runPost();
else throw new Error('Usage: review-pr-cli.ts gate|post');
