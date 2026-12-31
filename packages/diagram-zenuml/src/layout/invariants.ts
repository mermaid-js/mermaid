/**
 * Layout invariants for {@link ZenumlLayout}: workspace-only checks exported via `./testing`.
 * Verifies finite coordinates, non-overlapping participant columns, downward lifelines,
 * complete statement layout coverage, message endpoint bounds, label-above-line placement,
 * fragment containment of nested statements/tabs/guards/sections, activation lifeline alignment,
 * and valid positive bounds.
 */
import { EPS, nonFinite, rectsOverlap, within } from '@mermaid-js/shared/testing/layout-invariants';

import { IMPLICIT_STARTER } from '../model.ts';
import type { ZenumlModel, ZenumlStatement } from '../model.ts';
import type {
  FragmentLayout,
  MessageLayout,
  ParticipantLayout,
  Rect,
  ZenumlLayout,
} from './types.ts';

function rectContains(outer: Rect, inner: Rect): boolean {
  const right = outer.x + outer.width;
  const bottom = outer.y + outer.height;
  return (
    within(inner.x, outer.x, right) &&
    within(inner.x + inner.width, outer.x, right) &&
    within(inner.y, outer.y, bottom) &&
    within(inner.y + inner.height, outer.y, bottom)
  );
}

function messageBounds(msg: MessageLayout): [Rect, Rect] {
  const labelRect: Rect = {
    x: msg.labelX - msg.labelBox.width / 2,
    y: msg.labelY - msg.labelBox.height / 2,
    width: msg.labelBox.width,
    height: msg.labelBox.height,
  };
  const left = Math.min(msg.fromX, msg.toX);
  const right = Math.max(msg.fromX, msg.toX, msg.selfLoop?.right ?? -Infinity);
  const arrowRect: Rect = {
    x: left,
    y: msg.y,
    width: right - left,
    height: (msg.selfLoop?.bottom ?? msg.y) - msg.y,
  };
  return [arrowRect, labelRect];
}

function collectStatements(
  stmts: readonly ZenumlStatement[],
  out: ZenumlStatement[] = []
): ZenumlStatement[] {
  for (const s of stmts) {
    out.push(s);
    if (s.kind === 'sync' || s.kind === 'create') {
      collectStatements(s.statements, out);
    } else if (s.kind === 'fragment') {
      for (const sec of s.sections) collectStatements(sec.statements, out);
    }
  }
  return out;
}

function collectFragments(
  stmts: readonly ZenumlStatement[],
  out: [string, string[]][] = []
): [string, string[]][] {
  for (const s of stmts) {
    if (s.kind === 'sync' || s.kind === 'create') {
      collectFragments(s.statements, out);
    } else if (s.kind === 'fragment') {
      const inner: string[] = [];
      for (const sec of s.sections) {
        for (const statement of collectStatements(sec.statements)) inner.push(statement.ast);
      }
      out.push([s.ast, inner]);
      for (const sec of s.sections) collectFragments(sec.statements, out);
    }
  }
  return out;
}

function undeclaredAliases(model: ZenumlModel): Set<string> {
  return new Set(model.coreRecovery?.lateAliases.filter((a) => !a.previous).map((a) => a.name));
}

function referencedIds(layout: ZenumlLayout): Set<string> {
  const referenced = new Set(layout.messages.flatMap((m) => [m.from, m.to]));
  for (const ref of layout.refs) for (const id of ref.participants) referenced.add(id);
  return referenced;
}

function omittedParticipants(model: ZenumlModel, aliases: ReadonlySet<string>): Set<string> {
  const omitted = new Set(aliases);
  for (const p of model.participants) {
    if (p.createdBy && model.coreRecovery?.creationLabels[p.createdBy] !== undefined && !p.explicit)
      omitted.add(p.id);
  }
  return omitted;
}

