/**
 * What venn's language-service symbols spec (`service-symbols.spec.ts`) reads of v12, for the
 * capture (`symbols-capture.ts`, D863): v12's snapshot of each source, and the sorted id lists
 * (`ids`) of each text a rename writes. The spec's checks are here, run by the spec against the
 * capture and by the capture command against the live v12, which records the renamed texts they
 * read back.
 *
 * Checked against the mermaid v12 DB over the venn gate corpus (language.md step 8, D99 suite
 * 2, R-LANG-1, D418, #498), on every source v12 accepts and whose model v13 reads as v12 does
 * (the listed parity divergences are left out):
 * - every v12 set resolves, from each of its occurrences (`set`, `union`, `text`, `style`), to
 *   one definition, the id of its first `set` statement, and references from any occurrence
 *   give the same list, all of them; an id no `set` declares has no definition;
 * - every v12 text node id resolves to its first `text` statement the same way;
 * - a one-id `style` target is a set when v12 has a set of that id, else a text node when v12
 *   has one, else a set (v12's renderer looks the target up in that order);
 * - each `set` or `union` followed by indented `text` lines folds over exactly those lines, and
 *   v12 gives each of them that statement's sets;
 * - renaming a set to a fresh id, and a text node to a fresh id that must be quoted, v12 reads
 *   the new text with that id changed and nothing else; renaming a set to another set's id is
 *   refused.
 *
 * The empty id `set ""` is left out: an occurrence with no text has nothing to point at.
 */
import type { VennStatementNode } from '@mermaid-js/diagram-venn/testing';
import { parseVenn } from '@mermaid-js/diagram-venn/language';
import type { Range, SymbolOccurrence } from '@mermaid-js/core/parser-kit';
import { createLanguageService } from '@mermaid-js/language-service';
import type { DocumentSnapshot } from '@mermaid-js/language-service';
import { jsonDigest } from '../symbols-capture.ts';
import type { SymbolsCapture, SymbolsV12 } from '../symbols-capture.ts';
import type { CorpusItem } from '../types.ts';
import { vennGateCorpus } from './corpus.ts';
import { VENN_V12_TYPES, vennV12Snapshot } from './v12.ts';
import type { VennSnapshot } from './v12.ts';
import { parseVennForParity, vennV13Snapshot } from './v13.ts';
import { applyEdits, rangeInside, rangeKey } from '../text-edits.ts';

const FRESH = 'renamedZq7';
const FRESH_QUOTED = 'renamed Zq7';

/**
 * The text a symbol occurrence names: its range, or inside its quotes. None for the empty id
 * (`set ""`, which v12 takes): the service has no text to put a cursor on (GAPS #498).
 */
function inner(text: string, s: SymbolOccurrence): Range | undefined {
  const { start, end } = s.range;
  if (s.name === '') return undefined;
  if (text.slice(start, end) === s.name) return s.range;
  if (text.charAt(start) === '"' && text.slice(start + 1, end - 1) === s.name)
    return { start: start + 1, end: end - 1 };
  return undefined;
}

/** `snap` with every id list sorted, the title left out (parity compares it). */
function ids(snap: VennSnapshot): unknown {
  return {
    subsets: snap.subsets.map(([sets, size, label]) => [[...sets].sort(), size, label]),
    textNodes: snap.textNodes.map(([sets, id, label]) => [[...sets].sort(), id, label]),
    styles: snap.styles.map(([targets, props]) => [[...targets].sort(), props]),
  };
}

/** `snap` with set `from` renamed `to`. */
function renameSet(snap: VennSnapshot, from: string, to: string): VennSnapshot {
  const map = (list: readonly string[]) => list.map((n) => (n === from ? to : n));
  return {
    ...snap,
    subsets: snap.subsets.map(([sets, size, label]) => [map(sets), size, label]),
    textNodes: snap.textNodes.map(([sets, id, label]) => [map(sets), id, label]),
    styles: snap.styles.map(([targets, props]) =>
      // A one-id target names the set first; a text node of that id keeps it otherwise.
      [targets.length === 1 || targets.includes(from) ? map(targets) : targets, props]
    ),
  };
}

/** `snap` with text node `from` renamed `to` (and the one-id styles that name it). */
function renameText(snap: VennSnapshot, sets: Set<string>, from: string, to: string): VennSnapshot {
  return {
    ...snap,
    textNodes: snap.textNodes.map(([s, id, label]) => [s, id === from ? to : id, label]),
    styles: snap.styles.map(([targets, props]) => [
      targets.length === 1 && targets[0] === from && !sets.has(from) ? [to] : targets,
      props,
    ]),
  };
}

export interface VennSymbolsResult {
  problems: string[];
  n: {
    checked: number;
    sets: number;
    undeclared: number;
    texts: number;
    styles: number;
    folds: number;
  };
  r: { sets: number; texts: number; clashes: number };
}

/** One checked source: what the checks read of it, and where they report. */
interface Source {
  item: CorpusItem;
  doc: DocumentSnapshot;
  snap: VennSnapshot;
  parsed: ReturnType<typeof parseVenn>;
  nodes: VennStatementNode[];
  setNames: Set<string>;
  textIds: Set<string>;
  out: VennSymbolsResult;
  fail: (what: string) => void;
}

