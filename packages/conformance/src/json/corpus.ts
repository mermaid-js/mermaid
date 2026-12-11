/**
 * The JSON diagram corpus (spec #1519): the e2e fixtures and the documents beside the grammar
 * file, each also with CRLF line breaks. v12 has no JSON diagram, so there are no harvested
 * strings.
 */
import { join } from 'node:path';
import { corpusFromDir, REPO_ROOT } from '../corpus.ts';
import type { CorpusItem } from '../types.ts';

/** The fixture folders, with the id prefix of each. */
const DIRS: readonly [dir: string, prefix: string][] = [
  ['e2e/diagrams/json', 'e2e'],
  ['packages/diagram-json/grammar', 'grammar'],
];

export async function jsonCorpus(): Promise<CorpusItem[]> {
  const items: CorpusItem[] = [];
  for (const [dir, prefix] of DIRS) {
    for await (const item of corpusFromDir(join(REPO_ROOT, dir), prefix)) items.push(item);
  }
  return [
    ...items,
    ...items.map((item) => ({
      id: `${item.id} (CRLF)`,
      source: item.source.replaceAll('\n', '\r\n'),
    })),
  ];
}
