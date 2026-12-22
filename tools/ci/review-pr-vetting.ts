/**
 * The vetting step of the automatic pull request review (D964): what the vetter's result means
 * for a review, which fetched comments the model may read, and what a stopped pull request
 * gets. Pure functions; `review-pr-vetting-run.ts` talks to GitHub.
 *
 * The vetter's output quotes the pull request. Nothing here returns or logs any of it: only the
 * fixed words below leave this file.
 */
import { BLOCKED_LABEL, BOT } from './review-pr.ts';

/** A maintainer looks before an agent reads the item. Says nothing bad about it. */
export const NEEDS_HUMAN_LABEL = 'vetting: needs human';
/** The labels that only the maintainers and the workflows change. */
const VETTING_LABELS: readonly string[] = [NEEDS_HUMAN_LABEL, BLOCKED_LABEL];

export type Stopped = 'needs-human' | 'blocked';
/** `stale`: the vetter read another commit than the one under review. A newer run covers it. */
export type Vetting = 'vetted' | Stopped | 'stale';

export interface VettingResult {
  outcome: Vetting;
  /** Stopped only because of the files it changes: nothing suspicious was found. */
  pathsOnly: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** The entry of `number` in the `results` of the vetter's `vet --json` or `check` output. */
function entryOf(output: unknown, number: number): Record<string, unknown> | undefined {
  const results = isRecord(output) ? listOf(output.results) : [];
  return results.filter(isRecord).find((result) => result.number === number);
}

/**
 * Reads `vet --json` for the pull request. Throws when it holds no usable answer: a pull request
 * that could not be vetted is not vetted.
 */
export function readVetting(output: unknown, pr: number, sha: string): VettingResult {
  const entry = entryOf(output, pr);
  if (!entry) throw new Error('The vetter gave no result for this pull request.');
  const { outcome } = entry;
  if (outcome !== 'vetted' && outcome !== 'needs-human' && outcome !== 'blocked') {
    throw new Error('The vetter could not vet this pull request.');
  }
  const causes = listOf(entry.causes);
  const pathsOnly = outcome === 'needs-human' && causes.join() === 'sensitive-path';
  const vettedSha = isRecord(entry.record) ? entry.record.headSha : undefined;
  return { outcome: vettedSha === sha ? outcome : 'stale', pathsOnly };
}

/**
 * The ids of the comments that `check` says are still what was vetted, or undefined when the
 * item itself is not: changed since, or never `vetted`. Ids are the vetter's: an issue comment
 * as its number, a review comment with `r` before it, a review with `v`.
 */
export function vettedComments(check: unknown, number: number): Set<string> | undefined {
  const entry = entryOf(check, number);
  if (entry?.ok !== true) return undefined;
  return new Set(listOf(entry.comments).map(String));
}

/** The fetched comments the vetter read. A review without text has nothing to vet and stays. */
export function keepVetted<T extends { id: number; body?: string | null }>(
  items: readonly T[],
  vetted: ReadonlySet<string>,
  prefix: '' | 'r' | 'v'
): T[] {
  return items.filter(
    (item) => vetted.has(`${prefix}${item.id}`) || (prefix === 'v' && !item.body)
  );
}

export interface StopInput {
  outcome: Stopped;
  pathsOnly: boolean;
  sha: string;
  /** Logins to mention, without `@`. */
  maintainers: readonly string[];
  /** The pull request's comments so far. */
  comments: readonly { author: string; body: string }[];
  draft: boolean;
}

export interface StopPlan {
  label: string;
  /** Absent when this commit already has the comment. */
  comment?: string;
  toDraft: boolean;
}

function words(input: StopInput, mentions: string): string {
  if (input.outcome === 'blocked') {
    return `The check that runs before the automatic review stopped this pull request, and it is now a draft. No agent acts on it while it carries \`${BLOCKED_LABEL}\`, and only a maintainer removes that label. ${mentions} please look: close it, or remove the label if the check was wrong.`;
  }
  if (input.pathsOnly) {
    return `This pull request changes files that a maintainer checks before an agent reads them: workflows, dependencies, or the configuration of agents and tools. Nothing suspicious was found. This commit gets no automatic review. ${mentions} please review it by hand.`;
  }
  return `The check that runs before the automatic review could not clear this pull request, so this commit gets no automatic review. That is not a verdict on the change: a maintainer looks first. ${mentions} the vetter gives the details.`;
}

/** What a pull request gets when the vetter does not clear it. */
export function stopPlan(input: StopInput): StopPlan {
  const blocked = input.outcome === 'blocked';
  const marker = `<!-- review-pr-vetting sha=${input.sha} outcome=${input.outcome} -->`;
  const said = input.comments.some((c) => c.author === BOT && c.body.startsWith(marker));
  const mentions = input.maintainers.map((login) => `@${login}`).join(' ');
  const text = words(input, mentions).replaceAll(/ {2,}/g, ' ');
  return {
    label: blocked ? BLOCKED_LABEL : NEEDS_HUMAN_LABEL,
    ...(said ? {} : { comment: `${marker}\n\n${text}` }),
    toDraft: blocked && !input.draft,
  };
}

export interface LabelChange {
  /** Who added or removed the label. */
  actor: string;
  action: 'labeled' | 'unlabeled';
  label: string;
  maintainers: readonly string[];
}

/**
 * What undoes a change to a vetting label by someone who is not a maintainer, or undefined when
 * the change stands. GitHub lets everyone with triage access set any label, so the rule is kept
 * after the fact. The workflow token's own changes start no event and never get here.
 */
export function undo(change: LabelChange): 'remove' | 'add' | undefined {
  if (!VETTING_LABELS.includes(change.label)) return undefined;
  const actor = change.actor.toLowerCase();
  if (change.maintainers.some((login) => login.toLowerCase() === actor)) return undefined;
  return change.action === 'labeled' ? 'remove' : 'add';
}
