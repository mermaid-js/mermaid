/**
 * What kanban's language-service symbols spec (`service-symbols.spec.ts`) reads of v12, for the
 * capture (`symbols-capture.ts`, D863): the items of v12's snapshot of each source and of each
 * text a rename writes. The spec's checks are here, run by the spec against the capture and by
 * the capture command against the live v12, which records the renamed texts they read back.
 *
 * Checked against the mermaid v12 DB over the kanban gate corpus (language.md step 8, D99
 * suite 2, R-LANG-1, #463):
 * - item ids (as D289): every v12 item written with an id has exactly one `node` occurrence,
 *   its id without the blanks around it; its definition is that occurrence and its references
 *   are that occurrence alone, also when another item has the same id;
 * - classes: every class v12 gives a column has occurrences, those the service keeps (all but a
 *   word a directive cuts) resolving to one definition with the same references from each, and
 *   the column's last class line holds them;
 * - assignees: every item v12 gives an `assigned` has one `assignee` occurrence in its data,
 *   named as v12 stored it; those the service keeps read exactly the name and are one symbol;
 *   renaming it to a fresh name, v12 reads the new text with each `assigned` of that name
 *   changed and nothing else; with an occurrence the service could not place, the rename is
 *   refused (GAPS #463);
 * - folding per column: every v12 column with a card on a later line has a `column` fold
 *   starting at it that holds its cards and no later column.
 *
 * Sources whose columns share an id are left out: v12 draws each column and lists the cards of
 * all of them under each, while v13 merges redefined column ids in place (D855, a listed
 * divergence), so its items do not line up with the board.
 */
import { parseKanban } from '@mermaid-js/diagram-kanban';
import type { KanbanItemNode } from '@mermaid-js/diagram-kanban';
import { kanbanBoardOrder } from '@mermaid-js/diagram-kanban/testing';
import type { Range, SymbolOccurrence } from '@mermaid-js/core/parser-kit';
import { createLanguageService } from '@mermaid-js/language-service';
import type { DocumentSnapshot } from '@mermaid-js/language-service';
import { jsonDigest } from '../symbols-capture.ts';
import type { SymbolsCapture, SymbolsV12 } from '../symbols-capture.ts';
import type { CorpusItem } from '../types.ts';
import { kanbanGateCorpus } from './corpus.ts';
import { kanbanV12Snapshot } from './v12.ts';
import type { KanbanSnapshot } from './v12.ts';
import { applyEdits, rangeInside, rangeKey } from '../text-edits.ts';

/** What the checks read of v12's snapshot of a source. */
export type KanbanSymbols = Pick<KanbanSnapshot, 'nodes'>;

const FRESH = 'renamedZq7';

const classWords = (text: string) => text.split(/[\t\n\f\r ]+/).filter((w) => w !== '');

/** What the checks found, and how much they checked. */
export interface KanbanSymbolsResult {
  problems: string[];
  checked: number;
  repeats: number;
  classes: number;
  assignees: number;
  shared: number;
  renames: number;
  refusals: number;
  folds: number;
}

/** One checked source: what the checks read of it, and where they report. */
interface Source {
  item: CorpusItem;
  doc: DocumentSnapshot;
  model: KanbanSymbols;
  parsed: ReturnType<typeof parseKanban>;
  board: ReturnType<typeof kanbanBoardOrder>;
  /** The AST node of each of v12's nodes, in v12's order. */
  asts: KanbanItemNode[];
  v12: SymbolsV12<KanbanSymbols, KanbanSnapshot['nodes']>;
  out: KanbanSymbolsResult;
  fail: (what: string) => void;
}

/** The checks, with v12's answers from `v12`. */
export async function checkKanbanSymbols(
  v12: SymbolsV12<KanbanSymbols, KanbanSnapshot['nodes']>
): Promise<KanbanSymbolsResult> {
  const service = createLanguageService();
  await service.preload({ types: ['kanban'] });
  const out: KanbanSymbolsResult = {
    problems: [],
    checked: 0,
    repeats: 0,
    classes: 0,
    assignees: 0,
    shared: 0,
    renames: 0,
    refusals: 0,
    folds: 0,
  };
  for (const item of await kanbanGateCorpus()) {
    const s = await source(service, item, v12, out);
    if (!s) continue;
    checkItems(s);
    checkClasses(s);
    await checkAssignees(s);
    checkFolds(s);
  }
  return out;
}

