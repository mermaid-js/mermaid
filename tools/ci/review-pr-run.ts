/**
 * The two commands of the automatic pull request review over a `GitHub` client: `runGate` finds
 * the pull request of an event and decides whether it gets a review, `runPost` submits the
 * review the model wrote (D960). The decisions themselves are in `review-pr.ts`.
 */
import {
  gate,
  HAND_OVER_LABEL,
  type Gate,
  postPlan,
  type PostedReview,
  type PullRequest,
} from './review-pr.ts';

/** The calls the commands make. Paths are relative to the repository's API root. */
export interface GitHub {
  get<T>(path: string): Promise<T>;
  list<T>(path: string): Promise<T[]>;
  post(path: string, body: unknown): Promise<void>;
  put(path: string, body: unknown): Promise<void>;
}

export interface ApiPull {
  number: number;
  state: string;
  draft: boolean;
  base: { ref: string };
  head: { sha: string; repo: { full_name: string } | null };
  user: { login: string; type: string };
  labels?: { name: string }[];
  node_id?: string;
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

function toPullRequest(pull: ApiPull): PullRequest {
  return {
    number: pull.number,
    open: pull.state === 'open',
    draft: pull.draft,
    base: pull.base.ref,
    author: pull.user.login,
    authorIsBot: pull.user.type === 'Bot',
    headSha: pull.head.sha,
    labels: (pull.labels ?? []).map((label) => label.name),
  };
}

async function reviewsOf(github: GitHub, pr: number): Promise<PostedReview[]> {
  const reviews = await github.list<{
    id: number;
    state: string;
    user: { login: string } | null;
    body: string | null;
  }>(`/pulls/${pr}/reviews`);
  return reviews.map((review) => ({
    id: review.id,
    state: review.state,
    author: review.user?.login ?? '',
    body: review.body ?? '',
  }));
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
  /** `runPost` submitted the review. */
  posted?: boolean;
}

/**
 * What a new head commit leaves behind: an approval of an older commit is dismissed, and a pull
 * request past its last automatic review gets the hand-over label. Returns what it did.
 */
async function tidy(pr: PullRequest, result: Gate, github: GitHub): Promise<string[]> {
  const notes: string[] = [];
  for (const id of result.staleApprovals) {
    const message = 'New commits were pushed after this automatic approval.';
    // A dismissal that GitHub refuses must not stop the review of the new commit.
    const dismissed = await github
      .put(`/pulls/${pr.number}/reviews/${id}/dismissals`, { message })
      .then(() => true)
      .catch(() => false);
    notes.push(dismissed ? `dismissed approval ${id}` : `could not dismiss approval ${id}`);
  }
  if (result.handOver) {
    await github.post(`/issues/${pr.number}/labels`, { labels: [HAND_OVER_LABEL] });
    notes.push(`added ${HAND_OVER_LABEL}`);
  }
  return notes;
}

export async function runGate(event: ReviewEvent, github: GitHub): Promise<Outcome> {
  const pull = await eventPull(event, github);
  if (!pull) {
    return { log: 'No open pull request for this event.', outputs: { review: '' }, failed: false };
  }
  const pr = toPullRequest(pull);
  const reviews = await reviewsOf(github, pr.number);
  const result = gate(pr, reviews, await ciConclusion(github, pr.headSha));
  const notes = await tidy(pr, result, github);
  return {
    log: [`#${pr.number} at ${pr.headSha.slice(0, 7)}: ${result.reason}`, ...notes].join('; '),
    outputs: {
      review: result.review ? 'true' : '',
      pr: String(pr.number),
      sha: pr.headSha,
      round: String(result.round),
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
  // The head is read last, so that a push during the other reads is seen. The gate is asked
  // again here: another run may have posted while this one was reviewing.
  const ci = await ciConclusion(github, request.sha);
  const reviews = await reviewsOf(github, request.pr);
  const pr = toPullRequest(await github.get<ApiPull>(`/pulls/${request.pr}`));
  const stale = pr.headSha !== request.sha;
  const check = gate(pr, reviews, ci);
  if (!check.review && !stale) return done(`Not posting: ${check.reason}.`);
  const plan = postPlan({ ...request, headSha: pr.headSha, round: check.round, ciConclusion: ci });
  // A stale review is normal. A review that cannot be read is a failure someone should see.
  if (!plan.post) return done(`Not posting: ${plan.reason}.`, !stale);
  // The label first: if the review then fails, a rerun posts it; the other way round, the
  // rerun would find the commit reviewed and never add the label.
  if (plan.handOver) {
    await github.post(`/issues/${request.pr}/labels`, { labels: [HAND_OVER_LABEL] });
  }
  await github.post(`/pulls/${request.pr}/reviews`, {
    commit_id: request.sha,
    event: plan.event,
    body: plan.body,
  });
  return { ...done(`Posted ${plan.event} on #${request.pr}: ${plan.verdict}.`), posted: true };
}
