/**
 * The GitHub calls of the label workflows, through the gh CLI that every runner has. They read
 * GH_TOKEN and REPO (owner/name) from the environment. Node runs the workflow scripts as they are
 * (type stripping), so nothing here may import a package.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';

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

/** Every label name in `.github/labels.yml`, as `pnpm gen:labels` wrote them. */
export const definedLabels = (): readonly string[] =>
  JSON.parse(
    readFileSync(new URL('generated/defined-labels.json', import.meta.url), 'utf8')
  ) as string[];

/** The labels in `labels` that the file does not define. GitHub compares names without case. */
export function undefinedLabels(labels: readonly string[], defined: readonly string[]): string[] {
  const known = new Set(defined.map((name) => name.toLowerCase()));
  return labels.filter((label) => !known.has(label.toLowerCase()));
}

/**
 * Adds labels to an issue or PR. GitHub creates a label that does not exist yet, bare, and that
 * would block a rename onto it (D954), so a label the file does not define is refused.
 */
export function addLabels(
  number: number,
  labels: readonly string[],
  defined: readonly string[] = definedLabels()
): void {
  const unknown = undefinedLabels(labels, defined);
  if (unknown.length > 0)
    throw new Error(
      `Refusing to add ${unknown.map((l) => `"${l}"`).join(', ')} to #${number}: not in .github/labels.yml, and GitHub would create it.`
    );
  if (labels.length > 0) api(['-X', 'POST', `repos/${repo()}/issues/${number}/labels`], { labels });
}

/** Whether a failed `gh api` call failed with HTTP 404. */
export function isNotFound(error: unknown): boolean {
  const stderr = (error as { stderr?: unknown } | null)?.stderr;
  if (typeof stderr === 'string') return stderr.includes('(HTTP 404)');
  return error instanceof Error && error.message.includes('(HTTP 404)');
}

/** Takes a label off. A 404 means it is not on the issue (any more): that is done already. */
export function removeLabel(number: number, label: string): void {
  try {
    api(['-X', 'DELETE', `repos/${repo()}/issues/${number}/labels/${labelPath(label)}`]);
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
}

/** Every label of the repository, as GitHub's labels API lists them. */
export const repoLabels = <T>(): T[] =>
  (api([`repos/${repo()}/labels?per_page=100`, '--paginate', '--slurp']) as T[][]).flat();

/** Sends one call of the labels API: a rename (PATCH) or a create (POST). */
export function sendLabelCall(call: {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
}): void {
  api(['-X', call.method, call.path], call.body);
}

/** Appends Markdown to the job summary, or prints it outside Actions. */
export function summary(markdown: string): void {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, `${markdown}\n`);
  else process.stdout.write(`${markdown}\n`);
}
