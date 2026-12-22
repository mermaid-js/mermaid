/**
 * `node tools/ci/review-pr-cli.ts gate|post`: the GitHub side of the automatic pull request
 * review (`.github/workflows/review-pr.yml`, D960). Runs on plain Node with no `node_modules`.
 *
 * - `gate` finds the pull request of the event and writes `review`, `pr`, `sha` and `round` to
 *   `GITHUB_OUTPUT`. It dismisses an approval of an older commit, and adds `needs: decision`
 *   when new commits arrive after the last automatic review.
 * - `post` reads the review file the model wrote (`REVIEW_FILE`) for `PR` at `SHA` and submits
 *   it as a review: an approval when the verdict is Approve, a comment otherwise. After the
 *   last automatic review without an approval it adds the label `needs: decision`.
 *
 * Everything is decided in `review-pr-run.ts` and `review-pr.ts`. The review file is untrusted.
 */
import { appendFileSync, readFileSync } from 'node:fs';
import {
  logins,
  runGate,
  runPost,
  type GitHub,
  type Outcome,
  type ReviewEvent,
} from './review-pr-run.ts';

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
const github: GitHub = { get: (path) => call(path), list, post: send('POST'), put: send('PUT') };

const COMMANDS: Record<string, () => Promise<Outcome>> = {
  gate: () =>
    runGate(JSON.parse(readFileSync(env('GITHUB_EVENT_PATH'), 'utf8')) as ReviewEvent, github),
  post: () =>
    runPost(
      {
        pr: Number(env('PR')),
        sha: env('SHA'),
        body: readFileSync(env('REVIEW_FILE'), 'utf8'),
        maintainers: logins(env('MAINTAINERS')),
      },
      github
    ),
};

const command = COMMANDS[process.argv[2] ?? ''];
if (!command) throw new Error('Usage: review-pr-cli.ts gate|post');
const outcome = await command();
console.log(outcome.log);
const outputs = Object.entries(outcome.outputs).map(([key, value]) => `${key}=${value}\n`);
if (outputs.length > 0) appendFileSync(env('GITHUB_OUTPUT') || '/dev/stdout', outputs.join(''));
if (outcome.failed) process.exitCode = 1;