/** The occurrences of a symbol the service keeps, where a cursor can go. */
const kept = (s: Source, kind: string, name: string): Range[] =>
  s.parsed.symbols
    .filter((x) => x.kind === kind && x.name === name)
    .map((x) => inner(s.doc.text, x))
    .filter((x): x is Range => x !== undefined);

/** Every occurrence of a symbol. */
const all = (s: Source, kind: string, name: string): number =>
  s.parsed.symbols.filter((x) => x.kind === kind && x.name === name).length;

/** One definition and one reference list per symbol, from every occurrence. */
function resolves(s: Source, kind: string, name: string, def: Range | undefined): boolean {
  const { doc, fail } = s;
  const at = kept(s, kind, name);
  if (at.length === 0) return false;
  for (const o of at) {
    const d = doc.definition(o.start);
    if (rangeKey(d) !== rangeKey(def))
      fail(`${kind} ${name}: definition ${rangeKey(d)}, want ${rangeKey(def)}`);
  }
  const lists = new Set(at.map((o) => doc.references(o.start).map(rangeKey).join(' ')));
  if (lists.size !== 1) fail(`${kind} ${name}: references differ by occurrence`);
  const refs = doc.references(at[0]!.start);
  if (refs.length !== at.length) fail(`${kind} ${name}: ${refs.length} of ${at.length}`);
  return true;
}

/** The definition of the first `set` or `text` statement of `name`. */
function firstDef(s: Source, type: 'Set' | 'Text', name: string): Range | undefined {
  for (const x of s.nodes) {
    if (x.type === 'Set' && type === 'Set' && x.name.name === name)
      return inner(s.doc.text, { ...x.name, kind: 'set', role: 'def' });
    if (x.type === 'Text' && type === 'Text' && x.name.name === name)
      return inner(s.doc.text, { ...x.name, kind: 'text', role: 'def' });
  }
  return undefined;
}

/** Sets, undeclared sets, text nodes and one-id style targets. */
function checkNames(s: Source): void {
  const { snap, setNames, textIds, out } = s;
  const { n } = out;
  for (const name of setNames) if (resolves(s, 'set', name, firstDef(s, 'Set', name))) n.sets++;
  const named = new Set([
    ...snap.textNodes.flatMap(([x]) => x),
    ...snap.styles.flatMap(([t]) => (t.length > 1 ? t : [])),
  ]);
  for (const name of named)
    if (!setNames.has(name) && resolves(s, 'set', name, undefined)) n.undeclared++;
  for (const name of textIds) if (resolves(s, 'text', name, firstDef(s, 'Text', name))) n.texts++;
  for (const node of s.nodes)
    if (node.type === 'Style' && node.targets.length === 1) checkStyleTarget(s, node.targets[0]!);
}

/** A one-id style target: a set first, then a text node. */
function checkStyleTarget(s: Source, t: { name: string; range: Range }): void {
  const want = !s.setNames.has(t.name) && s.textIds.has(t.name) ? 'text' : 'set';
  const x = s.parsed.symbols.find((y) => y.range.start === t.range.start);
  if (x?.kind !== want) s.fail(`style ${t.name}: a ${x?.kind} reference, want ${want}`);
  else s.out.n.styles++;
}

/** Folding: a `set` or `union` with its indented `text` lines; v12 gives them its sets. */
function checkFolds(s: Source): void {
  const { nodes } = s;
  const folds = s.doc.foldingRanges();
  let subset = -1;
  let textNode = -1;
  nodes.forEach((node, k) => {
    if (node.type === 'Text') textNode++;
    if (node.type !== 'Set' && node.type !== 'Union') return;
    subset++;
    const last = indentedTextsEnd(nodes, k);
    checkTextSets(s, subset, textNode + 1, last - k);
    checkFold(s, folds, k, last);
  });
}

/** The index of the last indented `text` statement right after statement `k` (`k` if none). */
function indentedTextsEnd(nodes: readonly VennStatementNode[], k: number): number {
  let last = k;
  while (nodes[last + 1]?.type === 'Text' && (nodes[last + 1] as { indented: boolean }).indented)
    last++;
  return last;
}

/** v12 gives each of the `count` text nodes from `first` the sets of subset `subset`. */
function checkTextSets(s: Source, subset: number, first: number, count: number): void {
  const { snap } = s;
  for (let t = first; t < first + count; t++) {
    const v = snap.textNodes[t]?.[0];
    if (JSON.stringify(v) !== JSON.stringify(snap.subsets[subset]?.[0]))
      s.fail(`text ${snap.textNodes[t]?.[1]}: v12 sets ${JSON.stringify(v)}`);
  }
}

