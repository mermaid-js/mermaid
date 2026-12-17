/**
 * `pnpm --filter @mermaid-js/dev visual:nightly-scope`: decides whether the scheduled nightly
 * visual run (`visual-nightly.yml`) needs to photograph every tier or can skip (D944).
 *
 * Manual dispatches (`workflow_dispatch`) always run `full`. Scheduled runs walk recent
 * first-parent commits on `develop` for the last completed `argos/mermaid/nightly` status and
 * skip only when `HEAD` already has a nightly build or only non-rendering files changed since it.
 * Never subsets and never uses Node SVG hashing, so the nightly stays an independent safety net.
 * Anything that goes wrong ends in `full`.
 */
import { resolve } from 'node:path';
import { decideNightly, fullAfterFailure, type Decision } from '../visual-scope.ts';
import {
  changedFilesBetween,
  findCompletedArgosCommit,
  git,
  writeScopeOutputs,
} from './visual-git.ts';

const ARGOS_NIGHTLY_CONTEXT = 'argos/mermaid/nightly';
const MAX_NIGHTLY_ANCESTORS = 30;

const root = resolve(import.meta.dirname, '..', '..', '..', '..');

async function decideScheduled(headSha: string): Promise<Decision> {
  const lastNightlySha = await findCompletedArgosCommit({
    root,
    startRef: 'HEAD',
    maxCommits: MAX_NIGHTLY_ANCESTORS,
    context: ARGOS_NIGHTLY_CONTEXT,
    allowedStates: ['success', 'failure'],
    repo: process.env.GITHUB_REPOSITORY,
    token: process.env.GITHUB_TOKEN,
  });
  const files =
    lastNightlySha && lastNightlySha !== headSha
      ? changedFilesBetween(root, lastNightlySha, 'HEAD')
      : [];
  return decideNightly({ event: 'schedule', headSha, lastNightlySha, files });
}

async function decide(): Promise<Decision> {
  const event = process.env.GITHUB_EVENT_NAME ?? 'local';
  try {
    const headSha = git(root, 'rev-parse', 'HEAD').trim();
    return event === 'schedule'
      ? await decideScheduled(headSha)
      : decideNightly({ event, headSha });
  } catch (error) {
    return fullAfterFailure(error);
  }
}

const decision = await decide();
writeScopeOutputs(decision);
