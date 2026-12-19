/**
 * The labels that workflows, issue forms and docs name (D954). A spec fails when one of them is
 * not in `.github/labels.yml`, so no workflow waits for a label that does not exist (as
 * `visual: full` did).
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { ROOT } from './labels.ts';

/** Files outside `.github` that name labels, besides the label scripts and the committed skills. */
const NAMED_FILES = [
  'AGENTS.md',
  'docs/agents/issue-tracker.md',
  'packages/docs/community/issues-and-labels.md',
  'packages/docs/community/testing.md',
  'packages/docs/community/contributing.md',
];

// A bare name ends at a space, a quote, a backtick or closing punctuation.
const QUOTED = String.raw`'([^'\n]+)'|"([^"\n]+)"|([^\s'"\x60),.;]+)`;
/** `--label x`, `--add-label 'x'`, `--remove-label "x"`, `gh label create x`. */
const CLI_LABEL = new RegExp(
  String.raw`(?:--(?:add-|remove-)?label[= ]|gh label create )(?:${QUOTED})`,
  'g'
);
/** `labels: ['a', 'b']` in a script. */
const LABEL_ARRAY = /labels:\s*\[([^\]]*)]/g;
const STRING = /'([^'\n]+)'|"([^"\n]+)"/g;

const first = (match: RegExpMatchArray): string => match.slice(1).find(Boolean) ?? '';

/**
 * Label names in a workflow, script or doc: what a `gh` flag or a `labels: [...]` array names,
 * and every quoted `<family>: <value>` of a known family. In Markdown (`backticks`) one in
 * backticks counts too; in a workflow it would be a key such as `needs: build`.
 */
export function labelReferences(
  text: string,
  families: readonly string[],
  backticks = false
): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(CLI_LABEL)) found.add(first(match));
  for (const [, items = ''] of text.matchAll(LABEL_ARRAY))
    for (const match of items.matchAll(STRING)) found.add(first(match));
  const quote = backticks ? '[\'"`]' : '[\'"]';
  const family = new RegExp(`${quote}((?:${families.join('|')}): [\\w -]+)${quote}`, 'g');
  for (const [, name = ''] of text.matchAll(family)) found.add(name);
  // Shell variables and placeholders (`--add-label "..."`) are not names.
  return [...found].filter((name) => !/^\$|^\.\.\.$|[<>]/.test(name));
}

/**
 * A workflow's `LABEL: "${{ vars.LABELS_LIVE == 'true' && '<new>' || '<old>' }}"`: the label it uses
 * before and after the migration (D954). The old name must be renamed to the new one.
 */
const LIVE_SWITCH =
  /^\s*LABEL: "\$\{\{ vars\.LABELS_LIVE == 'true' && '([^']+)' \|\| '([^']+)' \}\}"/gm;

export const liveSwitches = (text: string): { live: string; before: string }[] =>
  [...text.matchAll(LIVE_SWITCH)].map(([, live = '', before = '']) => ({ live, before }));

export const workflowTexts = (root = ROOT): { path: string; text: string }[] =>
  yamlFiles(root, '.github/workflows').map((path) => ({
    path,
    text: readFileSync(join(root, path), 'utf8'),
  }));

/** The `labels:` of an issue form. */
export const formLabels = (text: string): string[] =>
  ((parse(text) as { labels?: string[] } | null)?.labels ?? []).map(String);

/** The committed skills: local, untracked ones are not the repository's to check. */
const skillFiles = (root: string): string[] =>
  execFileSync('git', ['ls-files', '.agents/skills/**/*.md', '.claude/skills/**/*.md'], {
    cwd: root,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean);

const yamlFiles = (root: string, dir: string): string[] =>
  readdirSync(join(root, dir))
    .filter((name) => /\.ya?ml$/.test(name))
    .map((name) => `${dir}/${name}`);

/** Every label name each file names, by repository path. */
export function referencedLabels(
  families: readonly string[],
  root = ROOT
): ReadonlyMap<string, readonly string[]> {
  const read = (path: string) => readFileSync(join(root, path), 'utf8');
  const refs = new Map<string, readonly string[]>();
  for (const { path, text } of workflowTexts(root)) refs.set(path, labelReferences(text, families));
  for (const path of yamlFiles(root, '.github/ISSUE_TEMPLATE'))
    if (!path.endsWith('/config.yml')) refs.set(path, formLabels(read(path)));
  const scripts = readdirSync(join(root, 'tools/labels/src'))
    // This file's comments show the patterns, not labels.
    .filter(
      (name) => name.endsWith('.ts') && !name.endsWith('.spec.ts') && name !== 'references.ts'
    )
    .map((name) => `tools/labels/src/${name}`);
  for (const path of scripts) refs.set(path, labelReferences(read(path), families));
  for (const path of [...NAMED_FILES, ...skillFiles(root)])
    refs.set(path, labelReferences(read(path), families, true));
  return refs;
}
