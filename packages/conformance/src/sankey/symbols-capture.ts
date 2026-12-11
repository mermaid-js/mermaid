/**
 * What sankey's language-service symbols spec (`service-symbols.spec.ts`) reads of v12, for the
 * capture (`symbols-capture.ts`, D863): v12's graph of each source and of each text a rename
 * writes. The spec's checks are here, run by the spec against the capture and by the capture
 * command against the live v12, which records the renamed texts they read back.
 *
 * Checked against the mermaid v12 DB over the sankey gate corpus (language.md step 8, D99
 * suite 2, R-LANG-1, #504; every source v12 accepts and v13 reads without an error):
 * - names (D398): the service's `node` names are v12's nodes; every occurrence it keeps of a
 *   name has the first as its definition and the same references, as many as the fields of
 *   v12's links that name it (all of them, but those the service drops: a name v12 read from
 *   other text than the source holds, as a CRLF or a directive inside it);
 * - rename: each node renamed to a plain name, and to one that needs quotes and doubling
 *   (`a, "b"`), reads back in v12 as the same graph with only that name changed; the rename
 *   of a name with a dropped occurrence is refused (among them, every name on a line v12 may
 *   rewrite: `style,b,1 :#f;`, whose last `;` v12 drops only while the line holds `style`);
 * - folding: the body folds from `sankey` over every row v12 read.
 */
import { sankeyLanguage, SankeyTokenKind, sankeyTokens } from '@mermaid-js/diagram-sankey/language';
import type { SymbolOccurrence } from '@mermaid-js/core/parser-kit';
import { createLanguageService } from '@mermaid-js/language-service';
import type { DocumentSnapshot } from '@mermaid-js/language-service';
import { jsonDigest } from '../symbols-capture.ts';
import type { SymbolsCapture, SymbolsV12 } from '../symbols-capture.ts';
import { inputHash } from '../divergences.ts';
import type { CorpusItem } from '../types.ts';
import { sankeyGateCorpus } from './corpus.ts';
import { sankeyV12Snapshot } from './v12.ts';
import type { SankeySnapshot } from './v12.ts';
import { applyEdits, rangeKey } from '../text-edits.ts';

const PLAIN = 'renamedZq7';
const QUOTED = 'renamed, "Zq7"';

/** v12's graph with `from` named `to`. */
function renamed(graph: SankeySnapshot, from: string, to: string): string {
  const name = (n: string) => (n === from ? to : n);
  return JSON.stringify({
    nodes: graph.nodes.map((n) => ({ id: name(n.id) })),
    links: graph.links.map((l) => ({ ...l, source: name(l.source), target: name(l.target) })),
  });
}

/** How many fields of v12's links name each node. */
function fieldCounts(graph: SankeySnapshot): Map<string, number> {
  const out = new Map<string, number>();
  for (const l of graph.links)
    for (const n of [l.source, l.target]) out.set(n, (out.get(n) ?? 0) + 1);
  return out;
}

/** The first occurrence of each name the service keeps, by name. */
function firstOccurrences(doc: DocumentSnapshot, names: readonly string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const name of names) {
    const s = doc.facet && parsedSymbols(doc).find((x) => x.name === name);
    if (s && 'range' in doc.prepareRename(s.range.start + 1)) out.set(name, s.range.start + 1);
  }
  return out;
}

const parsedSymbols = (doc: DocumentSnapshot) =>
  sankeyLanguage.parse(doc.text, { keepTokens: true }).symbols;

/** What the checks found, and how much they checked. */
export interface SankeySymbolsResult {
  problems: string[];
  checked: number;
  names: number;
  repeated: number;
  dropped: number;
  renames: number;
  refusals: number;
  folds: number;
}

/** One checked source: what the checks read of it, and where they report. */
interface Source {
  item: CorpusItem;
  doc: DocumentSnapshot;
  graph: SankeySnapshot;
  n: SankeySymbolsResult;
  fail: (what: string) => void;
}

/**
 * `name`, its first kept occurrence at `at`, renamed to a plain name and to one that needs
 * quotes: v12 reads the same graph with only that name changed. With an occurrence dropped
 * (`kept` of `written`), the rename is refused.
 */
