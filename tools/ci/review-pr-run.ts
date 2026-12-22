/**
 * The two commands of the automatic pull request review over a `GitHub` client: `runGate` finds
 * the pull request of an event and decides whether it gets a review, `runPost` submits the
 * review the model wrote (D958). The decisions themselves are in `review-pr.ts`.
 */
import {
  gate,
  HAND_OVER_LABEL,
  postPlan,
  type PostedReview,
  type PullRequest,
} from './review-pr.ts';

/** The calls the commands make. Paths are relative to the repository's API root. */
export interface GitHub {
  repo: string;
  get<T>(path: string): Promise<T>;
  list<T>(path: string): Promise<T[]>;
  post(path: string, body: unknown): Promise<void>;
}

export interface ApiPull {
  number: number;
  state: string;
  draft: boolean;
  base: { ref: string };
  head: { sha: string; repo: { full_name: string } | null };
  user: { login: string; type: string };
}

export interface ReviewEvent {
  pull_request?: { number: number };
  inputs?: { pr?: string };
  workflow_run?: {
    head_sha: string;
    head_branch: string | null;
    head_repository: { full_name: string; owner: { login: string } } | null;
  };
}

interface CiRun {
  name: string;
  status: string;
  conclusion: string | null;
  created_at: string;
}

function toPullRequest(pull: ApiPull, repo: string): PullRequest {
  return {
    number: pull.number,
    open: pull.state === 'open',
    draft: pull.draft,
    base: pull.base.ref,
    author: pull.user.login,
    authorIsBot: pull.user.type === 'Bot',
    headSha: pull.head.sha,
    sameRepo: pull.head.repo?.full_name === repo,
  };
}

async function reviewsOf(github: GitHub, pr: number): Promise<PostedReview[]> {
  const reviews = await github.list<{ user: { login: string } | null; body: string | null }>(
    `/pulls/${pr}/reviews`
  );
  return reviews.map((review) => ({ author: review.user?.login ?? '', body: review.body ?? '' }));
}

/** The conclusion of the newest `CI` run on the commit, or undefined while it runs. */
async function ciConclusion(github: GitHub, sha: string): Promise<string | undefined> {
  const { workflow_runs: runs } = await github.get<{ workflow_runs: CiRun[] }>(
    `/actions/runs?head_sha=${sha}&event=pull_request&per_page=100`
  );
  const newest = runs
    .filter((run) => run.name === 'CI')
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .at(0);
  if (newest?.status !== 'completed') return undefined;
  return newest.conclusion ?? undefined;
}

/** The pull request of a `workflow_run`, which names only the commit, the branch and its repository. */
async function pullOfRun(
  run: NonNullable<ReviewEvent['workflow_run']>,
  github: GitHub
): Promise<ApiPull | undefined> {
  const repository = run.head_repository;
  if (!repository || !run.head_branch) return undefined;
  const head = encodeURIComponent(`${repository.owner.login}:${run.head_branch}`);
  const pulls = await github.list<ApiPull>(`/pulls?state=open&head=${head}`);
  const matches = pulls.filter(
    (pull) => pull.head.sha === run.head_sha && pull.head.repo?.full_name === repository.full_name
  );
  return matches.find((pull) => pull.base.ref === 'develop') ?? matches.at(0);
}

function eventPull(event: ReviewEvent, github: GitHub): Promise<ApiPull | undefined> {
  const number = event.pull_request?.number ?? Number(event.inputs?.pr ?? 0);
  if (number > 0) return github.get<ApiPull>(`/pulls/${number}`);
  return event.workflow_run ? pullOfRun(event.workflow_run, github) : Promise.resolve(undefined);
}

export interface Outcome {
  /** One line for the job log. */
  log: string;
  /** For `GITHUB_OUTPUT`. */
  outputs: Record<string, string>;
  failed: boolean;
}

export async function runGate(event: ReviewEvent, github: GitHub): Promise<Outcome> {
  const pull = await eventPull(event, github);
  if (!pull) {
    return { log: 'No open pull request for this event.', outputs: { review: '' }, failed: false };
  }
  const pr = toPullRequest(pull, github.repo);
  const reviews = await reviewsOf(github, pr.number);
  const result = gate(pr, reviews, await ciConclusion(github, pr.headSha));
  return {
    log: `#${pr.number} at ${pr.headSha.slice(0, 7)}: ${result.reason}`,
    outputs: {
      review: result.review ? 'true' : '',
      pr: String(pr.number),
      sha: pr.headSha,
      round: String(result.round),
      run_code: result.runCode ? 'true' : '',
    },
    failed: false,
  };
}

export interface PostRequest {
  pr: number;
  sha: string;
  /** The text of the file the model wrote. Untrusted. */
  body: string;
  maintainers: readonly string[];
}

/** Logins from a variable such as `"a, b c"`. Anything that is not a login is dropped. */
export function logins(value = ''): string[] {
  return value.split(/[\s,]+/).filter((login) => /^[\w-]+$/.test(login));
}

export async function runPost(request: PostRequest, github: GitHub): Promise<Outcome> {
  const done = (log: string, failed = false): Outcome => ({ log, outputs: {}, failed });
  if (!Number.isInteger(request.pr) || request.pr <= 0 || !/^[0-9a-f]{40}$/.test(request.sha)) {
    return done('PR or SHA is missing or malformed.', true);
  }
  const pr = toPullRequest(await github.get<ApiPull>(`/pulls/${request.pr}`), github.repo);
  const stale = pr.headSha !== request.sha;
  // Asked again here: another run may have posted while this one was reviewing.
  const ci = await ciConclusion(github, request.sha);
  const check = gate(pr, await reviewsOf(github, request.pr), ci);
  if (!check.review && !stale) return done(`Not posting: ${check.reason}.`);
  const plan = postPlan({ ...request, headSha: pr.headSha, round: check.round, ciConclusion: ci });
  // A stale review is normal. A review that cannot be read is a failure someone should see.
  if (!plan.post) return done(`Not posting: ${plan.reason}.`, !stale);
  await github.post(`/pulls/${request.pr}/reviews`, {
    commit_id: request.sha,
    event: plan.event,
    body: plan.body,
  });
  if (plan.handOver) {
    await github.post(`/issues/${request.pr}/labels`, { labels: [HAND_OVER_LABEL] });
  }
  return done(`Posted ${plan.event} on #${request.pr}: ${plan.verdict}.`);
}