/** Statement `k` folds over its texts through `last`, and nothing after them. */
function checkFold(s: Source, folds: readonly { range: Range }[], k: number, last: number): void {
  const { nodes, fail } = s;
  const node = nodes[k]!;
  const lineOf = (o: number) => s.doc.text.slice(0, o).split(/\r\n?|\n/).length;
  if (last === k || lineOf(nodes[last]!.range.end) === lineOf(node.range.start)) return;
  s.out.n.folds++;
  const f = folds.find((x) => x.range.start === node.range.start);
  if (!f) return fail(`${node.id} has no fold`);
  for (let j = k + 1; j <= last; j++)
    if (!rangeInside(nodes[j]!.range, f.range))
      fail(`${node.id}: ${nodes[j]!.id} outside its fold`);
  const next = nodes[last + 1];
  if (next && next.range.start < f.range.end) fail(`${node.id}: its fold holds ${next.id}`);
}

/** v12's read-back digest of the text `edits` make of the source. */
type ReadBack = (edits: readonly { range: Range; newText: string }[]) => Promise<unknown>;

/** Rename, read back by v12: a set to a fresh id, a text node to one that must be quoted. */
async function checkRenames(s: Source, v12: SymbolsV12<VennSnapshot, unknown>): Promise<void> {
  const readBack: ReadBack = (edits) =>
    v12.readBack(s.item, applyEdits(s.doc.text, edits), jsonDigest);
  for (const name of s.setNames) await checkSetRename(s, name, readBack);
  for (const name of s.textIds) await checkTextRename(s, name, readBack);
}

/** The occurrence a rename of `name` starts at, when the service keeps every occurrence. */
function renameStart(s: Source, kind: 'set' | 'text', name: string): number | undefined {
  const at = kept(s, kind, name);
  return at.length === 0 || at.length !== all(s, kind, name) ? undefined : at[0]!.start;
}

/** A set renamed to a fresh id, read back by v12; renamed to another set's id, refused. */
async function checkSetRename(s: Source, name: string, readBack: ReadBack): Promise<void> {
  const { doc, snap, setNames, out, fail } = s;
  const start = renameStart(s, 'set', name);
  if (start === undefined) return;
  const renamed = doc.rename(start, FRESH);
  if ('refused' in renamed) return fail(`set ${name}: rename refused: ${renamed.refused}`);
  const got = await readBack(renamed.edits);
  if (got !== jsonDigest(ids(renameSet(snap, name, FRESH))))
    fail(`set ${name}: the rename changes more than the id`);
  else out.r.sets++;
  const other = [...setNames].find((x) => x !== name);
  if (other === undefined) return;
  const clash = doc.rename(start, other);
  if (!('refused' in clash)) fail(`set ${name}: renamed to the existing ${other}`);
  else out.r.clashes++;
}

/** A text node renamed to a fresh id that must be quoted, read back by v12. */
async function checkTextRename(s: Source, name: string, readBack: ReadBack): Promise<void> {
  const start = renameStart(s, 'text', name);
  if (start === undefined) return;
  const renamed = s.doc.rename(start, FRESH_QUOTED);
  if ('refused' in renamed) return s.fail(`text ${name}: rename refused: ${renamed.refused}`);
  const got = await readBack(renamed.edits);
  if (got !== jsonDigest(ids(renameText(s.snap, s.setNames, name, FRESH_QUOTED))))
    s.fail(`text ${name}: the rename changes more than the id`);
  else s.out.r.texts++;
}

/** Whether v13 reads `source` as v12 read it into `snap`, as far as `ids` sees. */
function readsAsV12(source: string, snap: VennSnapshot): boolean {
  try {
    return (
      JSON.stringify(ids(vennV13Snapshot(parseVennForParity(source)))) === JSON.stringify(ids(snap))
    );
  } catch {
    return false;
  }
}

/** The checks, with v12's answers from `v12`. */
export async function checkVennSymbols(
  v12: SymbolsV12<VennSnapshot, unknown>
): Promise<VennSymbolsResult> {
  const service = createLanguageService();
  await service.preload({ types: ['venn'] });
  const out: VennSymbolsResult = {
    problems: [],
    n: { checked: 0, sets: 0, undeclared: 0, texts: 0, styles: 0, folds: 0 },
    r: { sets: 0, texts: 0, clashes: 0 },
  };
  for (const item of await vennGateCorpus()) {
    const snap = (await v12.read(item))?.model;
    if (!snap || !readsAsV12(item.source, snap)) continue;
    const doc: DocumentSnapshot = service.update(`corpus:///${item.id}`, item.source);
    if (doc.facet?.id !== 'venn') continue;
    out.n.checked++;
    const parsed = parseVenn(doc.text, { keepTokens: true });
    const s: Source = {
      item,
      doc,
      snap,
      parsed,
      nodes: parsed.ast.children,
      setNames: new Set(snap.subsets.filter(([x]) => x.length === 1).map(([x]) => x[0]!)),
      textIds: new Set(snap.textNodes.map(([, id]) => id)),
      out,
      fail: (what) => {
        out.problems.push(`${item.id}: ${what}`);
      },
    };
    checkNames(s);
    checkFolds(s);
    await checkRenames(s, v12);
  }
  return out;
}

export const symbolsCapture: SymbolsCapture<VennSnapshot, unknown> = {
  types: VENN_V12_TYPES,
  read: vennV12Snapshot,
  readBack: (db) => ids(vennV12Snapshot(db)),
  check: checkVennSymbols,
};
