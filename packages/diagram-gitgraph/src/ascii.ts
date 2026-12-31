import { gitColours, own, type GitOwners } from './ascii/colours.ts';
import { decodeEntities } from '@mermaid-js/core/text';
import type { TextRenderContext } from '@mermaid-js/core';
import { asciiOptions, Canvas, cellWidth, drawText } from '@mermaid-js/core/ascii';
import {
  droppedFeatures,
  finish,
  glyphSetOf,
  warnTextAccessibility,
} from '@mermaid-js/shared/ascii';
import type { GitLayout } from './layout/types.ts';
import type { GitCommit, GitModel } from './model.ts';
import { Rails } from './ascii/rails.ts';

function symbol(commit: GitCommit, unicode: boolean): string {
  const marks = unicode ? ['●', '○', '◆', '◎', '★'] : ['o', 'O', '*', 'M', 'P'];
  const type = commit.customType ?? commit.type;
  return marks[['NORMAL', 'REVERSE', 'HIGHLIGHT', 'MERGE', 'CHERRY_PICK'].indexOf(type)]!;
}

function routes(
  layout: GitLayout,
  project: (t: number, l: number) => { x: number; y: number },
  time: (i: number) => number,
  laneRows: readonly number[],
  maxWork: number
): Rails {
  const indices = new Map(layout.commits.map((c, i) => [c.id, i]));
  const rails = new Rails(maxWork);
  const trackEnds: number[] = [];
  const firstTrack = laneRows.at(-1)!;
  // Layout has already removed self-parents and repeated parents (D264).
  for (const arrow of layout.arrows) {
    const parent = indices.get(arrow.from)!;
    const child = indices.get(arrow.to)!;
    const from = time(parent);
    const to = time(child);
    const source = layout.commits[parent]!.lane;
    const lane = layout.commits[child]!.lane;
    if (source === lane && parent + 1 === child) {
      rails.path([project(from, laneRows[source]!), project(to, laneRows[lane]!)], parent, lane);
      continue;
    }
    // A replaced commit ID can place the parent after the child. Keep shared endpoints separate.
    const start = Math.min(from, to);
    const free = trackEnds.findIndex((end) => end < start);
    const slot = free < 0 ? trackEnds.length : free;
    trackEnds[slot] = Math.max(from, to);
    const track = firstTrack + slot;
    rails.path(
      [
        project(from, laneRows[source]!),
        project(from + 1, laneRows[source]!),
        project(from + 1, track),
        project(to - 1, track),
        project(to - 1, laneRows[lane]!),
        project(to, laneRows[lane]!),
      ],
      parent,
      lane
    );
  }
  return rails;
}

function relationLabel(commit: GitCommit): string {
  if (commit.type === 'MERGE') return '  merge ' + commit.parents.map(decodeEntities).join(' + ');
  if (commit.type === 'CHERRY_PICK')
    return (
      '  pick ' +
      decodeEntities(commit.parents.at(-1) ?? '') +
      ' onto ' +
      decodeEntities(commit.parents[0] ?? '')
    );
  return '';
}

function legend(canvas: Canvas, model: GitModel, layout: GitLayout, owner?: GitOwners): void {
  let y = canvas.rows + 1;
  if (model.direction !== 'LR')
    for (const [i, lane] of layout.lanes.entries()) {
      own(canvas, owner, 'axis', i);
      const name = decodeEntities(lane.branch);
      drawText(canvas, 0, y, 'Lane ' + String(i + 1) + '  ' + name);
      y += name.split('\n').length;
    }
  for (const [i, commit] of model.commits.entries()) {
    own(canvas, owner, 'label', layout.commits[i]!.lane);
    const detail = relationLabel(commit);
    const label =
      String(i + 1) +
      '  ' +
      decodeEntities(commit.id) +
      commit.tags.map((t) => ' [' + decodeEntities(t) + ']').join('') +
      detail;
    drawText(canvas, 0, y, label);
    y += label.split('\n').length;
  }
}

function laneSpacing(layout: GitLayout, horizontal: boolean) {
  const laneRows = [0];
  const columnWidth = String(layout.lanes.length).length + 1;
  let nameWidth = 0;
  for (const lane of layout.lanes) {
    const lines = decodeEntities(lane.branch).split('\n');
    nameWidth = Math.max(nameWidth, ...lines.map(cellWidth));
    laneRows.push(laneRows.at(-1)! + (horizontal ? Math.max(2, lines.length + 1) : columnWidth));
  }
  return { laneRows, nameWidth };
}

export function ascii(model: GitModel, layout: GitLayout, ctx: TextRenderContext): string {
  warnTextAccessibility(model, ctx);
  const drops = droppedFeatures({ link: 'links and tooltips' }, { link: ['Click'] });
  for (const link of model.links) drops.add('link', link.astId);
  for (const warning of drops.warnings(ctx.ast)) ctx.warn(warning);
  const glyphs = glyphSetOf(ctx.config);
  const lr = model.direction === 'LR';
  const compact = asciiOptions(ctx.config).maxWidth !== undefined;
  const { laneRows, nameWidth } = laneSpacing(layout, lr);
  const digits = String(model.commits.length).length;
  const time = (i: number) => 2 + i * Math.max(digits + 1, compact ? 3 : 4);
  const timeEnd = time(Math.max(0, model.commits.length - 1));
  const project = (t: number, l: number) =>
    lr
      ? { x: nameWidth + 1 + t, y: 2 + l }
      : { x: digits + 2 + l, y: 2 + (model.direction === 'BT' ? timeEnd + 2 - t : t) };
  const canvas = new Canvas(0, 0, ctx.styleCells, ctx.limits.maxLayoutWork);
  const { owners, title } = gitColours(ctx, model, layout);
  const owner = ctx.styleCells && owners;
  routes(layout, project, time, laneRows, ctx.limits.maxLayoutWork).draw(canvas, glyphs, owner);
  for (const [i, lane] of layout.lanes.entries()) {
    const origin = project(0, laneRows[i]!);
    own(canvas, owner, 'axis', i);
    if (lr) drawText(canvas, 0, origin.y, decodeEntities(lane.branch));
    else drawText(canvas, origin.x, 0, String(i + 1));
  }
  for (const [i, commit] of model.commits.entries()) {
    const lane = layout.commits[i]!.lane;
    const at = project(time(i), laneRows[lane]!);
    if (canvas.ownership) canvas.ownership.owner = { role: 'label' };
    drawText(canvas, lr ? at.x : 0, lr ? 0 : at.y, String(i + 1));
    own(canvas, owner, 'series', lane);
    canvas.set(at.x, at.y, symbol(commit, glyphs.name === 'unicode'));
  }
  legend(canvas, model, layout, owner);
  return finish(canvas, model.title, asciiOptions(ctx.config).maxWidth, ctx, title);
}