async function checkRenames(
  s: Source,
  v12: SymbolsV12<SankeySnapshot>,
  name: string,
  at: number,
  kept: number,
  written: number
): Promise<void> {
  for (const to of [PLAIN, QUOTED]) {
    const result = s.doc.rename(at, to);
    if ('refused' in result) {
      if (kept === written) s.fail(`${name} -> ${to}: refused: ${result.refused}`);
      else s.n.refusals++;
      continue;
    }
    if (kept !== written) s.fail(`${name} -> ${to}: renamed with a dropped occurrence`);
    s.n.renames++;
    const back = await v12.readBack(s.item, applyEdits(s.item.source, result.edits), jsonDigest);
    if (!back) s.fail(`${name} -> ${to}: v12 rejects the renamed text`);
    else if (back !== inputHash(renamed(s.graph, name, to)))
      s.fail(`${name} -> ${to}: v12 reads another graph`);
  }
}

/** The body folds from `sankey` when a name is on a later line, over every name. */
function checkFold(s: Source, symbols: readonly SymbolOccurrence[]): void {
  const header = sankeyTokens(s.item.source).find((t) => t.kind === SankeyTokenKind.Sankey);
  const last = symbols.reduce((end, x) => Math.max(end, x.range.end), 0);
  if (!header || !/[\r\n]/.test(s.item.source.slice(header.range.start, last))) return;
  s.n.folds++;
  const fold = s.doc.foldingRanges().find((f) => f.kind === 'sankey');
  if (fold?.range.start !== header.range.start) s.fail('no body fold at `sankey`');
  else if (fold.range.end < last) s.fail('the body fold ends before the last name');
}

/** The checks, with v12's answers from `v12`. */
export async function checkSankeySymbols(
  v12: SymbolsV12<SankeySnapshot>
): Promise<SankeySymbolsResult> {
  const service = createLanguageService();
  await service.preload({ types: ['sankey'] });
  const n: SankeySymbolsResult = {
    problems: [],
    checked: 0,
    names: 0,
    repeated: 0,
    dropped: 0,
    renames: 0,
    refusals: 0,
    folds: 0,
  };
  for (const item of await sankeyGateCorpus()) {
    const s = await source(service, item, v12, n);
    if (s) await checkSource(s, v12);
  }
  return n;
}

/** `item` as a checked source, or undefined where the checks leave it out. */
async function source(
  service: ReturnType<typeof createLanguageService>,
  item: CorpusItem,
  v12: SymbolsV12<SankeySnapshot>,
  n: SankeySymbolsResult
): Promise<Source | undefined> {
  const graph = (await v12.read(item))?.model;
  if (!graph) return undefined;
  const doc = service.update(`corpus:///${item.id}`, item.source);
  if (doc.facet?.id !== 'sankey') return undefined;
  if (doc.diagnostics().some((d) => d.severity === 'error')) return undefined;
  n.checked++;
  return {
    item,
    doc,
    graph,
    n,
    fail: (what) => {
      n.problems.push(`${item.id}: ${what}`);
    },
  };
}

async function checkSource(s: Source, v12: SymbolsV12<SankeySnapshot>): Promise<void> {
  const { doc, graph } = s;
  const counts = fieldCounts(graph);
  const symbols = parsedSymbols(doc);
  const v12Names = graph.nodes.map((x) => x.id);
  const ours = [...new Set(symbols.map((x) => x.name))];
  if (JSON.stringify(ours) !== JSON.stringify(v12Names)) s.fail('names differ from v12 nodes');
  const firsts = firstOccurrences(doc, v12Names);
  for (const name of v12Names) {
    s.n.names++;
    const mine = symbols.filter((x) => x.name === name);
    if (mine.length !== counts.get(name)) s.fail(`${name}: ${mine.length} occurrences`);
    if (mine.length > 1) s.n.repeated++;
    const at = firsts.get(name);
    if (at === undefined) s.n.dropped++;
    else await checkName(s, v12, name, at, mine);
  }
  checkFold(s, symbols);
}

/** Every kept occurrence of `name` resolves as its first, `at`; then its renames. */
async function checkName(
  s: Source,
  v12: SymbolsV12<SankeySnapshot>,
  name: string,
  at: number,
  mine: readonly SymbolOccurrence[]
): Promise<void> {
  const { doc } = s;
  const refs = doc.references(at, true).map(rangeKey).join(' ');
  const def = doc.definition(at);
  for (const x of mine) {
    const there = x.range.start + 1;
    if (!('range' in doc.prepareRename(there))) continue;
    if (def && rangeKey(doc.definition(there) ?? def) !== rangeKey(def))
      s.fail(`${name}: definition`);
    if (doc.references(there, true).map(rangeKey).join(' ') !== refs) s.fail(`${name}: references`);
  }
  await checkRenames(s, v12, name, at, refs.split(' ').length, mine.length);
}

export const symbolsCapture: SymbolsCapture<SankeySnapshot> = {
  types: ['sankey'],
  read: sankeyV12Snapshot,
  check: checkSankeySymbols,
};
