/**
 * What event modeling's language-service symbols spec (`service-symbols.spec.ts`) reads of v12,
 * for the capture (`symbols-capture.ts`, D863): v12's snapshot of each source and of each text a
 * rename writes. The spec's checks are here, run by the spec against the capture and by the
 * capture command against the live v12, which records the renamed texts they read back.
 *
 * Checked against the mermaid v12 DB over the event modeling corpus (language.md step 8, D99
 * suite 2, R-LANG-1, D528, #609), on every source v12 accepts that the service reads with no
 * error:
 * - each v12 frame id is one `frame` definition, at its frame; each `->>` id naming a frame,
 *   each `note` and `gwt` frame id resolves to it, and its references are exactly those;
 * - each `[[name]]` v12 shows a data block for resolves to the first `data` block of that name;
 * - hover on each frame names v12's relations into it as its sources (explicit or inferred)
 *   and v12's lane label, where the lanes equal v12's (D522 merges repeated namespace lanes,
 *   which moves an inferred source: the listed divergences);
 * - each v12 data block and note has a fold of its kind (a block runs over lines);
 * - renaming a frame id to a fresh id, v12 reads the new text as the same model with the id
 *   changed and nothing else.
 */
import { parseEventModel } from '@mermaid-js/diagram-eventmodeling/language';
import type { Range } from '@mermaid-js/core/parser-kit';
import { createLanguageService } from '@mermaid-js/language-service';
import type { DocumentSnapshot } from '@mermaid-js/language-service';
import { jsonDigest } from '../symbols-capture.ts';
import type { SymbolsCapture, SymbolsV12 } from '../symbols-capture.ts';
import type { CorpusItem } from '../types.ts';
import { eventModelingCorpus } from './corpus.ts';
import { eventModelingV12Snapshot } from './v12.ts';
import type { EventModelSnapshot } from './v12.ts';
import { eventModelingV13Snapshot, parseEventModelForParity } from './v13.ts';
import { applyEdits, rangeKey } from '../text-edits.ts';

const FRESH = '987';

/** `value` with every string equal to `from` written as `to`. */
function swap(value: unknown, from: string, to: string): unknown {
  if (value === from) return to;
  if (Array.isArray(value)) return value.map((v) => swap(v, from, to));
  if (typeof value === 'object' && value !== null)
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swap(v, from, to)]));
  return value;
}

