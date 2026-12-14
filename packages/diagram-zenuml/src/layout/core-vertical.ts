// Adapted from ZenUML Core src/positioning/VerticalCoordinates.ts and src/positioning/vertical/vm.
// Copyright (c) 2022 Peng Xiao. MIT license, see ../../LICENSE-ZENUML-CORE.
import type { ZenumlFragment, ZenumlStatement } from '../model.ts';

const STATEMENT_MARGIN = 16;
const FRAGMENT_HEADER = 25;
const FRAGMENT_BORDER = 1;
const FRAGMENT_GUARD = 28;
const FRAGMENT_BOTTOM = 10;

export interface CoreRow {
  readonly key: string;
  readonly kind: ZenumlStatement['kind'];
  readonly depth: number;
  readonly top: number;
  readonly height: number;
  readonly commentHeight: number;
  readonly number: string;
  readonly isSelf: boolean;
  readonly hasBlock: boolean;
  readonly assignment: boolean;
  readonly parentBlockKind?: 'sync' | 'create';
  readonly sectionReset?: boolean;
}

interface Block {
  readonly top: number;
  readonly depth: number;
  readonly prefix: string;
  readonly insideOccurrence: boolean;
  readonly parentBlockKind?: 'sync' | 'create';
  readonly sectionReset?: boolean;
  readonly parallel?: boolean;
  readonly offset?: number;
}

interface Placement {
  readonly rows: CoreRow[];
  readonly byAst: Map<string, CoreRow>;
  readonly creationTops: Map<string, number>;
  readonly measureComment: (stmt: ZenumlStatement) => number;
  readonly emptyAfter?: ReadonlyMap<string, number>;
}

export function coreMessageHeight(kind: 'sync' | 'async', isSelf: boolean): number {
  if (!isSelf) return 16;
  return kind === 'sync' ? 30 : 44;
}

function layoutBlock(
  statements: readonly ZenumlStatement[],
  block: Block,
  layout: Placement
): number {
  if (!statements.length) return block.top;
  let cursor = block.top + STATEMENT_MARGIN;
  const prefix = block.prefix ? block.prefix + '.' : '';
  let skipped = 0;
  for (const [index, stmt] of statements.entries()) {
    if (block.parallel && index !== 0) cursor += 1;
    const number = prefix + ((block.offset ?? 0) + index + skipped + 1);
    const isSelf =
      'from' in stmt &&
      stmt.from === stmt.to &&
      !(stmt.kind === 'sync' && stmt.targetsVirtualStarter);
    const hasBlock = 'statements' in stmt && (stmt.hasBlock === true || stmt.statements.length > 0);
    const commentHeight = layout.measureComment(stmt);
    const insertion = layout.rows.length;
    const height = measureStatement(
      stmt,
      {
        ...block,
        top: cursor,
        prefix: number,
      },
      layout,
      commentHeight,
      isSelf,
      hasBlock,
      index === statements.length - 1
    );
    const row: CoreRow = {
      key: stmt.ast,
      kind: stmt.kind,
      depth: block.depth,
      top: cursor,
      height,
      commentHeight,
      number,
      isSelf,
      hasBlock,
      assignment: 'assignee' in stmt && !!stmt.assignee,
      ...(block.parentBlockKind ? { parentBlockKind: block.parentBlockKind } : {}),
      ...(block.sectionReset && index === 0 ? { sectionReset: true } : {}),
    };
    layout.rows[insertion] = row;
    layout.byAst.set(stmt.ast, row);
    const empty = layout.emptyAfter?.get(stmt.ast) ?? 0;
    skipped += empty;
    cursor += height + STATEMENT_MARGIN + empty * (STATEMENT_MARGIN + (block.parallel ? 1 : 0));
  }
  return cursor;
}

function measureCall(
  stmt: Extract<ZenumlStatement, { kind: 'sync' | 'create' }>,
  block: Block,
  layout: Placement,
  commentHeight: number,
  isSelf: boolean,
  hasBlock: boolean
): number {
  if (stmt.kind === 'create') layout.creationTops.set(stmt.to, block.top + commentHeight);
  const height = stmt.kind === 'create' ? 40 : coreMessageHeight('sync', isSelf);
  const start = block.top + commentHeight + height;
  const body = hasBlock
    ? layoutBlock(
        stmt.statements,
        {
          top: start,
          depth: block.depth + 1,
          prefix: block.prefix,
          insideOccurrence: true,
          parentBlockKind: stmt.kind,
        },
        layout
      ) -
      start +
      2
    : 22;
  return (
    commentHeight + height + body + (stmt.assignee && (stmt.kind === 'create' || !isSelf) ? 12 : 0)
  );
}

function measureFragment(
  stmt: ZenumlFragment,
  block: Block,
  layout: Placement,
  commentHeight: number
): number {
  let cursor = block.top + FRAGMENT_BORDER + FRAGMENT_HEADER + commentHeight;
  let offset = 0;
  for (const [index, section] of stmt.sections.entries()) {
    if (stmt.fragment === 'alt') cursor += FRAGMENT_GUARD;
    else if (stmt.fragment === 'try' && index > 0) cursor += 20;
    else if (stmt.fragment !== 'try' && stmt.fragment !== 'section' && section.label) {
      cursor += FRAGMENT_GUARD;
    }
    if (index > 0) cursor += 8 + 1;
    cursor = layoutBlock(
      section.statements,
      {
        top: cursor,
        depth: block.depth + 1,
        prefix: block.prefix,
        offset,
        insideOccurrence: block.insideOccurrence,
        sectionReset: index > 0,
        parallel: stmt.fragment === 'par',
      },
      layout
    );
    offset += section.statements.length;
    for (const stat of section.statements) offset += layout.emptyAfter?.get(stat.ast) ?? 0;
  }
  return cursor - block.top + FRAGMENT_BOTTOM + FRAGMENT_BORDER;
}

// eslint-disable-next-line max-params -- The arguments are the inputs shared by the statement VMs.
function measureStatement(
  stmt: ZenumlStatement,
  block: Block,
  layout: Placement,
  commentHeight: number,
  isSelf: boolean,
  hasBlock: boolean,
  isLast: boolean
): number {
  // Reserve the parent entry before laying out a body. Return debt is evaluated before visiting child statements.
  layout.rows.length++;
  switch (stmt.kind) {
    case 'sync':
    case 'create':
      return measureCall(stmt, block, layout, commentHeight, isSelf, hasBlock);
    case 'async':
      return commentHeight + coreMessageHeight('async', isSelf);
    case 'return':
      if (isSelf) return commentHeight + 20;
      return commentHeight + (isLast && block.insideOccurrence ? 0 : 16);
    case 'divider':
      return 40;
    case 'ref':
      return commentHeight + FRAGMENT_HEADER + FRAGMENT_BOTTOM;
    case 'fragment':
      return measureFragment(stmt, block, layout, commentHeight);
  }
}

export function layoutCoreVertical(
  statements: readonly ZenumlStatement[],
  measureComment: Placement['measureComment'],
  emptyAfter?: Placement['emptyAfter']
): Placement & { totalHeight: number } {
  const layout: Placement = {
    rows: [],
    byAst: new Map(),
    creationTops: new Map(),
    measureComment,
    emptyAfter,
  };
  const totalHeight = layoutBlock(
    statements,
    { top: 56, depth: 0, prefix: '', insideOccurrence: false },
    layout
  );
  return { ...layout, totalHeight };
}
