/**
 * The GitHub calls of the label workflows, through the gh CLI that every runner has. They read
 * GH_TOKEN and REPO (owner/name) from the environment. Node runs the workflow scripts as they are
 * (type stripping), so nothing here may import a package.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

export function repo(): string {
  const name = process.env.REPO ?? '';
  if (!/^[\w.-]+\/[\w.-]+$/.test(name)) throw new Error('Set REPO to owner/name.');
  return name;
}

/** `gh api <args>`, with `body` as the JSON request body; the parsed response. */
export function api(args: readonly string[], body?: unknown): unknown {
  const input = body === undefined ? undefined : JSON.stringify(body);
  const extra = input === undefined ? [] : ['--input', '-'];
  const out = execFileSync('gh', ['api', ...args, ...extra], {
    encoding: 'utf8',
    input,
    maxBuffer: 64 * 1024 * 1024,
  });
  return out.trim() === '' ? undefined : JSON.parse(out);
}

const labelPath = (name: string): string => encodeURIComponent(name);

export function addLabels(number: number, labels: readonly string[]): void {
  if (labels.length > 0) api(['-X', 'POST', `repos/${repo()}/issues/${number}/labels`], { labels });
}

export function removeLabel(number: number, label: string): void {
  api(['-X', 'DELETE', `repos/${repo()}/issues/${number}/labels/${labelPath(label)}`]);
}

/** Appends Markdown to the job summary, or prints it outside Actions. */
export function summary(markdown: string): void {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, `${markdown}\n`);
  else process.stdout.write(`${markdown}\n`);
}
