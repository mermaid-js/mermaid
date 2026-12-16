/**
 * What ishikawa's language-service symbols spec (`service-symbols.spec.ts`) reads of v12, for
 * the capture (`symbols-capture.ts`, D863): digests of v12's snapshot of each source, and of the
 * nodes of each text a rename writes. The spec's checks are here, run by the spec against the
 * capture and by the capture command against the live v12, which records the renamed texts they
 * read back.
 *
 * Checked against the mermaid v12 DB over the ishikawa gate corpus (language.md step 8, D99
 * suite 2, R-LANG-1, D497, #584), on every source v12 accepts and whose model v13 reads as v12
 * does:
 * - every v12 cause (each node under the effect, in pre-order) has exactly one `cause`
 *   occurrence, its text as written; its definition is that occurrence and its references are
 *   that occurrence alone, also when another cause has the same label; the effect is no symbol;
 * - folding per subtree: every v12 cause with a cause under it on a later line has a `cause`
 *   fold starting at it that holds its whole subtree and no cause after it;
 * - renaming a cause to a fresh label, v12 reads the new text with that cause's label changed
 *   and nothing else; a rename to a label with a line break or a leading keyword is refused.
 */
import { parseIshikawa } from '@mermaid-js/diagram-ishikawa/language';
import type { AstNode, Range, SymbolOccurrence } from '@mermaid-js/core/parser-kit';
import { createLanguageService } from '@mermaid-js/language-service';
import type { DocumentSnapshot } from '@mermaid-js/language-service';
import { jsonDigest } from '../symbols-capture.ts';
import type { SymbolsCapture, SymbolsV12 } from '../symbols-capture.ts';
import type { CorpusItem } from '../types.ts';
import { ishikawaGateCorpus } from './corpus.ts';
import { ishikawaV12Snapshot } from './v12.ts';
import type { IshikawaSnapshot } from './v12.ts';
import { ishikawaV13Snapshot } from './v13.ts';
import { applyEdits, rangeInside, rangeKey } from '../text-edits.ts';

const FRESH = 'Renamed cause Zq7';

/** What the checks found, and how much they checked. */
export interface IshikawaSymbolsResult {
  problems: string[];
  n: {
    sources: number;
    causes: number;
    repeats: number;
    folds: number;
    renamed: number;
    refused: number;
  };
}

/** One checked source: what the checks read of it, and where they report. */
interface Source {
  item: CorpusItem;
  doc: DocumentSnapshot;
  parsed: ReturnType<typeof parseIshikawa>;
  /** v12's snapshot, which is v13's for the sources checked. */
  want: IshikawaSnapshot;
  /** The AST's cause lines, v12's nodes after the effect (pre-order is source order). */
  lines: AstNode[];
  /** The `cause` symbols. */
  symbols: SymbolOccurrence[];
  v12: SymbolsV12<string, IshikawaSnapshot['nodes']>;
  n: IshikawaSymbolsResult['n'];
  fail: (what: string) => void;
}

/** The checks, with v12's answers from `v12`. */
export async function checkIshikawaSymbols(
  v12: SymbolsV12<string, IshikawaSnapshot['nodes']>
): Promise<IshikawaSymbolsResult> {
  const service = createLanguageService();
  await service.preload({ types: ['ishikawa'] });
  const problems: string[] = [];
  const n = { sources: 0, causes: 0, repeats: 0, folds: 0, renamed: 0, refused: 0 };
  for (const item of await ishikawaGateCorpus()) {
    const s = await source(service, item, v12, n, problems);
    if (!s) continue;
    checkCauses(s);
    checkFolds(s);
    await checkRenames(s);
  }
  return { problems, n };
}

/** `item` as a checked source, or undefined where the checks leave it out. */
async function source(
  service: ReturnType<typeof createLanguageService>,
  item: CorpusItem,
  v12: SymbolsV12<string, IshikawaSnapshot['nodes']>,
  n: IshikawaSymbolsResult['n'],
  problems: string[]
): Promise<Source | undefined> {
  const text = item.source;
  if (text.includes(FRESH)) return undefined;
  const digest = (await v12.read(item))?.model;
  if (!digest) return undefined;
  const doc = service.update(`corpus:///${item.id}`, text);
  if (doc.facet?.id !== 'ishikawa') return undefined;
  if (doc.diagnostics().some((d) => d.severity === 'error')) return undefined;
  const parsed = parseIshikawa(text);
  // Only where v13 reads the source as v12 does, so v12's snapshot is v13's.
  const want = ishikawaV13Snapshot(parsed.model);
  if (jsonDigest(want) !== digest) return undefined;
  n.sources++;
  const fail = (what: string) => {
    problems.push(`${item.id}: ${what}`);
  };
  const lines = parsed.ast.children.filter((c) => c.type === 'Cause');
  const causes = want.nodes.slice(1).length;
  if (lines.length !== causes) {
    fail(`${lines.length} cause lines, v12 ${causes}`);
    return undefined;
  }
  const symbols = parsed.symbols.filter((x) => x.kind === 'cause');
  if (parsed.symbols.length !== symbols.length) fail('a symbol that is not a cause');
  return { item, doc, parsed, want, lines, symbols, v12, n, fail };
}

