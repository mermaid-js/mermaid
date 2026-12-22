/**
 * The vetting commands of the automatic pull request review over a `GitHub` client (D964):
 * `runStop` hands a pull request the vetter did not clear to the maintainers, `runGuard` undoes
 * a change to a vetting label by anyone else, `clearNeedsHuman` takes the label off a commit
 * that passed. The decisions are in `review-pr-vetting.ts`.
 */
import { BOT } from './review-pr.ts';
import type { ApiPull, GitHub, Outcome } from './review-pr-run.ts';
import {
  NEEDS_HUMAN_LABEL,
  stopPlan,
  undo,
  type LabelChange,
  type Stopped,
} from './review-pr-vetting.ts';

export interface VettingGitHub extends GitHub {
  /** Counts a 404 as done: the thing is already gone. */
  delete(path: string): Promise<void>;
  graphql(query: string, variables: Record<string, unknown>): Promise<void>;
}

const done = (log: string, failed = false): Outcome => ({ log, outputs: {}, failed });
const labelPath = (number: number, label: string): string =>
  `/issues/${number}/labels/${encodeURIComponent(label)}`;

export interface StopRequest {
  pr: number;
  sha: string;
  outcome: Stopped;
  pathsOnly: boolean;
  maintainers: readonly string[];
}

const TO_DRAFT = `mutation($id: ID!) {
  convertPullRequestToDraft(input: { pullRequestId: $id }) { clientMutationId }
}`;

export async function runStop(request: StopRequest, github: VettingGitHub): Promise<Outcome> {
  const pull = await github.get<ApiPull>(`/pulls/${request.pr}`);
  if (pull.state !== 'open' || pull.head.sha !== request.sha) {
    return done('Nothing to do: the pull request is closed or has new commits.');
  }
  const comments = await github.list<{ user: { login: string } | null; body: string | null }>(
    `/issues/${request.pr}/comments`
  );
  const plan = stopPlan({
    ...request,
    draft: pull.draft,
    comments: comments.map((c) => ({ author: c.user?.login ?? '', body: c.body ?? '' })),
  });
  // The label first: it is what stops the next run, whatever else fails.
  await github.post(`/issues/${request.pr}/labels`, { labels: [plan.label] });
  if (plan.comment !== undefined) {
    await github.post(`/issues/${request.pr}/comments`, { body: plan.comment });
  }
  if (plan.toDraft) await github.graphql(TO_DRAFT, { id: pull.node_id });
  return done(`#${request.pr}: added ${plan.label}${plan.toDraft ? ' and made it a draft' : ''}.`);
}

/** A commit that passed the vetter no longer waits for a person. */
export async function clearNeedsHuman(pr: number, github: VettingGitHub): Promise<void> {
  await github.delete(labelPath(pr, NEEDS_HUMAN_LABEL));
}

export interface GuardRequest extends LabelChange {
  number: number;
}

export async function runGuard(request: GuardRequest, github: VettingGitHub): Promise<Outcome> {
  const action = undo(request);
  if (action === undefined) return done(`#${request.number}: the change stands.`);
  if (request.actor === BOT) return done(`#${request.number}: the workflow's own change.`);
  if (action === 'remove') await github.delete(labelPath(request.number, request.label));
  else await github.post(`/issues/${request.number}/labels`, { labels: [request.label] });
  const did = action === 'remove' ? 'removed it again' : 'put it back';
  return done(`#${request.number}: ${request.label} is for maintainers; ${did}.`);
}
