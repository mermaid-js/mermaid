/**
 * What C4's language-service symbols spec (`service-symbols.spec.ts`) reads of v12, for the
 * capture (`symbols-capture.ts`, D863): v12's snapshot of each source and of each text a rename
 * writes. The spec's checks are here, run by the spec against the capture and by the capture
 * command against the live v12, which records the renamed texts they read back.
 *
 * Checked against the mermaid v12 DB over the c4 gate corpus (language.md, D99 suite 2,
 * R-LANG-1, #543, D458):
 * - aliases: every v12 shape and boundary whose alias the source writes as it is (bare or in
 *   its quotes) has exactly one definition, the alias of its first statement; every other
 *   statement with that alias, and every v12 relation end and `Update…Style` target naming it,
 *   is a reference to it, looked up as v12 looks a relation end up (a shape first, else a
 *   boundary);
 * - rename: each such alias renamed to a fresh name, v12 reads the new text with that alias
 *   changed, in its own list and in every relation end naming it, and nothing else;
 * - folding: every v12 boundary that holds a shape or boundary on a later line folds from its
 *   statement to its `}`.
 *
 * Sources whose items v12 reads otherwise than v13 are left out: those are the listed parity
 * divergences (D452's lexing: an unquoted argument v12 ran over `)` and line breaks).
 */
import { parseC4 } from '@mermaid-js/diagram-c4/testing';
import type { C4BoundaryNode, C4StatementNode } from '@mermaid-js/diagram-c4/testing';
import { detectC4 } from '@mermaid-js/diagram-c4/language';
import type { Range } from '@mermaid-js/core/parser-kit';
import { createLanguageService } from '@mermaid-js/language-service';
import type { DocumentSnapshot } from '@mermaid-js/language-service';
import { jsonDigest } from '../symbols-capture.ts';
import type { SymbolsCapture, SymbolsV12 } from '../symbols-capture.ts';
import type { CorpusItem } from '../types.ts';
import { c4GateCorpus } from './corpus.ts';
import { c4V12Snapshot } from './v12.ts';
import type { C4Snapshot } from './v12.ts';
import { c4V13Snapshot } from './v13.ts';
import { applyEdits, rangeKey } from '../text-edits.ts';

const FRESH = 'renamedZq7';

/** Every element and boundary statement, in source order, at any depth. */
function statements(list: readonly C4StatementNode[], out: C4StatementNode[] = []) {
  for (const n of list) {
    out.push(n);
    if (n.type === 'Boundary') statements(n.children, out);
  }
  return out;
}

/** `snapshot` with alias `from` of the given kind written `to` (and every end naming it). */
function renamed(s: C4Snapshot, from: string, to: string, shape: boolean): C4Snapshot {
  const end = (a: string) => {
    if (a !== from) return a;
    // A relation end names a shape first.
    const isShape = s.shapes.some((x) => x.alias === from);
    return isShape === shape ? to : a;
  };
  const parent = (p: string) => (!shape && p === from ? to : p);
  return {
    ...s,
    shapes: s.shapes.map((x) => ({
      ...x,
      alias: shape && x.alias === from ? to : x.alias,
      parent: parent(x.parent),
    })),
    boundaries: s.boundaries.map((x) => ({
      ...x,
      alias: !shape && x.alias === from ? to : x.alias,
      parent: parent(x.parent),
    })),
    rels: s.rels.map((r) => ({ ...r, from: end(r.from), to: end(r.to) })),
  };
}

/** What the checks found, and how much they checked. */
export interface C4SymbolsResult {
  problems: string[];
  checked: number;
  aliases: number;
  merged: number;
  ends: number;
  renames: number;
  refusals: number;
  divergent: number;
  folds: number;
}

/** One checked source: what the checks read of it, and where they report. */
interface Source {
  item: CorpusItem;
  doc: DocumentSnapshot;
  parsed: ReturnType<typeof parseC4>;
  model: C4Snapshot;
  all: C4StatementNode[];
  shapeAliases: Set<string>;
  n: C4SymbolsResult;
  fail: (what: string) => void;
}

type AliasKind = 'element' | 'boundary';

