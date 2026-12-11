/**
 * What usecase's language-service symbols spec (`service-symbols.spec.ts`) reads of v12, for the
 * capture (`symbols-capture.ts`, D863): digests of v12's snapshot of each source and of each
 * text a rename writes. The spec's checks are here, run by the spec against the capture and
 * by the capture command against the live v12, which records the renamed texts they read back.
 *
 * Checked against the mermaid v12 DB over the usecase corpus and cases (language.md step 8, D99
 * suite 2, R-LANG-1, D477, #568), on every source v12 accepts and whose model v13 reads as v12
 * does:
 * - every v12 actor, use case, system boundary, JSON table and explicit relation id resolves,
 *   from each of its occurrences, to one definition, its first occurrence by offset, and
 *   references from any occurrence give the same list, all of them. A quoted element is named
 *   by its label and a bare mention of its id is the same symbol (D191, #563);
 * - every definition the service gives is a v12 element or relation id;
 * - each v12 boundary folds over the members declared in it;
 * - renaming each element to a fresh id, v12 reads the new text with that id (and a quoted
 *   element's label) changed and nothing else; renaming one to another element's id is refused.
 */
import { language } from '@mermaid-js/diagram-usecase/language';
import type { Range, SymbolOccurrence } from '@mermaid-js/core/parser-kit';
import { createLanguageService } from '@mermaid-js/language-service';
import type { DocumentSnapshot } from '@mermaid-js/language-service';
import { jsonDigest } from '../symbols-capture.ts';
import type { SymbolsCapture, SymbolsV12 } from '../symbols-capture.ts';
import type { CorpusItem } from '../types.ts';
import { usecaseCases, usecaseCorpus } from './corpus.ts';
import { USECASE_V12_TYPES, usecaseV12Snapshot } from './v12.ts';
import type { UsecaseSnapshot } from './v12.ts';
import { parseUsecaseForParity, usecaseV13Snapshot } from './v13.ts';
import { applyEdits, rangeInside, rangeKey } from '../text-edits.ts';

const FRESH = 'renamedZq7';
const generatedId = (label: string) => label.replaceAll(/\W/g, '_');

/** `snap` with element `from` renamed `to`: its id everywhere, and a quoted one's label. */
function renamed(snap: UsecaseSnapshot, from: string, to: string, quoted: boolean) {
  const id = (v: string) => (v === from ? to : v);
  const opt = (v: string | undefined) => (v === undefined ? v : id(v));
  // A quoted element's label is its name; a bare id keeps its label (its id, or one written).
  const label = (e: { id: string; label: string }) => (quoted && e.id === from ? to : e.label);
  return {
    ...snap,
    actors: snap.actors.map((a) => ({
      ...a,
      id: id(a.id),
      label: label(a),
      parentId: opt(a.parentId),
    })),
    useCases: snap.useCases.map((u) => ({
      ...u,
      id: id(u.id),
      label: label(u),
      parentId: opt(u.parentId),
    })),
    boundaries: snap.boundaries.map((b) => ({
      ...b,
      id: id(b.id),
      label: label(b),
      members: b.members.map(id),
    })),
    relationships: snap.relationships.map((r) => ({
      ...r,
      id: id(r.id),
      source: id(r.source),
      target: id(r.target),
    })),
    notes: snap.notes.map((n) => ({ ...n, target: id(n.target) })),
    jsonNodes: snap.jsonNodes.map((j) => ({ ...j, id: id(j.id) })),
  };
}

/** What the checks found, and how much they checked. */
export interface UsecaseSymbolsResult {
  problems: string[];
  n: {
    checked: number;
    names: number;
    quoted: number;
    folds: number;
    renamed: number;
    clashes: number;
  };
}

/** A v12 id, with the symbol name the service knows it by. */
interface Element {
  id: string;
  label: string;
}

/** One checked source: what the checks read of it, and where they report. */
interface Source {
  item: CorpusItem;
  doc: DocumentSnapshot;
  snap: UsecaseSnapshot;
  symbols: readonly SymbolOccurrence[];
  elements: Element[];
  n: UsecaseSymbolsResult['n'];
  fail: (what: string) => void;
}

function quotedInnerRange(text: string, t: string, range: Range, name: string): Range | undefined {
  const m = /^"`|^["']/.exec(t);
  if (!m) return undefined;
  const q = m[0].length;
  const inner = { start: range.start + q, end: range.end - q };
  return text.slice(inner.start, inner.end) === name ? inner : undefined;
}

function occurrenceRange(
  text: string,
  e: Element,
  name: string,
  x: SymbolOccurrence
): Range | undefined {
  const t = text.slice(x.range.start, x.range.end);
  if (t === name || t === e.id) return x.range;
  return quotedInnerRange(text, t, x.range, name);
}

