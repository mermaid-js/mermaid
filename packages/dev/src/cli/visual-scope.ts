/**
 * `pnpm --filter @mermaid-js/dev visual:scope`: decides what the visual job photographs
 * (D631, D632, D944, `visual-scope.ts`) and tells the workflow.
 *
 * - On `pull_request`: compares `HEAD^1` (base) with `HEAD` (merge commit) and emits `full`,
 *   `subset` (with `list`) or `skip`.
 * - On `push`: finds the newest ancestor commit on `develop` that completed an `argos/mermaid`
 *   reference build, compares it with `HEAD`, and emits `skip` when no PR-tier fixture was added,
 *   modified or removed and no browser-side code changed, or `full` to refresh the baseline.
 *
 * Reads GITHUB_EVENT_NAME, MERMAID_E2E_FIXTURE_TIER, GITHUB_REPOSITORY, VISUAL_PR and
 * GITHUB_TOKEN. Anything that goes wrong while comparing ends in `full`, never in a smaller run.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  changedFixtures,
  decideFromHashes,
  decidePushFromHashes,
  decidePushWithoutHashes,
  decideWithoutHashes,
  directFixturesOf,
  fullAfterFailure,
  type Decision,
  type Hashes,
} from '../visual-scope.ts';
import {
  changedFilesBetween,
  contentChecksFor,
  findCompletedArgosCommit,
  git,
  writeScopeOutputs,
} from './visual-git.ts';

const FULL_LABEL = 'ci: visual full';
const ARGOS_BASELINE_CONTEXT = 'argos/mermaid';
const MAX_BASELINE_ANCESTORS = 30;
/** The two files the base checkout gets from this one, so both sides hash with the same code. */
const HASHER_FILES = ['cli/visual-hashes.ts', 'fixed-clocks.ts'];

const root = resolve(import.meta.dirname, '..', '..', '..', '..');
const work = mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(), 'visual-scope-'));
const tiers = (process.env.MERMAID_E2E_FIXTURE_TIER ?? '').split(',').filter(Boolean);

const run = (command: string, args: string[], cwd: string): void => {
  execFileSync(command, args, { cwd, stdio: ['ignore', 'inherit', 'inherit'] });
};

/** The hashes of the checkout at `checkout`, by the hasher that checkout holds. */
function hashesOf(checkout: string, name: string): Hashes {
  const out = join(work, name);
  run(
    'pnpm',
    ['exec', 'tsx', '--conditions=mermaid-source', 'src/cli/visual-hashes.ts', out],
    join(checkout, 'packages', 'dev')
  );
  return JSON.parse(readFileSync(out, 'utf8')) as Hashes;
}

/** `ref` in a temporary worktree of its own, installed, with this checkout's hasher copied in. */
function baseHashes(ref: string): Hashes {
  const base = join(work, 'base');
  git(root, 'worktree', 'add', '--detach', base, ref);
  try {
    run('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], base);
    for (const file of HASHER_FILES) {
      copyFileSync(
        join(root, 'packages', 'dev', 'src', file),
        join(base, 'packages', 'dev', 'src', file)
      );
    }
    return hashesOf(base, 'base.json');
  } finally {
    try {
      git(root, 'worktree', 'remove', '--force', base);
    } catch {
      // Best-effort cleanup of the temporary worktree.
    }
  }
}

/** Whether the PR has the label now: a re-run sees a label added after the first run. */
async function hasFullLabel(): Promise<boolean> {
  const { GITHUB_REPOSITORY: repo, VISUAL_PR: pr, GITHUB_TOKEN: token } = process.env;
  if (!repo || !pr) return false;
  const response = await fetch(`https://api.github.com/repos/${repo}/issues/${pr}/labels`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw new Error(`reading the PR's labels: HTTP ${response.status}`);
  const labels = (await response.json()) as { name: string }[];
  return labels.some((label) => label.name === FULL_LABEL);
}

async function decidePush(): Promise<Decision> {
  const baselineSha = await findCompletedArgosCommit({
    root,
    startRef: 'HEAD^1',
    maxCommits: MAX_BASELINE_ANCESTORS,
    context: ARGOS_BASELINE_CONTEXT,
    allowedStates: ['success'],
    repo: process.env.GITHUB_REPOSITORY,
    token: process.env.GITHUB_TOKEN,
  });
  const files = baselineSha ? changedFilesBetween(root, baselineSha, 'HEAD') : [];
  const early = decidePushWithoutHashes({
    baselineSha,
    files,
    inspect: baselineSha ? contentChecksFor(root, baselineSha) : undefined,
  });
  if (early) return early;
  const head = hashesOf(root, 'head.json');
  return decidePushFromHashes(baseHashes(baselineSha!), head, tiers, baselineSha!);
}

async function decidePullRequest(): Promise<Decision> {
  const files = changedFilesBetween(root, 'HEAD^1', 'HEAD');
  const early = decideWithoutHashes({
    event: 'pull_request',
    forceFull: await hasFullLabel(),
    files,
    inspect: contentChecksFor(root, 'HEAD^1'),
  });
  if (early) return early;
  const head = hashesOf(root, 'head.json');
  return decideFromHashes(
    changedFixtures(baseHashes('HEAD^1'), head),
    tiers,
    directFixturesOf(files)
  );
}

async function decide(): Promise<Decision> {
  const event = process.env.GITHUB_EVENT_NAME ?? 'local';
  try {
    if (event === 'push') return await decidePush();
    if (event === 'pull_request') return await decidePullRequest();
    return decideWithoutHashes({ event, forceFull: false, files: [] })!;
  } catch (error) {
    return fullAfterFailure(error);
  }
}

const decision = await decide();
const list = join(work, 'fixtures.txt');
writeFileSync(list, decision.photograph.map((fixture) => `${fixture}\n`).join(''));
writeScopeOutputs(decision, list);
