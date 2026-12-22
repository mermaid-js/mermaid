/**
 * The decisions of the automatic pull request review (`.github/workflows/review-pr.yml`, D958):
 * whether a pull request gets a review now, and what is posted from the review the model wrote.
 * Pure functions; `review-pr-cli.ts` talks to GitHub.
 */

/** The first line of every review the `review-pr` skill posts. */
const MARKER = '<!-- review-pr';
/** Automatic reviews per pull request. A maintainer can still run the skill by hand. */
const MAX_ROUNDS = 3;
/** The account the workflow posts as. */
export const BOT = 'github-actions[bot]';
/** Set on a pull request after its last automatic review without an approval. */
export const HAND_OVER_LABEL = 'needs: decision';
const MAX_BODY = 60_000;

export type Verdict = 'Approve' | 'Not ready' | 'Needs maintainer decision';

export interface PostedReview {
  author: string;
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
  /** The head branch is in this repository, so its author can already push here. */
  sameRepo: boolean;
}

export interface Gate {
  review: boolean;
  reason: string;
  /** 1-based number of the review this run would write. */
  round: number;
  /** Whether the review may install and run the pull request's code. */
  runCode: boolean;
}

/** The commits the workflow has reviewed, oldest first. */
export function reviewedShas(reviews: readonly PostedReview[]): string[] {
  return reviews
    .filter((review) => review.author === BOT && review.body.startsWith(MARKER))
    .map((review) => /^<!-- review-pr sha=([0-9a-f]{40})\b/.exec(review.body)?.[1] ?? '');
}

/** CI's conclusion for the head commit, or undefined while it runs or when it never ran. */
export function gate(
  pr: PullRequest,
  reviews: readonly PostedReview[],
  ciConclusion: string | undefined
): Gate {
  const shas = reviewedShas(reviews);
  const round = shas.length + 1;
  const no = (reason: string): Gate => ({ review: false, reason, round, runCode: false });
  if (!pr.open) return no('the pull request is closed');
  if (pr.draft) return no('the pull request is a draft');
  if (pr.base !== 'develop') return no(`the base is ${pr.base}, not develop`);
  if (pr.authorIsBot) return no(`the author ${pr.author} is a bot`);
  if (shas.includes(pr.headSha)) return no('this commit already has an automatic review');
  if (shas.length >= MAX_ROUNDS)
    return no(`the limit of ${MAX_ROUNDS} automatic reviews is reached`);
  if (ciConclusion === undefined) return no('CI has not finished for this commit');
  if (ciConclusion === 'cancelled') return no('CI was cancelled for this commit');
  return { review: true, reason: `review ${round} of ${MAX_ROUNDS}`, round, runCode: pr.sameRepo };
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
  | { post: true; event: 'APPROVE' | 'COMMENT'; verdict: Verdict; body: string; handOver: boolean };

const VERDICT = /^\*\*Verdict: (Approve|Not ready|Needs maintainer decision)\*\*(.*)$/m;

function count(line: string, mark: string): number {
  return Number(new RegExp(`${mark}\\s*(\\d+)`, 'u').exec(line)?.[1] ?? 0);
}

/**
 * Takes `@` mentions out of the model's text, so that a pull request cannot make the review
 * notify people. Code spans and fenced blocks keep theirs: `@mermaid-js/core` stays copyable.
 */
export function withoutMentions(text: string): string {
  return text
    .split(/(```[\s\S]*?```|`[^`\n]*`)/)
    .map((part, index) =>
      index % 2 === 1 ? part : part.replace(/(^|[^\w/])@(?=[A-Za-z0-9])/g, '$1@\u200b')
    )
    .join('');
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
  const tally = match[2] ?? '';
  const red = count(tally, '🔴');
  const yellow = count(tally, '🟡');
  // An approval needs a verdict that follows the skill's own rule, and a green CI run.
  const approved =
    verdict === 'Approve' && red === 0 && yellow < 3 && input.ciConclusion === 'success';
  const marker = `${MARKER} sha=${input.sha} red=${red} yellow=${yellow} -->`;
  const body = `${marker}\n\n${withoutMentions(text)}\n\n---\n\n${footer(input, approved)}`;
  if (body.length > MAX_BODY) {
    return { post: false, reason: `the review is longer than ${MAX_BODY} characters` };
  }
  const handOver = !approved && input.round >= MAX_ROUNDS;
  return { post: true, event: approved ? 'APPROVE' : 'COMMENT', verdict, body, handOver };
}