/** The occurrences of `e` the service reads: the name, the name in quotes, a quoted one's id. */
function occurrences(s: Source, e: Element, name: string): Range[] {
  const text = s.doc.text;
  return s.symbols
    .filter((x) => x.name === name)
    .map((x) => occurrenceRange(text, e, name, x))
    .filter((r): r is Range => r !== undefined)
    .sort((a, b) => a.start - b.start);
}

const restoreOwnLabel = (x: { id: string; label: string }, id: string): void => {
  if (x.id === FRESH && x.label === FRESH) x.label = id;
};

function normalizeReadBack(read: UsecaseSnapshot, quoted: boolean, e: Element): string {
  // A bare id that is its own label (no label written) takes the new name as label.
  if (!quoted && e.label === e.id) {
    for (const x of [...read.actors, ...read.useCases, ...read.boundaries]) {
      restoreOwnLabel(x, e.id);
    }
  }
  return jsonDigest(read);
}

async function checkFreshRename(
  s: Source,
  v12: SymbolsV12<string, UsecaseSnapshot>,
  e: Element,
  quoted: boolean,
  at: number
): Promise<void> {
  const { doc, n, fail } = s;
  const result = doc.rename(at, FRESH);
  if ('refused' in result) {
    // A bare id renamed reads back; a refusal here is a missed occurrence.
    fail(`${e.id}: rename refused: ${result.refused}`);
    return;
  }
  const got = await v12.readBack(s.item, applyEdits(doc.text, result.edits), (read) =>
    normalizeReadBack(read, quoted, e)
  );
  if (!got) fail(`${e.id}: v12 rejects the renamed text`);
  else if (got !== jsonDigest(renamed(s.snap, e.id, FRESH, quoted)))
    fail(`${e.id}: v12 reads the renamed text differently`);
  else n.renamed++;
}

function checkClashRename(s: Source, e: Element, at: number): void {
  const other = s.elements.find((x) => x.id !== e.id && x.label === x.id);
  if (!other) return;
  const clash = s.doc.rename(at, other.id);
  if (!('refused' in clash)) s.fail(`${e.id}: renamed to the existing id ${other.id}`);
  else s.n.clashes++;
}

/** Rename `e` to a fresh id, and to another element's id. */
async function checkRenames(
  s: Source,
  v12: SymbolsV12<string, UsecaseSnapshot>,
  e: Element,
  quoted: boolean,
  at: number
): Promise<void> {
  await checkFreshRename(s, v12, e, quoted, at);
  checkClashRename(s, e, at);
}

const isQuotedElement = (e: Element): boolean => e.label !== e.id && generatedId(e.label) === e.id;

const canCheckRename = (text: string, id: string): boolean => !text.includes(FRESH) && id !== FRESH;

function checkOccurrenceDefs(s: Source, e: Element, at: readonly Range[]): void {
  const def = at[0];
  for (const o of at) {
    const d = s.doc.definition(o.start);
    if (rangeKey(d) !== rangeKey(def))
      s.fail(`${e.id}: definition ${rangeKey(d)}, want ${rangeKey(def)}`);
  }
}

function checkOccurrenceRefs(s: Source, e: Element, at: readonly Range[]): void {
  const lists = new Set(at.map((o) => s.doc.references(o.start).map(rangeKey).join(' ')));
  if (lists.size !== 1) s.fail(`${e.id}: references differ by occurrence`);
  const refs = s.doc.references(at[0]!.start);
  if (refs.length !== at.length) s.fail(`${e.id}: ${refs.length} references of ${at.length}`);
}

/** One definition, its first occurrence, and the same references from each occurrence. */
async function checkElement(s: Source, v12: SymbolsV12<string, UsecaseSnapshot>, e: Element) {
  const { doc, n } = s;
  const quoted = isQuotedElement(e);
  const at = occurrences(s, e, quoted ? e.label : e.id);
  // Not written as its name (an entity code in a label): the service drops it.
  if (at.length === 0) return;
  n.names++;
  n.quoted += Number(quoted);
  checkOccurrenceDefs(s, e, at);
  checkOccurrenceRefs(s, e, at);
  if (canCheckRename(doc.text, e.id)) await checkRenames(s, v12, e, quoted, at[0]!.start);
}

function findBoundaryFold(
  s: Source,
  folds: readonly { range: Range }[],
  boundaryId: string
): { range: Range } | undefined {
  return folds.find((f) =>
    s.symbols.some(
      (x) =>
        x.kind === 'boundary' &&
        (x.name === boundaryId || generatedId(x.name) === boundaryId) &&
        /^systemBoundary[\t ]+$/.test(s.doc.text.slice(f.range.start, x.range.start))
    )
  );
}