/** The range of `alias` in `written`, at `range`: the whole, or inside its quotes. */
function aliasRange(written: string, alias: string, range: Range): Range | undefined {
  if (written === alias) return range;
  if (written === `"${alias}"`) return { start: range.start + 1, end: range.end - 1 };
  return undefined;
}

/** The argument slots of a relation or style statement that name a relation end or target. */
function endSlots(n: C4StatementNode): number[] {
  if (n.type !== 'Relation' && n.type !== 'Style') return [];
  const index = n.macro === 'RelIndex' ? 1 : 0;
  if (n.type === 'Relation' || n.macro === 'UpdateRelStyle') return [index, index + 1];
  return n.macro === 'UpdateElementStyle' ? [0] : [];
}

/** Relation ends and style targets naming `alias`, as v12 looks them up, are its references. */
function checkEnds(s: Source, alias: string, kind: AliasKind, refs: Set<string>): void {
  for (const n of s.all) {
    if (n.type !== 'Relation' && n.type !== 'Style') continue;
    for (const k of endSlots(n)) {
      const r = endRange(s, n, k, alias, kind);
      if (!r) continue;
      s.n.ends++;
      if (!refs.has(rangeKey(r)))
        s.fail(`${kind} ${alias}: ${n.macro} argument ${k + 1} not a reference`);
    }
  }
}

/** Where argument `k` of `n` names `alias` of `kind`, as v12 looks it up: its alias range. */
function endRange(
  s: Source,
  n: Extract<C4StatementNode, { type: 'Relation' | 'Style' }>,
  k: number,
  alias: string,
  kind: AliasKind
): Range | undefined {
  const a = n.args[k];
  if (!a || a.name !== undefined || a.value !== alias) return undefined;
  if (s.shapeAliases.has(alias) !== (kind === 'element')) return undefined;
  return aliasRange(s.item.source.slice(a.range.start, a.range.end), alias, a.range);
}

/**
 * A rename changes that alias in v12's DB and nothing else. It is refused when an occurrence
 * is not written as the alias (a directive or an entity in it): the service could not rename it.
 */
async function checkRename(
  s: Source,
  v12: SymbolsV12<C4Snapshot>,
  alias: string,
  kind: AliasKind,
  inner: Range
): Promise<void> {
  const readable = s.parsed.symbols
    .filter((x) => x.name === alias && x.kind === kind)
    .every(
      (x) =>
        aliasRange(s.item.source.slice(x.range.start, x.range.end), alias, x.range) !== undefined
    );
  const result = s.doc.rename(inner.start, FRESH);
  if ('refused' in result) {
    if (readable) s.fail(`${kind} ${alias}: rename refused: ${result.refused}`);
    else s.n.refusals++;
    return;
  }
  if (!readable) s.fail(`${kind} ${alias}: renamed with an occurrence it cannot rename`);
  const got = await v12.readBack(s.item, applyEdits(s.item.source, result.edits), jsonDigest);
  const want = renamed(s.model, alias, FRESH, kind === 'element');
  if (got !== jsonDigest(want)) s.fail(`${kind} ${alias}: rename changes more`);
  else s.n.renames++;
}

/** Each alias: one definition, at its first statement; its other statements refer to it. */
async function checkAlias(
  s: Source,
  v12: SymbolsV12<C4Snapshot>,
  alias: string,
  kind: AliasKind
): Promise<void> {
  const type = kind === 'element' ? 'Element' : 'Boundary';
  const nodes = s.all.filter((n) => n.type === type && 'alias' in n && n.alias === alias);
  const first = nodes[0];
  const arg = first?.args[0];
  // Given by a named `$alias` (the statement's own alias is another), or v12 read the
  // statements apart (a listed D452 divergence): no statement writes it first.
  if (!first || !arg || arg.name !== undefined) return;
  // Not written as it is (an entity, a named `$alias`): no symbol, as the service wants.
  const inner = aliasRange(s.item.source.slice(arg.range.start, arg.range.end), alias, arg.range);
  if (!inner) return;
  s.n.aliases++;
  const d = s.doc.definition(inner.start);
  if (!d || rangeKey(d) !== rangeKey(inner))
    s.fail(`${kind} ${alias}: definition ${d && rangeKey(d)}`);
  const refs = new Set(s.doc.references(inner.start).map(rangeKey));
  for (const later of nodes.slice(1)) {
    const a = later.args[0];
    if (!a || s.item.source.slice(a.range.start, a.range.end) !== alias) continue;
    s.n.merged++;
    if (!refs.has(rangeKey(a.range))) s.fail(`${kind} ${alias}: merged statement not a reference`);
  }
  checkEnds(s, alias, kind, refs);
  await checkRename(s, v12, alias, kind, inner);
}

