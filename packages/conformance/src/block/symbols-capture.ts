/**
 * What block's language-service symbols spec (`service-symbols.spec.ts`) reads of v12, for the
 * capture (`symbols-capture.ts`, D863): digests of v12's snapshot of each source and of each
 * text a rename writes. The spec's cases and its rename check are here, run by the spec
 * against the capture and by the capture command against the live v12, which records the
 * renamed texts they read back.
 */
import { parseBlock } from '@mermaid-js/diagram-block/language';
import type { BlockParseResult, BlockStatementNode } from '@mermaid-js/diagram-block/language';
import type { Range } from '@mermaid-js/core/parser-kit';
import { createLanguageService } from '@mermaid-js/language-service';
import type { DocumentSnapshot } from '@mermaid-js/language-service';
import { jsonDigest } from '../symbols-capture.ts';
import type { SymbolsCapture, SymbolsV12 } from '../symbols-capture.ts';
import type { CorpusItem } from '../types.ts';
import { blockCases, blockCorpus } from './corpus.ts';
import { BLOCK_V12_TYPES, blockV12Snapshot } from './v12.ts';
import type { BlockSnapshot, BlockSnapshotNode } from './v12.ts';
import { blockV13Snapshot, parseBlockForParity } from './v13.ts';

const FRESH = 'renamedZq7';
export const key = (r: Range | undefined): string => (r ? `${r.start}:${r.end}` : 'none');
export const inside = (r: Range, outer: Range): boolean =>
  outer.start <= r.start && r.end <= outer.end;

function apply(text: string, edits: readonly { range: Range; newText: string }[]): string {
  let out = text;
  for (const e of [...edits].sort((a, b) => b.range.start - a.range.start))
    out = out.slice(0, e.range.start) + e.newText + out.slice(e.range.end);
  return out;
}

export function flat(blocks: readonly BlockSnapshotNode[]): BlockSnapshotNode[] {
  return blocks.flatMap((b) => [b, ...flat(b.children)]);
}

/** `snap` with block `from` renamed `to`; `relabel`: its label was its id (none written). */
function renamed(snap: BlockSnapshot, from: string, to: string, relabel: boolean): BlockSnapshot {
  const id = (v: string | null) => (v === from ? to : v);
  const node = (b: BlockSnapshotNode): BlockSnapshotNode => ({
    ...b,
    id: b.id === from ? to : b.id,
    label: relabel && b.id === from ? to : b.label,
    children: b.children.map(node),
  });
  return {
    ...snap,
    blocks: snap.blocks.map(node),
    edges: snap.edges.map((e) => {
      const [k] = e.id.split('-');
      const start = id(e.start);
      const end = id(e.end);
      return { ...e, id: `${k}-${start}-${end}`, start, end };
    }),
  };
}

/** Every AST statement of `nodes`, bodies included. */
export function statements(nodes: readonly BlockStatementNode[]): BlockStatementNode[] {
  return nodes.flatMap((n) => (n.type === 'Composite' ? [n, ...statements(n.children)] : [n]));
}

/** A corpus source v12 accepts and v13 reads as v12 does, with what the checks read of it. */
export interface Case {
  id: string;
  source: string;
  snap: BlockSnapshot;
  doc: DocumentSnapshot;
  parsed: BlockParseResult;
  /** The v12 block ids written in the source as themselves, and their occurrences. */
  ids: Map<string, Range[]>;
}

/** The corpus sources v12 accepts and v13 reads as v12 does, and the item of each by id. */
export interface Cases {
  list: Case[];
  item(id: string): CorpusItem;
}

/** The cases over the block corpus and cases, with v12's answers from `v12`. */
export async function symbolCases(v12: SymbolsV12<string, BlockSnapshot>): Promise<Cases> {
  const service = createLanguageService();
  await service.preload({ types: ['block'] });
  const out: Case[] = [];
  const items = new Map<string, CorpusItem>();
  for (const item of [...(await blockCorpus()), ...blockCases()]) {
    items.set(item.id, item);
    const digest = (await v12.read(item))?.model;
    if (!digest) continue;
    let snap: BlockSnapshot;
    try {
      snap = blockV13Snapshot(parseBlockForParity(item.source));
    } catch {
      continue;
    }
    // Only where v13 reads the source as v12 does, so v12's snapshot is v13's.
    if (jsonDigest(snap) !== digest) continue;
    const doc = service.update(`corpus:///${item.id}`, item.source);
    if (doc.facet?.id !== 'block') continue;
    const parsed = parseBlock(item.source);
    const ids = new Map<string, Range[]>();
    for (const b of flat(snap.blocks)) {
      if (/^id-\d+/.test(b.id) || ids.has(b.id)) continue;
      // An id v12 decodes from an entity (`#35;`) is not written as itself: no symbol to check.
      const at = parsed.symbols
        .filter((s) => s.kind === 'block' && s.name === b.id)
        .filter((s) => item.source.slice(s.range.start, s.range.end) === b.id)
        .map((s) => s.range);
      if (at.length > 0) ids.set(b.id, at);
    }
    out.push({ id: item.id, source: item.source, snap, doc, parsed, ids });
  }
  return {
    list: out,
    item(id) {
      const item = items.get(id);
      if (!item) throw new Error(`no block case "${id}"`);
      return item;
    },
  };
}

/**
 * Renames each block id to a fresh one: v12 reads the new text with only that id changed (in
 * blocks, edges, edge ids, and the label of a block written without one).
 */
export async function checkBlockRenames(
  cases: Cases,
  v12: SymbolsV12<string, BlockSnapshot>
): Promise<{ problems: string[]; done: number }> {
  const problems: string[] = [];
  let done = 0;
  for (const { id, source, doc, parsed, snap, ids } of cases.list) {
    if (source.includes(FRESH)) continue;
    const mentions = statements(parsed.ast.children);
    for (const [name, occurrences] of ids) {
      const result = doc.rename(occurrences[0]!.start, FRESH);
      if ('refused' in result) {
        problems.push(`${id}: ${name}: rename refused: ${result.refused}`);
        continue;
      }
      const after = await v12.readBack(cases.item(id), apply(source, result.edits), jsonDigest);
      if (!after) {
        problems.push(`${id}: ${name}: v12 rejects the renamed text`);
        continue;
      }
      const labelled = mentions.some(
        (m) =>
          (m.type === 'Block' || m.type === 'Composite') && m.name === name && m.label !== undefined
      );
      const composite = flat(snap.blocks).some((b) => b.id === name && b.type === 'composite');
      const want = renamed(snap, name, FRESH, !labelled && !composite);
      if (after !== jsonDigest(want))
        problems.push(`${id}: ${name}: rename changes more than the id`);
      else done++;
    }
  }
  return { problems, done };
}

export const symbolsCapture: SymbolsCapture<string, BlockSnapshot> = {
  types: BLOCK_V12_TYPES,
  // A digest: the cases are the sources v13 reads as v12 does, so they read v13's snapshot.
  read: (db) => jsonDigest(blockV12Snapshot(db)),
  readBack: blockV12Snapshot,
  check: async (v12) => checkBlockRenames(await symbolCases(v12), v12),
};