function checkBoundaryMembers(
  s: Source,
  b: UsecaseSnapshot['boundaries'][number],
  fold: { range: Range }
): void {
  for (const m of b.members) {
    const mentioned = s.symbols.some(
      (x) => (x.name === m || generatedId(x.name) === m) && rangeInside(x.range, fold.range)
    );
    if (!mentioned) s.fail(`boundary ${b.id}: member ${m} outside its fold`);
  }
}

/** Each boundary folds over the members declared in it. */
function checkFolds(s: Source): void {
  const folds = s.doc.foldingRanges().filter((f) => f.kind === 'boundary');
  for (const b of s.snap.boundaries.filter((x) => x.members.length > 0)) {
    // The fold whose header names the boundary: `systemBoundary <name>`.
    const fold = findBoundaryFold(s, folds, b.id);
    if (!fold) {
      s.fail(`boundary ${b.id}: no fold`);
      continue;
    }
    s.n.folds++;
    checkBoundaryMembers(s, b, fold);
  }
}

/**
 * v13's snapshot of `source` where it is v12's (`digest`): v13 reads the source as v12 does.
 * Undefined elsewhere.
 */
function readsAsV12(source: string, digest: string): UsecaseSnapshot | undefined {
  try {
    const snap = usecaseV13Snapshot(parseUsecaseForParity(source));
    return jsonDigest(snap) === digest ? snap : undefined;
  } catch {
    return undefined;
  }
}

const isUsecaseDoc = (doc: DocumentSnapshot): boolean => doc.facet?.id === 'usecase';

async function loadMatchingSnapshot(
  v12: SymbolsV12<string, UsecaseSnapshot>,
  item: CorpusItem
): Promise<UsecaseSnapshot | undefined> {
  const digest = (await v12.read(item))?.model;
  return digest === undefined ? undefined : readsAsV12(item.source, digest);
}

async function checkItem(
  service: ReturnType<typeof createLanguageService>,
  v12: SymbolsV12<string, UsecaseSnapshot>,
  item: CorpusItem,
  n: UsecaseSymbolsResult['n'],
  problems: string[]
): Promise<void> {
  const snap = await loadMatchingSnapshot(v12, item);
  if (!snap) return;
  const doc: DocumentSnapshot = service.update(`corpus:///${item.id}`, item.source);
  if (!isUsecaseDoc(doc)) return;
  n.checked++;
  const fail = (what: string) => {
    problems.push(`${item.id}: ${what}`);
  };
  const symbols = language.parse(doc.text, { keepTokens: true }).symbols;
  const s: Source = { item, doc, snap, symbols, elements: elementsOf(snap), n, fail };
  for (const e of s.elements) await checkElement(s, v12, e);
  checkDefinitions(s);
  checkFolds(s);
}

/** The checks, with v12's answers from `v12`. */
export async function checkUsecaseSymbols(
  v12: SymbolsV12<string, UsecaseSnapshot>
): Promise<UsecaseSymbolsResult> {
  const service = createLanguageService();
  await service.preload({ types: ['usecase'] });
  const problems: string[] = [];
  const n = { checked: 0, names: 0, quoted: 0, folds: 0, renamed: 0, clashes: 0 };
  for (const item of [...(await usecaseCorpus()), ...usecaseCases()]) {
    await checkItem(service, v12, item, n, problems);
  }
  return { problems, n };
}

/** v12's elements that have an id: actors, use cases, boundaries, JSON nodes, named relations. */
function elementsOf(snap: UsecaseSnapshot): Element[] {
  return [
    ...snap.actors.map((e) => ({ id: e.id, label: e.label })),
    ...snap.useCases.map((e) => ({ id: e.id, label: e.label })),
    ...snap.boundaries.map((e) => ({ id: e.id, label: e.label })),
    ...snap.jsonNodes.map((e) => ({ id: e.id, label: e.id })),
    ...snap.relationships.filter((r) => r.explicitId).map((r) => ({ id: r.id, label: r.id })),
  ];
}

/** Every definition is a v12 id (or, for a quoted element, its label's id). */
function checkDefinitions(s: Source): void {
  const ids = new Set(s.elements.map((e) => e.id));
  for (const x of s.symbols.filter((sym) => sym.role === 'def')) {
    if (!ids.has(x.name) && !ids.has(generatedId(x.name))) s.fail(`${x.name}: no v12 element`);
  }
}

export const symbolsCapture: SymbolsCapture<string, UsecaseSnapshot> = {
  types: USECASE_V12_TYPES,
  // A digest: the checks read the sources v13 reads as v12 does, so they read v13's snapshot.
  read: (db) => jsonDigest(usecaseV12Snapshot(db)),
  readBack: usecaseV12Snapshot,
  check: checkUsecaseSymbols,
};
