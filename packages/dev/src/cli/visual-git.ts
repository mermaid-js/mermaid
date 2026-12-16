/**
 * Git, content-inspection and GitHub commit-status helpers shared by `cli/visual-scope.ts` and
 * `cli/visual-nightly-scope.ts` (D944).
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { summarize, type Decision, type PathInspection } from '../visual-scope.ts';
import {
  browserDepChanged,
  isCompletedArgosStatus,
  visualJobChanged,
  type CommitStatus,
} from '../visual-scope-diff.ts';

/** Runs git in `root` with `safe.directory=*` (the CI job runs inside a Playwright container). */
export const git = (root: string, ...args: string[]): string =>
  execFileSync('git', ['-c', 'safe.directory=*', ...args], { cwd: root, encoding: 'utf8' });

/** Repo-relative paths that differ between `baseRef` and `headRef`. */
export const changedFilesBetween = (root: string, baseRef: string, headRef: string): string[] =>
  git(root, 'diff', '--name-only', baseRef, headRef).split('\n').filter(Boolean);

function readComparisonFiles(
  root: string,
  baseRef: string,
  file: string
): readonly [base: string, head: string] | undefined {
  try {
    const base = git(root, 'show', `${baseRef}:${file}`);
    const head = readFileSync(join(root, file), 'utf8');
    return [base, head];
  } catch {
    return undefined;
  }
}

/** Content-aware checks comparing `baseRef` with the working tree; fail-safe `true` on read error. */
export function contentChecksFor(root: string, baseRef: string): PathInspection {
  return {
    isBrowserPackageChange(file) {
      const pair = readComparisonFiles(root, baseRef, file);
      return pair === undefined ? true : browserDepChanged(pair[0], pair[1]);
    },
    isVisualJobChange(file) {
      const pair = readComparisonFiles(root, baseRef, file);
      return pair === undefined ? true : visualJobChanged(pair[0], pair[1]);
    },
  };
}

export interface ArgosCommitLookup {
  readonly root: string;
  readonly startRef: string;
  readonly maxCommits: number;
  readonly context: string;
  readonly allowedStates: readonly string[];
  readonly repo?: string;
  readonly token?: string;
}

function githubHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = { accept: 'application/vnd.github+json' };
  if (token) headers.authorization = `Bearer ${token}`;
  return headers;
}

async function fetchCommitStatuses(
  repo: string,
  sha: string,
  headers: Record<string, string>
): Promise<readonly CommitStatus[]> {
  const response = await fetch(`https://api.github.com/repos/${repo}/commits/${sha}/status`, {
    headers,
  });
  if (!response.ok) {
    throw new Error(`reading commit status for ${sha.slice(0, 10)}: HTTP ${response.status}`);
  }
  const payload = (await response.json()) as { statuses?: CommitStatus[] };
  return payload.statuses ?? [];
}

/**
 * Walks up to `maxCommits` first-parent commits starting at `startRef` and returns the newest
 * commit whose GitHub combined status reports a completed, non-skipped Argos build for `context`.
 */
export async function findCompletedArgosCommit(
  options: ArgosCommitLookup
): Promise<string | undefined> {
  if (!options.repo) return undefined;
  const commits = git(
    options.root,
    'rev-list',
    '--first-parent',
    '-n',
    String(options.maxCommits),
    options.startRef
  )
    .split('\n')
    .filter(Boolean);
  const headers = githubHeaders(options.token);
  for (const sha of commits) {
    const statuses = await fetchCommitStatuses(options.repo, sha, headers);
    if (isCompletedArgosStatus(statuses, options.context, options.allowedStates)) return sha;
  }
  return undefined;
}

function formatGitHubOutput(decision: Decision, listPath?: string): string {
  const lines = [`mode=${decision.mode}`];
  if (listPath !== undefined) {
    lines.push(`list=${decision.mode === 'subset' ? listPath : ''}`);
  }
  return `${lines.join('\n')}\n`;
}

/** Prints the Markdown summary and writes `GITHUB_STEP_SUMMARY` / `GITHUB_OUTPUT` when set. */
export function writeScopeOutputs(decision: Decision, listPath?: string): void {
  const text = summarize(decision);
  process.stdout.write(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, formatGitHubOutput(decision, listPath));
  }
}