/** Each cause line: one occurrence, its own definition and only reference. */
function checkCauses(s: Source): void {
  const { doc, fail } = s;
  const seen = new Map<string, number>();
  s.lines.forEach((line, k) => {
    const mine = s.symbols.filter((x) => rangeInside(x.range, line.range));
    if (mine.length !== 1) return fail(`cause ${k + 1}: ${mine.length} occurrences`);
    const at = mine[0]!.range;
    s.n.causes++;
    if (doc.text.slice(at.start, at.end) !== mine[0]!.name) return;
    const label = mine[0]!.name;
    if ((seen.get(label) ?? 0) > 0) s.n.repeats++;
    seen.set(label, (seen.get(label) ?? 0) + 1);
    checkCauseSymbol(s, label, at);
  });
  const effect = s.parsed.model.effect;
  if (effect && doc.definition(effect.range.start)) fail('the effect has a definition');
}

/** The cause at `at` is its own definition and its only reference. */
function checkCauseSymbol(s: Source, label: string, at: Range): void {
  const { doc, fail } = s;
  const d = doc.definition(at.start);
  if (!d || rangeKey(d) !== rangeKey(at)) fail(`cause ${label}: definition ${rangeKey(d)}`);
  const refs = doc.references(at.start).map(rangeKey);
  if (refs.length !== 1 || refs[0] !== rangeKey(at))
    fail(`cause ${label}: references ${refs.join(' ')}`);
  if (doc.references(at.start, false).length > 0) fail(`cause ${label}: has references`);
}

/** Folds: v12's subtree of cause k runs over the later nodes deeper than it. */
function checkFolds(s: Source): void {
  const { doc, lines, fail } = s;
  const causes = s.want.nodes.slice(1);
  const ranges = doc.foldingRanges().filter((f) => f.kind === 'cause');
  const lineOf = (o: number) => s.item.source.slice(0, o).split(/\r\n?|\n/).length;
  causes.forEach((_, k) => {
    const last = subtreeEnd(causes, k);
    const start = lines[k]!.range;
    if (last === k || lineOf(lines[last]!.range.end) === lineOf(start.start)) return;
    s.n.folds++;
    const f = ranges.find((x) => x.range.start === start.start);
    if (!f) return fail(`cause ${k + 1} has no fold`);
    for (let j = k + 1; j <= last; j++)
      if (!rangeInside(lines[j]!.range, f.range)) fail(`cause ${k + 1}: cause ${j + 1} outside`);
    const next = lines[last + 1];
    if (next && next.range.start < f.range.end) fail(`cause ${k + 1}: fold holds a later cause`);
  });
}

/** The index of the last node of cause `k`'s subtree. */
function subtreeEnd(causes: IshikawaSnapshot['nodes'], k: number): number {
  const depth = causes[k]![0];
  let last = k;
  while (last + 1 < causes.length && causes[last + 1]![0] > depth) last++;
  return last;
}

/** Renames, read back by v12. */
async function checkRenames(s: Source): Promise<void> {
  for (const [k, line] of s.lines.entries()) {
    const o = s.symbols.find((x) => rangeInside(x.range, line.range));
    if (o && s.doc.text.slice(o.range.start, o.range.end) === o.name) await checkRename(s, k, o);
  }
}

/** Cause `k` renamed to a fresh label, read back by v12; to a bad label, refused. */
async function checkRename(s: Source, k: number, o: SymbolOccurrence): Promise<void> {
  const { doc, fail, n } = s;
  const renamed = doc.rename(o.range.start, FRESH);
  if ('refused' in renamed) return fail(`cause ${k + 1}: rename refused: ${renamed.refused}`);
  const after = await s.v12.readBack(s.item, applyEdits(s.item.source, renamed.edits), jsonDigest);
  const expected = s.want.nodes.map(([d, t], j) => [d, j === k + 1 ? FRESH : t]);
  if (!after) fail(`cause ${k + 1}: v12 rejects the renamed text`);
  else if (after !== jsonDigest(expected))
    fail(`cause ${k + 1}: the rename changes more than its label`);
  else n.renamed++;
  for (const bad of ['two\nlines', 'Ishikawa review', 'ishikawa-beta']) {
    if ('refused' in doc.rename(o.range.start, bad)) n.refused++;
    else fail(`cause ${k + 1}: renamed to ${JSON.stringify(bad)}`);
  }
}

export const symbolsCapture: SymbolsCapture<string, IshikawaSnapshot['nodes']> = {
  types: ['ishikawa'],
  // A digest: the checks read the sources v13 reads as v12 does, so they read v13's snapshot.
  read: (db) => jsonDigest(ishikawaV12Snapshot(db)),
  readBack: (db) => ishikawaV12Snapshot(db).nodes,
  check: checkIshikawaSymbols,
};
