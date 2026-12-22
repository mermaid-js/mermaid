/**
 * Leaves in the review's folder only what the vetter read (D964). The pull request is fetched
 * first and checked after, so a comment added or edited in between never reaches the model.
 * Logs counts only.
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Outcome } from './review-pr-run.ts';
import { keepVetted, vettedComments } from './review-pr-vetting.ts';

export interface KeepRequest {
  /** The folder the pull request was written to. */
  dir: string;
  pr: number;
  /** The vetter's `check` output for the pull request. */
  check: string;
  /** The same for the linked issues. A missing or unreadable file clears none of them. */
  issuesCheck: string;
}

interface Item {
  id: number;
  body?: string | null;
}

const WITHHELD = 'The vetter did not clear this issue, so the automatic review does not read it.\n';

function json(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
}

/** Rewrites a file of comments with those the vetter read. Returns how many went. */
function filter(file: string, vetted: ReadonlySet<string>, prefix: '' | 'r' | 'v'): number {
  const items = json(file);
  if (!Array.isArray(items)) throw new Error(`${file} is not a list.`);
  const kept = keepVetted(items as Item[], vetted, prefix);
  writeFileSync(file, `${JSON.stringify(kept, undefined, 2)}\n`);
  return items.length - kept.length;
}

export function keepVettedFiles(request: KeepRequest): Outcome {
  const at = (name: string): string => join(request.dir, name);
  const vetted = vettedComments(json(request.check), request.pr);
  if (!vetted) throw new Error('The pull request changed after it was vetted.');
  let dropped =
    filter(at('comments.json'), vetted, '') +
    filter(at('review-comments.json'), vetted, 'r') +
    filter(at('reviews.json'), vetted, 'v');

  const issuesCheck = existsSync(request.issuesCheck) ? json(request.issuesCheck) : undefined;
  let withheld = 0;
  for (const name of readdirSync(request.dir)) {
    const number = /^issue-(\d+)\.json$/.exec(name)?.[1];
    if (number === undefined) continue;
    const comments = at(`issue-${number}-comments.json`);
    const cleared = vettedComments(issuesCheck, Number(number));
    if (cleared) {
      dropped += filter(comments, cleared, '');
      continue;
    }
    rmSync(at(name));
    rmSync(comments, { force: true });
    writeFileSync(at(`issue-${number}.txt`), WITHHELD);
    withheld++;
  }
  const log = `Withheld ${dropped} comments and ${withheld} linked issues the vetter did not clear.`;
  return { log, outputs: {}, failed: false };
}
