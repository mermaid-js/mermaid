/**
 * Label ranges over the corpus (D944): every `e2e/diagrams/**\/*.mmd` is parsed, and every AST
 * node's `labelRange` is a span the user can retype in place. It lies inside the node's own
 * range, has no blanks at either end, and is not wrapped in a pair of double quotes or
 * backticks. `labelRangeOf` gives the same range for a later mention's id (`n:A@2`), and a
 * label for a first mention's (`n:A`), which takes the last mention's label.
 *
 * Every type with a corpus also has at least one label in it, unless {@link NO_LABELS} lists it
 * with the reason: a type whose parser sets no `labelRange` anywhere would fail here.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { beforeAll, describe, expect, it } from 'vitest';
import { createLanguageService } from './index.ts';
import { contextOf } from './snapshot.ts';
import { UNLISTED_FACETS } from './testing/unlisted-facets.ts';

const REPO = join(import.meta.dirname, '..', '..', '..');
const CORPUS = join(REPO, 'e2e', 'diagrams');

/** Corpus folders whose diagrams draw no label the user writes, and why. */
const NO_LABELS: Record<string, string> = {
  git: 'commit ids and branch names are names that cherry-pick, parent, checkout and merge refer to; tags have no AST id of their own',
  info: 'draws only the Mermaid version',
  sankey: 'a node draws its name, and every row that names it refers to it; links draw no text',
  zenuml: 'no language facet yet, so the service builds no AST for it',
};

const corpus = (readdirSync(CORPUS, { recursive: true }) as string[])
  .filter((f) => f.endsWith('.mmd'))
  .sort()
  .map((f) => join(CORPUS, f));
const byType = new Map<string, string[]>();
for (const f of corpus) {
  const type = relative(CORPUS, f).split(/[/\\]/)[0]!;
  byType.set(type, [...(byType.get(type) ?? []), f]);
}

const service = createLanguageService({ facets: UNLISTED_FACETS });
beforeAll(() => service.preload());

/** What is wrong with each label of the AST below `root`, and how many labels it has. */
function check(text: string, root: AstNode | undefined, rangeOf: (id: string) => unknown) {
  const problems: string[] = [];
  let count = 0;
  const walk = (node: AstNode) => {
    const label = node.labelRange;
    if (label) {
      count++;
      const written = text.slice(label.start, label.end);
      const where = `${node.id} ${JSON.stringify(written)}`;
      if (label.start > label.end) problems.push(`${where}: starts after it ends`);
      if (label.start < node.range.start || label.end > node.range.end)
        problems.push(`${where}: outside its node`);
      if (written !== written.trim()) problems.push(`${where}: blanks at an end`);
      if (/^(".*"|`.*`)$/su.test(written)) problems.push(`${where}: quoted`);
      // A first mention gets the last mention's label: check those ids give one at all.
      if (/@\d+$/u.test(node.id)) expect(rangeOf(node.id), where).toEqual(label);
      else expect(rangeOf(node.id), where).toBeDefined();
    }
    for (const c of node.children ?? []) walk(c);
  };
  if (root) walk(root);
  return { problems, count };
}

describe('label ranges over the corpus (D944)', () => {
  for (const [type, files] of byType) {
    it(type, () => {
      const problems: string[] = [];
      let count = 0;
      for (const f of files) {
        const doc = service.update(`file:///${relative(CORPUS, f)}`, readFileSync(f, 'utf8'));
        const found = check(doc.text, contextOf(doc).result?.ast, (id) => doc.labelRangeOf(id));
        count += found.count;
        problems.push(...found.problems.map((p) => `${relative(CORPUS, f)}: ${p}`));
        service.close(doc.uri);
      }
      expect(problems).toEqual([]);
      if (type in NO_LABELS) expect(count, NO_LABELS[type]).toBe(0);
      else expect(count, `no labelRange in any ${type} fixture`).toBeGreaterThan(0);
    });
  }
});