function checkParticipants(model: ZenumlModel, layout: ZenumlLayout, out: string[]): void {
  const svg = layout.units === 'px';
  const referenced = referencedIds(layout);
  const visualStarter =
    model.hasImplicitStarter ||
    (svg && (model.participants.length === 0 || referenced.has(IMPLICIT_STARTER)));
  const aliases = undeclaredAliases(model);
  const omitted = svg ? omittedParticipants(model, aliases) : new Set<string>();
  const expected = model.participants.filter(
    (p) => !omitted.has(p.id) || referenced.has(p.id) || (p.explicit && !aliases.has(p.id))
  );
  const ids = new Set(layout.participants.map((p) => p.id));
  for (const p of expected) if (!ids.has(p.id)) out.push('missing participant ' + p.id);
  const expectedCount = expected.length + (visualStarter ? 1 : 0);
  if (layout.participants.length !== expectedCount) {
    out.push(`expected ${expectedCount} participants, laid out ${layout.participants.length}`);
  }
  checkLifelines(layout, out);
}

function checkLifelines(layout: ZenumlLayout, out: string[]): void {
  const sorted = [...layout.participants].sort((a, b) => a.x - b.x);
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1]!;
    const b = sorted[i]!;
    if (a.x + a.width > b.x + EPS) out.push(`participant ${a.id} overlaps ${b.id}`);
  }
  for (const p of layout.participants) {
    if (p.bottomY < p.lifelineTopY - EPS) out.push(`lifeline of ${p.id} runs upward`);
    if (p.lifelineTopY < p.topY + p.height - EPS) out.push(`lifeline of ${p.id} starts inside box`);
  }
}

function checkMessages(
  layout: ZenumlLayout,
  parts: ReadonlyMap<string, ParticipantLayout>,
  out: string[]
): void {
  for (const msg of layout.messages) {
    const from = parts.get(msg.from);
    const to = parts.get(msg.to);
    if (!from || !to) {
      out.push(`message ${msg.ast} references missing participant`);
      continue;
    }
    if (msg.labelY + msg.labelBox.height / 2 > msg.y + EPS) {
      out.push(`message ${msg.ast} label reaches below its arrow`);
    }
    for (const p of [from, to]) {
      const loY = p.topY;
      const hiY = layout.mirrorActors && !p.isImplicitStarter ? p.bottomY + p.height : p.bottomY;
      if (!within(msg.y, loY, hiY)) {
        out.push(`message ${msg.ast} at y=${msg.y} is outside ${p.id}`);
      }
    }
  }
}

function checkActivations(
  layout: ZenumlLayout,
  parts: ReadonlyMap<string, ParticipantLayout>,
  out: string[]
): void {
  for (const a of layout.activations) {
    const p = parts.get(a.participant);
    if (!p && !(a.virtualStarter && a.participant === IMPLICIT_STARTER)) {
      out.push(`activation ${a.ast} references missing participant ${a.participant}`);
      continue;
    }
    if (a.rect.height <= 0) out.push(`activation ${a.ast} has non-positive height`);
    if (p && a.depth === 0 && !within(p.centerX, a.rect.x, a.rect.x + a.rect.width)) {
      out.push(`activation ${a.ast} at depth 0 is off lifeline of ${p.id}`);
    }
  }
}

function checkFragmentParts(f: FragmentLayout, out: string[]): void {
  if (!rectContains(f.rect, f.tabRect)) out.push(`fragment ${f.ast} does not contain its tab`);
  if (f.guardBox && f.guardX !== undefined && f.guardY !== undefined) {
    const guardLeft = f.guardX - f.guardBox.width / 2;
    const guardTop = f.guardY - f.guardBox.height / 2;
    if (
      guardLeft < f.tabRect.x + f.tabRect.width - EPS &&
      guardTop < f.tabRect.y + f.tabRect.height - EPS
    ) {
      out.push(`fragment ${f.ast} guard overlaps its tab`);
    }
  }
  for (const sec of f.sections) {
    if (!within(sec.y, f.rect.y, f.rect.y + f.rect.height)) {
      out.push(`fragment ${f.ast} section divider at ${sec.y} is outside its frame`);
    }
  }
}

