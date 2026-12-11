/**
 * Keeps the issue labels for diagram types in step with the diagram packages (D886, ported from
 * develop's `scripts/triage-labels.mjs`). `.github/triage-labels.json` is the single list: one
 * entry per label, with the keywords that start such a diagram and the `packages/diagram-<id>`
 * folder it belongs to (`package`, the entry's key unless given; swimlane belongs to flowchart).
 *
 *   node tools/ci/triage-labels.ts check          fail if a diagram package has no entry, or an entry no package
 *   node tools/ci/triage-labels.ts sync           create any label the repository does not have yet
 *   node tools/ci/triage-labels.ts label <issue>  label an issue from the Mermaid code it contains
 *
 * Node runs it as it is (type stripping), so the issue workflow needs no install. `sync` and
 * `label` call the gh CLI and need GH_TOKEN and REPO (owner/name).
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');
const PACKAGES_DIR = join(ROOT, 'packages');
export const QUEUE_LABEL = 'Triage: Needs AI';
const LABEL_COLOUR = 'b7eeff'; // cspell:disable-line

export interface TriageEntry {
  readonly label: string;
  readonly keywords: readonly string[];
  readonly package?: string;
}
export interface TriageConfig {
  /** Diagram packages that get no label of their own (`info`). */
  readonly ignore: readonly string[];
  readonly diagrams: Readonly<Record<string, TriageEntry>>;
}

export const loadConfig = (): TriageConfig =>
  JSON.parse(readFileSync(join(ROOT, '.github', 'triage-labels.json'), 'utf8')) as TriageConfig;

/** The `<id>` of every `packages/diagram-<id>` folder. */
export const diagramPackages = (): string[] =>
  readdirSync(PACKAGES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('diagram-'))
    .map((entry) => entry.name.slice('diagram-'.length));

/** Diagram packages with no entry, and entries whose package does not exist. */
export function findMismatches(
  config: TriageConfig,
  packages: readonly string[]
): { unlabelled: string[]; stale: string[] } {
  const owner = (key: string) => config.diagrams[key]?.package ?? key;
  const covered = new Set([...Object.keys(config.diagrams).map(owner), ...config.ignore]);
  return {
    unlabelled: packages.filter((p) => !covered.has(p)),
    stale: Object.keys(config.diagrams).filter((key) => !packages.includes(owner(key))),
  };
}

const escapeRegExp = (text: string) => text.replaceAll(/[$()*+.?[\\\]^{|}]/g, '\\$&');

/** First line of a diagram once front matter, directives and comments are removed. */
function firstStatement(code: string): string {
  const body = code.replace(/^\s*---\n[\S\s]*?\n---\s*\n/, '').replaceAll(/%%{[\S\s]*?}%%/g, '');
  return body.split('\n').find((line) => line.trim() && !line.trim().startsWith('%%')) ?? '';
}

/**
 * Fences tagged with another language (yaml, js, ...) are not diagrams. `text` is: the issue
 * forms (`render: text`) put the diagram source in a `text` fence.
 */
const DIAGRAM_FENCE_LANGUAGES = new Set(['', 'mermaid', 'mmd', 'text']);

/** Labels for every diagram type found in the fenced code blocks of `text`. */
export function detectLabels(config: TriageConfig, text: string | null | undefined): string[] {
  // Mermaid normalises line endings before reading front matter, so do the same.
  const normalised = (text ?? '').replaceAll(/\r\n?/g, '\n');
  const blocks = [...normalised.matchAll(/```([^\n]*)\n([\S\s]*?)```/g)]
    .filter((m) => DIAGRAM_FENCE_LANGUAGES.has((m[1] ?? '').trim().toLowerCase()))
    .map((m) => m[2] ?? '');
  const labels = new Set<string>();
  for (const block of blocks) {
    const line = firstStatement(block);
    for (const { label, keywords } of Object.values(config.diagrams)) {
      // A keyword may carry a version suffix (block-beta, stateDiagram-v2) but must end there.
      const starts = (k: string) =>
        new RegExp(`^\\s*${escapeRegExp(k)}(-beta|-v2)?(?![\\w-])`).test(line);
      if (keywords.some(starts)) labels.add(label);
    }
  }
  return [...labels];
}

const gh = (args: readonly string[], input?: string) =>
  execFileSync('gh', ['api', ...args], { encoding: 'utf8', input });

function check(): number {
  const { unlabelled, stale } = findMismatches(loadConfig(), diagramPackages());
  for (const id of unlabelled)
    process.stderr.write(
      `No issue label for packages/diagram-${id}. Add it to .github/triage-labels.json.\n`
    );
  for (const key of stale)
    process.stderr.write(
      `"${key}" in .github/triage-labels.json names no package under packages/diagram-*.\n`
    );
  return unlabelled.length + stale.length > 0 ? 1 : 0;
}

function sync(repo: string): void {
  const pages = JSON.parse(gh([`repos/${repo}/labels`, '--paginate', '--slurp'])) as {
    name: string;
  }[][];
  const existing = new Set(pages.flat().map((l) => l.name));
  for (const { label } of Object.values(loadConfig().diagrams)) {
    if (existing.has(label)) continue;
    gh([
      '-X',
      'POST',
      `repos/${repo}/labels`,
      '-f',
      `name=${label}`,
      '-f',
      `color=${LABEL_COLOUR}`,
    ]);
    existing.add(label);
    process.stdout.write(`created: ${label}\n`);
  }
}

function labelIssue(repo: string, issue: string): void {
  const { body } = JSON.parse(gh([`repos/${repo}/issues/${issue}`])) as { body: string | null };
  // Everything else about the issue is left to the triage skill, so it is always queued.
  const labels = [...detectLabels(loadConfig(), body), QUEUE_LABEL];
  gh(
    ['-X', 'POST', `repos/${repo}/issues/${issue}/labels`, '--input', '-'],
    JSON.stringify({ labels })
  );
  process.stdout.write(`${labels.join('\n')}\n`);
}

if (import.meta.filename === process.argv[1]) {
  const [command, argument] = process.argv.slice(2);
  const repo = process.env.REPO ?? '';
  if (command === 'check') process.exitCode = check();
  else if (command === 'sync' && repo) sync(repo);
  else if (command === 'label' && repo && /^\d+$/.test(argument ?? '')) labelIssue(repo, argument!);
  else {
    process.stderr.write(
      'Usage: triage-labels.ts check | sync | label <issue number> (REPO set)\n'
    );
    process.exitCode = 1;
  }
}