/** Folding: a boundary holding something on a later line folds over it. */
function checkFolds(s: Source): void {
  const { item, model } = s;
  const ranges = s.doc.foldingRanges().filter((f) => f.kind === 'boundary');
  const lineOf = (offset: number) => item.source.slice(0, offset).split('\n').length;
  for (const b of model.boundaries) {
    const holds =
      model.shapes.some((x) => x.parent === b.alias) ||
      model.boundaries.some((x) => x.parent === b.alias);
    const node = s.all.find(
      (n): n is C4BoundaryNode => n.type === 'Boundary' && n.alias === b.alias
    );
    if (!holds || !node || lineOf(node.range.end) === lineOf(node.range.start)) continue;
    s.n.folds++;
    const f = ranges.find((x) => x.range.start === node.range.start);
    if (!f) s.fail(`boundary ${b.alias} has no fold`);
    else if (!item.source.slice(f.range.start, f.range.end).trimEnd().endsWith('}'))
      s.fail(`boundary ${b.alias}: fold does not reach its }`);
  }
}

/** The checks, with v12's answers from `v12`. */
export async function checkC4Symbols(v12: SymbolsV12<C4Snapshot>): Promise<C4SymbolsResult> {
  const service = createLanguageService();
  await service.preload({ types: ['c4'] });
  const n: C4SymbolsResult = {
    problems: [],
    checked: 0,
    aliases: 0,
    merged: 0,
    ends: 0,
    renames: 0,
    refusals: 0,
    divergent: 0,
    folds: 0,
  };
  for (const item of await c4GateCorpus()) {
    const s = await source(service, item, v12, n);
    if (!s) continue;
    const kinds: [Set<string>, AliasKind][] = [
      [s.shapeAliases, 'element'],
      [new Set(s.model.boundaries.map((b) => b.alias)), 'boundary'],
    ];
    for (const [aliases, kind] of kinds)
      for (const alias of aliases) if (alias !== '') await checkAlias(s, v12, alias, kind);
    checkFolds(s);
  }
  return n;
}

/** What the checks compare of a snapshot: its shapes, boundaries and relations. */
const items = (x: C4Snapshot) => JSON.stringify([x.shapes, x.boundaries, x.rels]);

/** `item` as a checked source, or undefined where the checks leave it out. */
async function source(
  service: ReturnType<typeof createLanguageService>,
  item: CorpusItem,
  v12: SymbolsV12<C4Snapshot>,
  n: C4SymbolsResult
): Promise<Source | undefined> {
  if (item.source.includes(FRESH) || !detectC4(item.source)) return undefined;
  const model = (await v12.read(item))?.model;
  if (!model) return undefined;
  const doc = service.update(`corpus:///${item.id}`, item.source);
  if (doc.facet?.id !== 'c4') return undefined;
  if (doc.diagnostics().some((d) => d.severity === 'error')) return undefined;
  const parsed = parseC4(item.source);
  if (items(model) !== items(c4V13Snapshot(parsed.model))) {
    n.divergent++;
    return undefined;
  }
  n.checked++;
  return {
    item,
    doc,
    parsed,
    model,
    all: statements(parsed.ast.children),
    shapeAliases: new Set(model.shapes.map((x) => x.alias)),
    n,
    fail: (what) => {
      n.problems.push(`${item.id}: ${what}`);
    },
  };
}

export const symbolsCapture: SymbolsCapture<C4Snapshot> = {
  types: ['c4'],
  read: c4V12Snapshot,
  check: checkC4Symbols,
};
