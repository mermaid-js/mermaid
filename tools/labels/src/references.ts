/**
 * The labels that workflows, issue forms and docs name (D954). A spec fails when one of them is
 * not in `.github/labels.yml`, so no workflow waits for a label that does not exist (as
 * `visual: full` did).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { ROOT } from './labels.ts';

/** Files outside `.github` that name labels: the label scripts and the docs about labels. */
const NAMED_FILES = [
  'AGENTS.md',
  'docs/agents/issue-tracker.md',
  'packages/docs/community/issues-and-labels.md',
  'packages/docs/community/testing.md',
  'packages/docs/community/contributing.md',
];

const QUOTED = String.raw`'([^'\n]+)'|"([^"\n]+)"|([^\s'"]+)`;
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

/** The `labels:` of an issue form. */
export const formLabels = (text: string): string[] =>
  ((parse(text) as { labels?: string[] } | null)?.labels ?? []).map(String);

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
  for (const path of yamlFiles(root, '.github/workflows'))
    refs.set(path, labelReferences(read(path), families));
  for (const path of yamlFiles(root, '.github/ISSUE_TEMPLATE'))
    if (!path.endsWith('/config.yml')) refs.set(path, formLabels(read(path)));
  const scripts = readdirSync(join(root, 'tools/labels/src'))
    // This file's comments show the patterns, not labels.
    .filter(
      (name) => name.endsWith('.ts') && !name.endsWith('.spec.ts') && name !== 'references.ts'
    )
    .map((name) => `tools/labels/src/${name}`);
  for (const path of scripts) refs.set(path, labelReferences(read(path), families));
  for (const path of NAMED_FILES) refs.set(path, labelReferences(read(path), families, true));
  return refs;
}
