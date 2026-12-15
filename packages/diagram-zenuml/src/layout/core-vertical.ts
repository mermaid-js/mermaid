// Adapted from https://github.com/mermaid-js/zenuml-core (MIT).
// Copyright (c) 2022 Peng Xiao. See THIRD_PARTY_NOTICES.
// Changed: use Mermaid models, measurement and SVG primitives.
// Adapted from ZenUML Core src/positioning/VerticalCoordinates.ts and src/positioning/vertical/vm.
import type { ZenumlFragment, ZenumlRef, ZenumlStatement } from '../model.ts';
import {
  CORE_STATEMENT_MARGIN,
  FRAGMENT_TAB_HEIGHT,
  FRAME_STROKE,
  CORE_FRAGMENT_GUARD,
  FRAGMENT_PAD_BOTTOM,
  CORE_SELF_CALL,
} from './metrics.ts';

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

export interface CoreVerticalLayout {
  readonly totalHeight: number;
  readonly rows: CoreRow[];
  readonly byAst: Map<string, CoreRow>;
  readonly creationTops: Map<string, number>;
  readonly measureComment: (stmt: ZenumlStatement) => number;
  readonly measureRef: (stmt: ZenumlRef) => number;
  readonly emptyAfter?: ReadonlyMap<string, number>;
}

type Placement = Omit<CoreVerticalLayout, 'totalHeight'>;

export function isCollapsedCoreReturn(row: CoreRow | undefined): boolean {
  return row?.kind === 'return' && row.height - row.commentHeight === (row.isSelf ? 4 : 0);
}

export function coreMessageHeight(kind: 'sync' | 'async', isSelf: boolean): number {
  if (!isSelf) return 16;
  return CORE_SELF_CALL[kind].height;
}

function layoutBlock(
  statements: readonly ZenumlStatement[],
  block: Block,
  layout: Placement
): number {
  if (!statements.length) return block.top;
  let cursor = block.top + CORE_STATEMENT_MARGIN;
  const prefix = block.prefix ? block.prefix + '.' : '';
  let skipped = 0;
  for (const [index, stmt] of statements.entries()) {
    if (block.parallel && index !== 0) cursor += 1;
    const number = prefix + ((block.offset ?? 0) + index + skipped + 1);
    const insertion = layout.rows.length;
    const row = measureRow(
      stmt,
      { ...block, top: cursor },
      layout,
      number,
      index === 0,
      index === statements.length - 1
    );
    layout.rows[insertion] = row;
    layout.byAst.set(stmt.ast, row);
    const empty = layout.emptyAfter?.get(stmt.ast) ?? 0;
    skipped += empty;
    cursor +=
      row.height +
      CORE_STATEMENT_MARGIN +
      empty * (CORE_STATEMENT_MARGIN + (block.parallel ? 1 : 0));
  }
  return cursor;
}

function measureRow(
  stmt: ZenumlStatement,
  block: Block,
  layout: Placement,
  number: string,
  first: boolean,
  last: boolean
): CoreRow {
  const isSelf =
    'from' in stmt &&
    stmt.from === stmt.to &&
    !(stmt.kind === 'sync' && stmt.targetsVirtualStarter);
  // An empty brace pair does not create a constructor block in Core.
  const hasBlock =
    'statements' in stmt &&
    (stmt.statements.length > 0 || (stmt.kind !== 'create' && stmt.hasBlock === true));
  const commentHeight = layout.measureComment(stmt);
  const height = measureStatement(
    stmt,
    {
      ...block,
      top: block.top,
      prefix: number,
    },
    layout,
    { commentHeight, isSelf, hasBlock, isLast: last }
  );
  return {
    key: stmt.ast,
    kind: stmt.kind,
    depth: block.depth,
    top: block.top,
    height,
    commentHeight,
    number,
    isSelf,
    hasBlock,
    assignment: 'assignee' in stmt && !!stmt.assignee,
    ...(block.parentBlockKind ? { parentBlockKind: block.parentBlockKind } : {}),
    ...(block.sectionReset && first ? { sectionReset: true } : {}),
  };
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
  const assignment = stmt.assignee && (stmt.kind === 'create' || !isSelf);
  // A constructor body includes the full return row after the occurrence.
  const returnHeight = stmt.kind === 'create' && hasBlock ? 16 : 12;
  return commentHeight + height + body + (assignment ? returnHeight : 0);
}

function measureFragment(
  stmt: ZenumlFragment,
  block: Block,
  layout: Placement,
  commentHeight: number
): number {
  let cursor = block.top + FRAME_STROKE + FRAGMENT_TAB_HEIGHT + commentHeight;
  let offset = 0;
  for (const [index, section] of stmt.sections.entries()) {
    if (stmt.fragment === 'alt') cursor += CORE_FRAGMENT_GUARD;
    else if (stmt.fragment === 'try' && index > 0) cursor += 20;
    else if (stmt.fragment !== 'try' && stmt.fragment !== 'section' && section.label) {
      cursor += CORE_FRAGMENT_GUARD;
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
  return cursor - block.top + FRAGMENT_PAD_BOTTOM + FRAME_STROKE;
}

function measureStatement(
  stmt: ZenumlStatement,
  block: Block,
  layout: Placement,
  {
    commentHeight,
    isSelf,
    hasBlock,
    isLast,
  }: {
    commentHeight: number;
    isSelf: boolean;
    hasBlock: boolean;
    isLast: boolean;
  }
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
      // The last return inside an occurrence has a collapsing margin.
      if (isSelf) return commentHeight + (isLast && block.insideOccurrence ? 4 : 20);
      return commentHeight + (isLast && block.insideOccurrence ? 0 : 16);
    case 'divider':
      return commentHeight + 40;
    case 'ref':
      return commentHeight + layout.measureRef(stmt);
    case 'fragment':
      return measureFragment(stmt, block, layout, commentHeight);
  }
}

export function layoutCoreVertical(
  statements: readonly ZenumlStatement[],
  measureComment: CoreVerticalLayout['measureComment'],
  measureRef: CoreVerticalLayout['measureRef'],
  emptyAfter?: CoreVerticalLayout['emptyAfter']
): CoreVerticalLayout {
  const layout: Placement = {
    rows: [],
    byAst: new Map(),
    creationTops: new Map(),
    measureComment,
    measureRef,
    emptyAfter,
  };
  const totalHeight = layoutBlock(
    statements,
    { top: 56, depth: 0, prefix: '', insideOccurrence: false },
    layout
  );
  return { ...layout, totalHeight };
}
