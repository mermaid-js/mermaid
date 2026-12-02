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

const FRESH = 'renamedZq7';
const key = (r: Range | undefined) => (r ? `${r.start}:${r.end}` : 'none');
const inside = (r: Range, outer: Range) => outer.start <= r.start && r.end <= outer.end;
const generatedId = (label: string) => label.replace(/\W/g, '_');

function apply(text: string, edits: readonly { range: Range; newText: string }[]): string {
  let out = text;
  for (const e of [...edits].sort((a, b) => b.range.start - a.range.start))
    out = out.slice(0, e.range.start) + e.newText + out.slice(e.range.end);
  return out;
}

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

/** The occurrences of `e` the service reads: the name, the name in quotes, a quoted one's id. */
function occurrences(s: Source, e: Element, name: string): Range[] {
  const text = s.doc.text;
  return s.symbols
    .filter((x) => x.name === name)
    .map((x) => {
      const t = text.slice(x.range.start, x.range.end);
      if (t === name || t === e.id) return x.range;
      const q = /^"`|^["']/.exec(t)?.[0].length ?? 0;
      const inner = { start: x.range.start + q, end: x.range.end - q };
      return q > 0 && text.slice(inner.start, inner.end) === name ? inner : undefined;
    })
    .filter((r): r is Range => r !== undefined)
    .sort((a, b) => a.start - b.start);
}

/** Rename `e` to a fresh id, and to another element's id. */
async function checkRenames(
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
  } else {
    const got = await v12.readBack(s.item, apply(doc.text, result.edits), (read) => {
      // A bare id that is its own label (no label written) takes the new name as label.
      for (const x of [...read.actors, ...read.useCases, ...read.boundaries]) {
        if (!quoted && x.id === FRESH && x.label === FRESH && e.label === e.id) x.label = e.id;
      }
      return jsonDigest(read);
    });
    if (!got) fail(`${e.id}: v12 rejects the renamed text`);
    else if (got !== jsonDigest(renamed(s.snap, e.id, FRESH, quoted)))
      fail(`${e.id}: v12 reads the renamed text differently`);
    else n.renamed++;
  }
  const other = s.elements.find((x) => x.id !== e.id && x.label === x.id);
  if (other) {
    const clash = doc.rename(at, other.id);
    if (!('refused' in clash)) fail(`${e.id}: renamed to the existing id ${other.id}`);
    else n.clashes++;
  }
}

/** One definition, its first occurrence, and the same references from each occurrence. */
async function checkElement(s: Source, v12: SymbolsV12<string, UsecaseSnapshot>, e: Element) {
  const { doc, n, fail } = s;
  const quoted = e.label !== e.id && generatedId(e.label) === e.id;
  const at = occurrences(s, e, quoted ? e.label : e.id);
  // Not written as its name (an entity code in a label): the service drops it.
  if (at.length === 0) return;
  n.names++;
  if (quoted) n.quoted++;
  const def = at[0];
  for (const o of at) {
    const d = doc.definition(o.start);
    if (key(d) !== key(def)) fail(`${e.id}: definition ${key(d)}, want ${key(def)}`);
  }
  const lists = new Set(at.map((o) => doc.references(o.start).map(key).join(' ')));
  if (lists.size !== 1) fail(`${e.id}: references differ by occurrence`);
  const refs = doc.references(at[0]!.start);
  if (refs.length !== at.length) fail(`${e.id}: ${refs.length} references of ${at.length}`);
  if (doc.text.includes(FRESH) || e.id === FRESH) return;
  await checkRenames(s, v12, e, quoted, at[0]!.start);
}

/** Each boundary folds over the members declared in it. */
function checkFolds(s: Source): void {
  const { doc, symbols, fail } = s;
  const folds = doc.foldingRanges().filter((f) => f.kind === 'boundary');
  for (const b of s.snap.boundaries) {
    if (b.members.length === 0) continue;
    // The fold whose header names the boundary: `systemBoundary <name>`.
    const fold = folds.find((f) =>
      symbols.some(
        (x) =>
          x.kind === 'boundary' &&
          (x.name === b.id || generatedId(x.name) === b.id) &&
          /^systemBoundary[\t ]+$/.test(doc.text.slice(f.range.start, x.range.start))
      )
    );
    if (!fold) {
      fail(`boundary ${b.id}: no fold`);
      continue;
    }
    s.n.folds++;
    for (const m of b.members) {
      const mentioned = symbols.some(
        (x) => (x.name === m || generatedId(x.name) === m) && inside(x.range, fold.range)
      );
      if (!mentioned) fail(`boundary ${b.id}: member ${m} outside its fold`);
    }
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

/** The checks, with v12's answers from `v12`. */
export async function checkUsecaseSymbols(
  v12: SymbolsV12<string, UsecaseSnapshot>
): Promise<UsecaseSymbolsResult> {
  const service = createLanguageService();
  await service.preload({ types: ['usecase'] });
  const problems: string[] = [];
  const n = { checked: 0, names: 0, quoted: 0, folds: 0, renamed: 0, clashes: 0 };
  for (const item of [...(await usecaseCorpus()), ...usecaseCases()]) {
    const digest = (await v12.read(item))?.model;
    const snap = digest === undefined ? undefined : readsAsV12(item.source, digest);
    if (!snap) continue;
    const doc: DocumentSnapshot = service.update(`corpus:///${item.id}`, item.source);
    if (doc.facet?.id !== 'usecase') continue;
    n.checked++;
    const fail = (what: string) => problems.push(`${item.id}: ${what}`);
    const symbols = language.parse(doc.text, { keepTokens: true }).symbols;
    const elements: Element[] = [
      ...snap.actors.map((e) => ({ id: e.id, label: e.label })),
      ...snap.useCases.map((e) => ({ id: e.id, label: e.label })),
      ...snap.boundaries.map((e) => ({ id: e.id, label: e.label })),
      ...snap.jsonNodes.map((e) => ({ id: e.id, label: e.id })),
      ...snap.relationships.filter((r) => r.explicitId).map((r) => ({ id: r.id, label: r.id })),
    ];
    const s: Source = { item, doc, snap, symbols, elements, n, fail };
    for (const e of elements) await checkElement(s, v12, e);
    // Every definition is a v12 id (or, for a quoted element, its label's id).
    const ids = new Set(elements.map((e) => e.id));
    for (const x of symbols) {
      if (x.role !== 'def') continue;
      if (!ids.has(x.name) && !ids.has(generatedId(x.name))) fail(`${x.name}: no v12 element`);
    }
    checkFolds(s);
  }
  return { problems, n };
}

export const symbolsCapture: SymbolsCapture<string, UsecaseSnapshot> = {
  types: USECASE_V12_TYPES,
  // A digest: the checks read the sources v13 reads as v12 does, so they read v13's snapshot.
  read: (db) => jsonDigest(usecaseV12Snapshot(db)),
  readBack: usecaseV12Snapshot,
  check: checkUsecaseSymbols,
};