/** `item` as a checked source, or undefined where the checks leave it out. */
async function source(
  service: ReturnType<typeof createLanguageService>,
  item: CorpusItem,
  v12: SymbolsV12<KanbanSymbols, KanbanSnapshot['nodes']>,
  out: KanbanSymbolsResult
): Promise<Source | undefined> {
  const model = (await v12.read(item))?.model;
  if (!model) return undefined;
  const doc = service.update(`corpus:///${item.id}`, item.source);
  if (doc.facet?.id !== 'kanban') return undefined;
  if (doc.diagnostics().some((d) => d.severity === 'error')) return undefined;
  const parsed = parseKanban(item.source);
  const board = kanbanBoardOrder(parsed.model);
  if (board.length !== model.nodes.length) return undefined;
  out.checked++;
  const fail = (what: string) => {
    out.problems.push(`${item.id}: ${what}`);
  };
  const itemNodes = parsed.ast.children.filter((n): n is KanbanItemNode => n.type === 'Item');
  const astOf = new Map(itemNodes.map((n) => [n.id, n]));
  const asts = board.map((b) => astOf.get(b.ast)!);
  return { item, doc, model, parsed, board, asts, v12, out, fail };
}

/** Each item id: one occurrence, its own definition and only reference. */
function checkItems(s: Source): void {
  const idSymbols = s.parsed.symbols.filter((x) => x.kind === 'column' || x.kind === 'node');
  const seen = new Map<string, number>();
  s.model.nodes.forEach((v, k) => {
    const ast = s.asts[k]!;
    if (ast.nodeId === undefined || ast.nodeId.trim() === '') return;
    const name = v.id.trim();
    const expectedKind = s.board[k]!.isColumn ? 'column' : 'node';
    const mine = idSymbols.filter(
      (x) => x.kind === expectedKind && rangeInside(x.range, ast.range)
    );
    if (mine.length !== 1 || mine[0]!.name !== name)
      return s.fail(`item ${name}: ${mine.length} occurrences`);
    const at = mine[0]!.range;
    if (s.doc.text.slice(at.start, at.end) !== name) return;
    if ((seen.get(name) ?? 0) > 0) s.out.repeats++;
    seen.set(name, (seen.get(name) ?? 0) + 1);
    checkItemSymbol(s, name, at);
  });
}

/** The item id at `at` is its own definition and its only reference. */
function checkItemSymbol(s: Source, name: string, at: Range): void {
  const { doc, fail } = s;
  const d = doc.definition(at.start);
  if (!d || rangeKey(d) !== rangeKey(at)) fail(`item ${name}: definition ${d && rangeKey(d)}`);
  const refs = doc.references(at.start).map(rangeKey);
  if (refs.length !== 1 || refs[0] !== rangeKey(at))
    fail(`item ${name}: references ${refs.join(' ')}`);
  if (doc.references(at.start, false).length > 0) fail(`item ${name}: has references`);
}

/** Each v12 class resolves from every occurrence; v12's classes are an item's last class line. */
function checkClasses(s: Source): void {
  const classSymbols = s.parsed.symbols.filter((x) => x.kind === 'class');
  for (const name of new Set(s.model.nodes.flatMap((v) => v.classes ?? [])))
    checkClass(s, name, classSymbols);
  s.model.nodes.forEach((v, k) => {
    if (!v.classes || v.classes.length === 0) return;
    const lines = s.asts[k]!.decorations.filter((d) => d.type === 'Class');
    const kept = lines[lines.length - 1];
    if (!kept || classWords(kept.text).join(' ') !== v.classes.join(' '))
      s.fail(`column ${v.id}: v12 classes ${v.classes.join(' ')} are not its last class line`);
  });
}

function checkClass(s: Source, name: string, classSymbols: readonly SymbolOccurrence[]): void {
  const { doc, fail } = s;
  const all = classSymbols.filter((x) => x.name === name);
  if (all.length === 0) return fail(`class ${name} has no occurrence`);
  // A word a directive cuts in two keeps the line's range, which the service drops.
  const at = all.filter((x) => doc.text.slice(x.range.start, x.range.end) === name);
  if (at.length === 0) return;
  s.out.classes++;
  const defs = new Set(at.map((x) => doc.definition(x.range.start)).map((d) => d && rangeKey(d)));
  if (defs.size !== 1 || defs.has(undefined)) fail(`class ${name}: ${defs.size} definitions`);
  const lists = new Set(at.map((x) => JSON.stringify(doc.references(x.range.start))));
  if (lists.size !== 1) fail(`class ${name}: references differ by occurrence`);
  const refs = doc.references(at[0]!.range.start);
  if (refs.length !== at.length) fail(`class ${name}: ${refs.length} of ${at.length}`);
}

/** Per assignee name: the items v12 assigns it to, and the occurrences the service keeps. */
type Assignees = Map<string, { items: number; kept: Range[] }>;