/** The frame ids a hover names as the frame's sources (its `Source…` line, not `Source of`). */
function hoverSources(contents: string): string[] {
  const line = contents.split('\n\n').find((l) => /^(?:Source,|Sources \()/.test(l)) ?? '';
  return [...line.matchAll(/`(\d{1,3})` \(/g)].map((m) => m[1] ?? '');
}

/** What the checks found, and how much they checked. */
export interface EventModelingSymbolsResult {
  problems: string[];
  n: {
    sources: number;
    frames: number;
    refs: number;
    data: number;
    hovers: number;
    lanes: number;
    folds: number;
  };
  renamed: number;
}

type Symbols = ReturnType<typeof parseEventModel>['symbols'];

/** One checked source: what the checks read of it, and where they report. */
interface Source {
  item: CorpusItem;
  doc: DocumentSnapshot;
  want: EventModelSnapshot;
  symbols: Symbols;
  out: EventModelingSymbolsResult;
  fail: (what: string) => void;
}

/**
 * Each v12 frame id is one `frame` definition with exactly its references, and its hover names
 * v12's relations into it and its lane, where the lanes equal v12's (`sameLanes`).
 */
function checkFrames(s: Source, defs: Symbols, sameLanes: boolean): void {
  for (const f of s.want.frames) {
    s.out.n.frames++;
    const def = defs.filter((x) => x.name === f.id);
    if (def.length !== 1) {
      s.fail(`frame ${f.id}: ${def.length} definitions`);
      continue;
    }
    const at = def[0]!.range;
    checkFrameRefs(s, f.id, at);
    checkFrameHover(s, f.id, at, sameLanes);
  }
}

/** The references of frame `id`, defined at `at`, are its `frame` occurrences, each resolving to it. */
function checkFrameRefs(s: Source, id: string, at: Range): void {
  const { doc, fail } = s;
  const refs = s.symbols.filter((x) => x.kind === 'frame' && x.name === id);
  const listed = doc.references(at.start, true).map((r) => rangeKey(r));
  if (JSON.stringify(listed.sort()) !== JSON.stringify(refs.map((x) => rangeKey(x.range)).sort()))
    fail(`frame ${id}: references ${listed.join(' ')}`);
  for (const r of refs) {
    s.out.n.refs++;
    if (rangeKey(doc.definition(r.range.start)) !== rangeKey(at))
      fail(`frame ${id} @${r.range.start}: definition`);
  }
}

/** Hover: v12's relations into the frame, and its lane label. */
function checkFrameHover(s: Source, id: string, at: Range, sameLanes: boolean): void {
  const { want, fail } = s;
  const hover = s.doc.hover(at.start);
  s.out.n.hovers++;
  const target = want.boxes.findIndex((b) => b.frame === id);
  const sources = want.relations.filter((r) => r.target === id).map((r) => r.source);
  const shown = hoverSources(hover?.contents ?? '');
  // Where lanes differ (D522, listed divergences), so may the inferred source.
  if (sameLanes && JSON.stringify([...shown].sort()) !== JSON.stringify([...sources].sort()))
    fail(`frame ${id}: hover sources ${shown.join(',')}, v12 ${sources.join(',')}`);
  const lane = want.lanes.find((l) => l.index === want.boxes[target]?.lane);
  if (!sameLanes || !lane) return;
  s.out.n.lanes++;
  if (!hover?.contents.includes(`In the **${lane.label}** lane.`))
    fail(`frame ${id}: hover lane, v12 ${lane.label}`);
}

/** `[[name]]` with a data block: the first block of that name. */
function checkData(s: Source): void {
  const { doc, want, symbols, out, fail } = s;
  const firstBlock = new Map<string, Range>();
  for (const x of symbols)
    if (x.kind === 'data' && x.role === 'def') firstBlock.set(x.name, x.range);
  for (const x of symbols) {
    if (x.kind !== 'data' || x.role !== 'ref') continue;
    out.n.data++;
    if (rangeKey(doc.definition(x.range.start)) !== rangeKey(firstBlock.get(x.name)))
      fail(`data ${x.name} @${x.range.start}: definition`);
  }
  for (const name of new Set(want.frames.map((f) => f.dataRef))) {
    if (name && want.dataBlocks.some((d) => d.name === name) && !firstBlock.has(name))
      fail(`data ${name}: no definition`);
  }
}

/** Folds: each data block and note (a block always runs over lines: `{` ends its line). */
function checkFolds(s: Source): void {
  const folds = s.doc.foldingRanges();
  const blocks = (kind: string, count: number) => {
    const got = folds.filter((f) => f.kind === kind).length;
    s.out.n.folds += got;
    if (got !== count) s.fail(`${kind} folds: ${got}, want ${count}`);
  };
  blocks('data', s.want.dataBlocks.length);
  blocks('note', s.want.notes.length);
}

/** Rename each frame id to a fresh id: v12 reads the same model, id aside. */
async function checkRenames(
  s: Source,
  v12: SymbolsV12<EventModelSnapshot>,
  defs: Symbols
): Promise<void> {
  const text = s.item.source;
  if (text.includes(FRESH)) return;
  for (const def of defs) {
    const result = s.doc.rename(def.range.start, FRESH);
    if ('refused' in result) {
      s.fail(`rename ${def.name}: refused: ${result.refused}`);
      continue;
    }
    const got = await v12.readBack(s.item, applyEdits(text, result.edits), (next) =>
      jsonDigest(swap(next, FRESH, def.name))
    );
    s.out.renamed++;
    if (!got) {
      s.fail(`rename ${def.name}: v12 rejects the new text`);
      continue;
    }
    if (got !== jsonDigest(s.want)) s.fail(`rename ${def.name}: model`);
  }
}

/** The checks, with v12's answers from `v12`. */
export async function checkEventModelingSymbols(
  v12: SymbolsV12<EventModelSnapshot>
): Promise<EventModelingSymbolsResult> {
  const service = createLanguageService();
  await service.preload({ types: ['eventmodeling'] });
  const out: EventModelingSymbolsResult = {
    problems: [],
    n: { sources: 0, frames: 0, refs: 0, data: 0, hovers: 0, lanes: 0, folds: 0 },
    renamed: 0,
  };
  for (const item of await eventModelingCorpus()) {
    const text = item.source;
    const want = (await v12.read(item))?.model;
    if (!want) continue;
    const doc: DocumentSnapshot = service.update(`corpus:///${item.id}`, text);
    if (doc.facet?.id !== 'eventmodeling') continue;
    if (doc.diagnostics().some((d) => d.severity === 'error')) continue;
    out.n.sources++;
    const sameLanes =
      JSON.stringify(eventModelingV13Snapshot(parseEventModelForParity(text)).lanes) ===
      JSON.stringify(want.lanes);
    const { symbols } = parseEventModel(text);
    const s: Source = {
      item,
      doc,
      want,
      symbols,
      out,
      fail: (what) => out.problems.push(`${item.id}: ${what}`),
    };
    const defs = symbols.filter((x) => x.kind === 'frame' && x.role === 'def');
    checkFrames(s, defs, sameLanes);
    checkData(s);
    checkFolds(s);
    await checkRenames(s, v12, defs);
  }
  return out;
}

export const symbolsCapture: SymbolsCapture<EventModelSnapshot> = {
  types: ['eventmodeling'],
  read: eventModelingV12Snapshot,
  check: checkEventModelingSymbols,
};
