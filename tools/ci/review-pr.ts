/**
 * The decisions of the automatic pull request review (`.github/workflows/review-pr.yml`, D960):
 * whether a pull request gets a review now, and what is posted from the review the model wrote.
 * Pure functions; `review-pr-run.ts` talks to GitHub.
 */

/** The first line of every review the `review-pr` skill posts. */
const MARKER = '<!-- review-pr';
/** Automatic reviews per pull request. A maintainer can still run the skill by hand. */
const MAX_ROUNDS = 3;
/** The account the workflow posts as. */
export const BOT = 'github-actions[bot]';
/** Set on a pull request that the automatic review has handed to a person. */
export const HAND_OVER_LABEL = 'needs: decision';
/** Set when the vetter finds an attack (D964). Only a maintainer takes it off. */
export const BLOCKED_LABEL = 'vetting: blocked';
const MAX_BODY = 60_000;

export type Verdict = 'Approve' | 'Not ready' | 'Needs maintainer decision';

export interface PostedReview {
  id: number;
  author: string;
  /** GitHub's review state: `APPROVED`, `COMMENTED`, `DISMISSED`, … */
  state: string;
  body: string;
}

export interface PullRequest {
  number: number;
  open: boolean;
  draft: boolean;
  base: string;
  author: string;
  authorIsBot: boolean;
  headSha: string;
  labels?: readonly string[];
}

export interface Gate {
  review: boolean;
  reason: string;
  /** 1-based number of the review this run would write. */
  round: number;
  /** The workflow's own approvals of an earlier commit. They no longer cover the head. */
  staleApprovals: number[];
  /** The limit is reached and the head has no review: a person takes it from here. */
  handOver: boolean;
}

const shaOf = (review: PostedReview): string =>
  /^<!-- review-pr sha=([0-9a-f]{40})\b/.exec(review.body)?.[1] ?? '';

function ownReviews(reviews: readonly PostedReview[]): PostedReview[] {
  return reviews.filter((review) => review.author === BOT && review.body.startsWith(MARKER));
}

/** The commits the workflow has reviewed, oldest first. */
export function reviewedShas(reviews: readonly PostedReview[]): string[] {
  return ownReviews(reviews).map(shaOf);
}

/** Why CI's conclusion for the head commit does not allow a review, if it does not. */
function ciBlocks(conclusion: string | undefined): string | undefined {
  if (conclusion === undefined) return 'CI has not finished for this commit';
  // `action_required` is a run that waits for a maintainer's approval: nothing ran.
  if (conclusion !== 'success' && conclusion !== 'failure') return `CI ended as ${conclusion}`;
  return undefined;
}

function refusal(pr: PullRequest, shas: readonly string[]): string | undefined {
  if (!pr.open) return 'the pull request is closed';
  if (pr.draft) return 'the pull request is a draft';
  if (pr.base !== 'develop') return `the base is ${pr.base}, not develop`;
  if (pr.authorIsBot) return `the author ${pr.author} is a bot`;
  if (pr.labels?.includes(BLOCKED_LABEL)) return `a maintainer has to remove ${BLOCKED_LABEL}`;
  if (shas.includes(pr.headSha)) return 'this commit already has an automatic review';
  if (shas.length >= MAX_ROUNDS) return `the limit of ${MAX_ROUNDS} automatic reviews is reached`;
  return undefined;
}

/** `ciConclusion` is undefined while CI runs or when it never ran. */
export function gate(
  pr: PullRequest,
  reviews: readonly PostedReview[],
  ciConclusion: string | undefined
): Gate {
  const own = ownReviews(reviews);
  const shas = own.map(shaOf);
  const live = pr.open && !pr.draft;
  const moved = live && !shas.includes(pr.headSha);
  const reason = refusal(pr, shas) ?? ciBlocks(ciConclusion);
  return {
    review: reason === undefined,
    reason: reason ?? `review ${shas.length + 1} of ${MAX_ROUNDS}`,
    round: shas.length + 1,
    staleApprovals: own
      .filter((review) => live && review.state === 'APPROVED' && shaOf(review) !== pr.headSha)
      .map((review) => review.id),
    handOver: moved && shas.length >= MAX_ROUNDS,
  };
}

export interface PostInput {
  /** The file the model wrote. */
  body: string;
  /** The commit the review job was given. */
  sha: string;
  /** The pull request's head commit now. */
  headSha: string;
  round: number;
  ciConclusion: string | undefined;
  /** Logins to mention on an approval and after the last round, without `@`. */
  maintainers: readonly string[];
}

export type PostPlan =
  | { post: false; reason: string }
  | {
      post: true;
      event: 'APPROVE' | 'COMMENT';
      verdict: Verdict;
      body: string;
      handOver: boolean;
    };

const VERDICT = /^\*\*Verdict: (Approve|Not ready|Needs maintainer decision)\*\*(.*)$/m;

/** The count after a mark in the tally, or undefined when the tally does not give one. */
function count(tally: string, mark: string): number | undefined {
  const digits = new RegExp(`${mark} (\\d+)(?= |$)`, 'u').exec(tally)?.[1];
  return digits === undefined ? undefined : Number(digits);
}

/**
 * Takes `@` mentions out of the model's text, so that a pull request cannot make the review
 * notify people. Every `@` before a letter or digit gets a zero-width space after it, in code
 * too: telling code from prose the way GitHub does is not worth a mention that slips through.
 */
export function withoutMentions(text: string): string {
  return text.replace(/&(?:#0*64|#x0*40|commat);/gi, '@').replace(/@(?=[A-Za-z0-9])/g, '@\u200b');
}

function footer(input: PostInput, approved: boolean): string {
  const mentions = input.maintainers.map((login) => `@${login}`).join(' ');
  const lines = [`Automatic review ${input.round} of ${MAX_ROUNDS}.`];
  if (approved) {
    lines.push(
      `${mentions} this pull request passed the automatic review. Merging is your call.`.trim()
    );
  } else if (input.round >= MAX_ROUNDS) {
    lines.push(
      `${mentions} this was the last automatic review, and the pull request is not approved. It needs a maintainer from here.`.trim()
    );
  }
  return lines.join(' ');
}

/** What the post job does with the review file. It trusts nothing in it but the verdict line. */
export function postPlan(input: PostInput): PostPlan {
  if (input.sha !== input.headSha) {
    return { post: false, reason: 'the pull request has new commits since the review started' };
  }
  const text = input.body
    .trim()
    .replace(/^<!-- review-pr[^\n]*\n/, '')
    .trim();
  const match = VERDICT.exec(text);
  if (!match) return { post: false, reason: 'the review has no verdict line' };
  const verdict = match[1] as Verdict;
  const red = count(match[2] ?? '', '🔴');
  const yellow = count(match[2] ?? '', '🟡');
  // An approval needs a tally that gives both counts, a verdict that follows the skill's own
  // rule for them, and a green CI run. Anything less is a comment.
  const approved =
    verdict === 'Approve' &&
    red === 0 &&
    yellow !== undefined &&
    yellow < 3 &&
    input.ciConclusion === 'success';
  const marker = `${MARKER} sha=${input.sha} red=${red ?? '?'} yellow=${yellow ?? '?'} -->`;
  const body = `${marker}\n\n${withoutMentions(text)}\n\n---\n\n${footer(input, approved)}`;
  if (body.length > MAX_BODY) {
    return { post: false, reason: `the review is longer than ${MAX_BODY} characters` };
  }
  const handOver = !approved && input.round >= MAX_ROUNDS;
  return { post: true, event: approved ? 'APPROVE' : 'COMMENT', verdict, body, handOver };
}
