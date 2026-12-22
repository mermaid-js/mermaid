/**
 * `node tools/ci/review-pr-cli.ts <command>`: the GitHub side of the automatic pull request
 * review (`.github/workflows/review-pr.yml`, D960, D964). Runs on plain Node with no
 * `node_modules`.
 *
 * - `gate` finds the pull request of the event and writes `review`, `pr`, `sha` and `round` to
 *   `GITHUB_OUTPUT`. It dismisses an approval of an older commit, and adds `needs: decision`
 *   when new commits arrive after the last automatic review.
 * - `post` reads the review file the model wrote (`REVIEW_FILE`) for `PR` at `SHA` and submits
 *   it as a review: an approval when the verdict is Approve, a comment otherwise. After the
 *   last automatic review without an approval it adds the label `needs: decision`.
 * - `vetting` reads the vetter's answer for `PR` at `SHA` (`VET_FILE`) and writes `outcome` and
 *   `paths-only`. `keep-vetted` drops from `DIR` every comment and linked issue the vetter did
 *   not clear (`review-pr-kept.ts`). `stop` labels a pull request the vetter did not clear and
 *   tells the maintainers. `guard` undoes a change to a vetting label by anyone else.
 *
 * Everything is decided in the `review-pr*.ts` files beside this one. The review file and the
 * vetter's files are untrusted, and the vetter's are private: nothing of them is logged.
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { keepVettedFiles } from './review-pr-kept.ts';
import { logins, runGate, runPost, type Outcome, type ReviewEvent } from './review-pr-run.ts';
import { clearNeedsHuman, runGuard, runStop, type VettingGitHub } from './review-pr-vetting-run.ts';
import { readVetting, type Stopped } from './review-pr-vetting.ts';

const env = (name: string): string => process.env[name] ?? '';
const REPO = env('GITHUB_REPOSITORY');
const HEADERS = {
  accept: 'application/vnd.github+json',
  authorization: `Bearer ${env('GITHUB_TOKEN')}`,
  'content-type': 'application/json',
  'x-github-api-version': '2022-11-28',
};

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const url = `https://api.github.com/repos/${REPO}${path}`;
  const response = await fetch(url, { ...init, headers: HEADERS });
  if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
  return (await response.json()) as T;
}

async function list<T>(path: string): Promise<T[]> {
  const all: T[] = [];
  const separator = path.includes('?') ? '&' : '?';
  for (let page = 1; ; page++) {
    const batch = await call<T[]>(`${path}${separator}per_page=100&page=${page}`);
    all.push(...batch);
    if (batch.length < 100) return all;
  }
}

const send = (method: string) => async (path: string, body: unknown) => {
  await call(path, { method, body: JSON.stringify(body) });
};
async function remove(path: string): Promise<void> {
  const url = `https://api.github.com/repos/${REPO}${path}`;
  const response = await fetch(url, { method: 'DELETE', headers: HEADERS });
  if (!response.ok && response.status !== 404) throw new Error(`${path}: ${response.status}`);
}

async function graphql(query: string, variables: Record<string, unknown>): Promise<void> {
  const body = JSON.stringify({ query, variables });
  const init = { method: 'POST', headers: HEADERS, body };
  const response = await fetch('https://api.github.com/graphql', init);
  const answer = (await response.json()) as { errors?: { message: string }[] };
  if (!response.ok || answer.errors) {
    throw new Error(`graphql: ${response.status} ${answer.errors?.[0]?.message ?? ''}`);
  }
}

const github: VettingGitHub = {
  get: (path) => call(path),
  list,
  post: send('POST'),
  put: send('PUT'),
  delete: remove,
  graphql,
};

const json = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'));
function stopped(value: string): Stopped {
  if (value === 'needs-human' || value === 'blocked') return value;
  throw new Error('OUTCOME must be needs-human or blocked.');
}
const pr = (): number => Number(env('PR'));

async function post(): Promise<Outcome> {
  const outcome = await runPost(
    {
      pr: pr(),
      sha: env('SHA'),
      body: readFileSync(env('REVIEW_FILE'), 'utf8'),
      maintainers: logins(env('MAINTAINERS')),
    },
    github
  );
  if (outcome.posted) await clearNeedsHuman(pr(), github);
  return outcome;
}

function vetting(): Outcome {
  const { outcome, pathsOnly } = readVetting(json(env('VET_FILE')), pr(), env('SHA'));
  const outputs = { outcome, 'paths-only': String(pathsOnly) };
  return { log: `#${pr()}: the vetter says ${outcome}.`, outputs, failed: false };
}

const COMMANDS: Record<string, () => Promise<Outcome>> = {
  gate: () =>
    runGate(JSON.parse(readFileSync(env('GITHUB_EVENT_PATH'), 'utf8')) as ReviewEvent, github),
  post,
  vetting: () => Promise.resolve(vetting()),
  'keep-vetted': () =>
    Promise.resolve(
      keepVettedFiles({
        dir: env('DIR'),
        pr: pr(),
        check: env('CHECK_FILE'),
        issuesCheck: env('ISSUES_CHECK_FILE'),
      })
    ),
  stop: () =>
    runStop(
      {
        pr: pr(),
        sha: env('SHA'),
        outcome: stopped(env('OUTCOME')),
        pathsOnly: env('PATHS_ONLY') === 'true',
        maintainers: logins(env('MAINTAINERS')),
      },
      github
    ),
  guard: () =>
    runGuard(
      {
        number: Number(env('NUMBER')),
        actor: env('ACTOR'),
        action: env('ACTION') === 'labeled' ? 'labeled' : 'unlabeled',
        label: env('LABEL'),
        maintainers: logins(env('MAINTAINERS')),
      },
      github
    ),
};

const command = COMMANDS[process.argv[2] ?? ''];
if (!command) throw new Error(`Usage: review-pr-cli.ts ${Object.keys(COMMANDS).join('|')}`);
const outcome = await command();
console.log(outcome.log);
const outputs = Object.entries(outcome.outputs).map(([key, value]) => `${key}=${value}\n`);
if (outputs.length > 0) appendFileSync(env('GITHUB_OUTPUT') || '/dev/stdout', outputs.join(''));
if (outcome.failed) process.exitCode = 1;