/** Each v12 assignee: one occurrence per item, references and a rename v12 reads back. */
async function checkAssignees(s: Source): Promise<void> {
  const assigneeSymbols = s.parsed.symbols.filter((x) => x.kind === 'assignee');
  const names: Assignees = new Map();
  s.model.nodes.forEach((v, k) => checkAssignee(s, v, k, assigneeSymbols, names));
  for (const [name, { items, kept }] of names) await checkAssigneeName(s, name, items, kept);
}

function checkAssignee(
  s: Source,
  v: KanbanSymbols['nodes'][number],
  k: number,
  assigneeSymbols: readonly SymbolOccurrence[],
  names: Assignees
): void {
  const { doc, fail } = s;
  const data = s.asts[k]!.data;
  const mine = data ? assigneeSymbols.filter((x) => rangeInside(x.range, data.range)) : [];
  if (v.assigned === null) {
    if (mine.length > 0) fail(`item ${v.id}: an assignee v12 does not have`);
    return;
  }
  if (mine.length !== 1 || mine[0]!.name !== v.assigned)
    return fail(`item ${v.id}: ${mine.length} assignee occurrences for ${v.assigned}`);
  s.out.assignees++;
  const entry = names.get(v.assigned) ?? { items: 0, kept: [] };
  names.set(v.assigned, entry);
  entry.items++;
  // Past an opening quote; an occurrence the service dropped (a value it cannot place in
  // the source) has no references.
  const refs = doc.references(mine[0]!.range.start + 1);
  const own = refs.find((r) => rangeInside(r, mine[0]!.range));
  if (!own) return;
  if (doc.text.slice(own.start, own.end) !== v.assigned)
    fail(`item ${v.id}: assignee range reads ${doc.text.slice(own.start, own.end)}`);
  entry.kept.push(own);
}

async function checkAssigneeName(
  s: Source,
  name: string,
  items: number,
  kept: readonly Range[]
): Promise<void> {
  const { doc, fail, out } = s;
  if (kept.length === 0) return;
  const refs = doc.references(kept[0]!.start);
  if (refs.length !== kept.length) fail(`assignee ${name}: ${refs.length} of ${kept.length}`);
  if (kept.length > 1) out.shared++;
  // A rename edits each `assigned` value and nothing else, as v12 reads the result; with an
  // occurrence the service cannot place, it is refused.
  const renamed = doc.rename(kept[0]!.start, FRESH);
  if ('refused' in renamed) {
    if (kept.length === items) fail(`assignee ${name}: rename refused: ${renamed.refused}`);
    else out.refusals++;
    return;
  }
  if (kept.length < items)
    return fail(`assignee ${name}: renamed with ${items - kept.length} occurrences left out`);
  const got = await s.v12.readBack(s.item, applyEdits(s.item.source, renamed.edits), jsonDigest);
  const want = s.model.nodes.map((v) => ({
    ...v,
    assigned: v.assigned === name ? FRESH : v.assigned,
  }));
  if (got !== jsonDigest(want)) fail(`assignee ${name}: rename changes more`);
  else out.renames++;
}

/** A column over several lines folds over its items and nothing after them. */
function checkFolds(s: Source): void {
  const { model, asts, doc, fail } = s;
  const ranges = doc.foldingRanges().filter((f) => f.kind === 'column');
  const lineOf = (offset: number) => doc.text.slice(0, offset).split('\n').length;
  model.nodes.forEach((v, k) => {
    if (!v.column) return;
    const last = columnEnd(model.nodes, k);
    const start = asts[k]!.range;
    if (last === k || lineOf(asts[last]!.range.end) === lineOf(start.start)) return;
    s.out.folds++;
    const f = ranges.find((x) => x.range.start === start.start);
    if (!f) return fail(`column ${v.id} has no fold`);
    for (let d = k + 1; d <= last; d++)
      if (!rangeInside(asts[d]!.range, f.range))
        fail(`column ${v.id}: ${model.nodes[d]!.id} outside`);
    const next = asts[last + 1];
    if (next && next.range.start < f.range.end) fail(`column ${v.id}: fold holds a later column`);
  });
}

/** The index of the last item of the column at `k`. */
function columnEnd(nodes: KanbanSymbols['nodes'], k: number): number {
  let last = k;
  while (last + 1 < nodes.length && !nodes[last + 1]!.column) last++;
  return last;
}

export const symbolsCapture: SymbolsCapture<KanbanSymbols, KanbanSnapshot['nodes']> = {
  types: ['kanban'],
  read: (db) => ({ nodes: kanbanV12Snapshot(db).nodes }),
  readBack: (db) => kanbanV12Snapshot(db).nodes,
  check: checkKanbanSymbols,
};