function checkFrameContainment(
  ast: string,
  frame: Rect,
  innerAsts: readonly string[],
  rectsOf: ReadonlyMap<string, Rect[]>,
  keywordReturns: ReadonlyMap<string, MessageLayout>,
  out: string[]
): void {
  for (const childAst of innerAsts) {
    const childRects = rectsOf.get(childAst);
    if (!childRects) continue;
    const returned = keywordReturns.get(childAst);
    // A keyword return can point to a caller outside the fragment's local
    // participants. Its source and the visible row must still be inside.
    const canExit =
      returned &&
      within(returned.fromX, frame.x, frame.x + frame.width) &&
      within(returned.y, frame.y, frame.y + frame.height);
    const escapedCount = childRects.filter((r) => {
      if (rectContains(frame, r)) return false;
      return (
        !canExit ||
        !within(r.y, frame.y, frame.y + frame.height) ||
        !within(r.y + r.height, frame.y, frame.y + frame.height)
      );
    }).length;
    if (escapedCount > 0) {
      out.push(
        ...Array.from(
          { length: escapedCount },
          () => `fragment ${ast} does not contain ${childAst}`
        )
      );
    }
  }
}

function checkFragments(
  model: ZenumlModel,
  layout: ZenumlLayout,
  rectsOf: ReadonlyMap<string, Rect[]>,
  keywordReturns: ReadonlyMap<string, MessageLayout>,
  out: string[]
): void {
  for (const [ast, inner] of collectFragments(model.statements)) {
    const frame = rectsOf.get(ast)?.[0];
    if (frame) checkFrameContainment(ast, frame, inner, rectsOf, keywordReturns, out);
  }
  for (const f of layout.fragments) checkFragmentParts(f, out);
}

function checkTitle(layout: ZenumlLayout, out: string[]): void {
  const title = layout.title;
  if (!title?.tabRect) return;
  const frame: Rect = { x: 0, y: 0, width: layout.bounds.width, height: layout.bounds.height };
  if (!rectContains(frame, title.tabRect)) {
    out.push('diagram frame does not contain title tab');
  }
  const textRect: Rect = {
    x: 5,
    y: title.y - title.box.height / 2,
    width: title.box.width,
    height: title.box.height,
  };
  if (!rectContains(title.tabRect, textRect)) {
    out.push('title tab does not contain title text');
  }
}

function checkComments(layout: ZenumlLayout, out: string[]): void {
  for (const c of layout.comments) {
    for (const p of layout.participants) {
      const box: Rect = { x: p.x, y: p.topY, width: p.width, height: p.height };
      if (rectsOverlap(c.rect, box)) {
        out.push(`comment ${c.ast} overlaps participant box of ${p.id}`);
      }
    }
  }
}

/** Returns every layout invariant violated by `layout`; empty when all hold. */
export function zenumlLayoutViolations(
  model: ZenumlModel,
  layout: ZenumlLayout,
  _config?: Readonly<Record<string, unknown>>
): string[] {
  const out: string[] = [];
  nonFinite(layout, 'layout', out);
  if (layout.bounds.width <= 0 || layout.bounds.height <= 0) {
    out.push('layout bounds must have positive width and height');
  }

  const parts = new Map(layout.participants.map((p) => [p.id, p]));
  const rectsOf = new Map<string, Rect[]>();
  const addRects = (ast: string, rects: Rect[]): void => {
    const existing = rectsOf.get(ast);
    if (existing) existing.push(...rects);
    else rectsOf.set(ast, [...rects]);
  };
  for (const msg of layout.messages) addRects(msg.ast, messageBounds(msg));
  for (const f of layout.fragments) addRects(f.ast, [f.rect]);
  for (const r of layout.refs) addRects(r.ast, [r.rect]);
  for (const d of layout.dividers) addRects(d.ast, [d.labelRect]);

  const keywordReturnIds = new Set<string>();
  for (const stmt of collectStatements(model.statements)) {
    if (!rectsOf.has(stmt.ast)) out.push(`statement ${stmt.ast} was not laid out`);
    if (layout.units === 'px' && stmt.kind === 'return' && !stmt.explicitArrow) {
      keywordReturnIds.add(stmt.ast);
    }
  }
  const keywordReturns = new Map(
    layout.messages.filter((msg) => keywordReturnIds.has(msg.ast)).map((msg) => [msg.ast, msg])
  );

  checkParticipants(model, layout, out);
  checkMessages(layout, parts, out);
  checkActivations(layout, parts, out);
  checkFragments(model, layout, rectsOf, keywordReturns, out);
  checkComments(layout, out);
  checkTitle(layout, out);

  return out;
}
