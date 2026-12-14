import type { TextRenderContext } from '@mermaid-js/core';
import { asciiOptions, Canvas, cellWidth, drawText } from '@mermaid-js/core/ascii';
import { finish, glyphSetOf } from '@mermaid-js/shared/ascii';
import type { GitLayout } from './layout/types.ts';
import type { GitCommit, GitModel } from './model.ts';
import { Rails } from './ascii/rails.ts';

function symbol(commit: GitCommit, unicode: boolean): string {
  const marks = unicode ? ['●', '○', '◆', '◎', '★'] : ['o', 'O', '*', 'M', 'P'];
  return marks[['NORMAL', 'REVERSE', 'HIGHLIGHT', 'MERGE', 'CHERRY_PICK'].indexOf(commit.type)]!;
}

function routes(
  model: GitModel,
  layout: GitLayout,
  project: (t: number, l: number) => { x: number; y: number },
  time: (i: number) => number
): Rails {
  const indices = new Map(model.commits.map((c, i) => [c.id, i]));
  const rails = new Rails();
  let track = layout.lanes.length * 2;
  for (const [i, commit] of model.commits.entries()) {
    const to = time(i),
      lane = layout.commits[i]!.lane;
    for (const parent of commit.parents) {
      const j = indices.get(parent);
      if (j === undefined) continue;
      const from = time(j),
        source = layout.commits[j]!.lane;
      const points =
        source === lane && j + 1 === i
          ? [project(from, source * 2), project(to, lane * 2)]
          : [
              project(from, source * 2),
              project(from + 1, source * 2),
              project(from + 1, track),
              project(to - 1, track),
              project(to - 1, lane * 2),
              project(to, lane * 2),
            ];
      rails.path(points, j, lane);
      if (points.length > 2) track++;
    }
  }
  return rails;
}

function relationLabel(commit: GitCommit): string {
  if (commit.type === 'MERGE') return '  merge ' + commit.parents.join(' + ');
  if (commit.type === 'CHERRY_PICK')
    return '  pick ' + commit.parents.at(-1) + ' onto ' + (commit.parents[0] ?? '');
  return '';
}

function legend(canvas: Canvas, model: GitModel, layout: GitLayout): void {
  let y = canvas.rows + 1;
  if (model.direction !== 'LR')
    for (const [i, lane] of layout.lanes.entries()) {
      if (canvas.ownership) canvas.ownership.owner = { role: 'axis', series: i };
      drawText(canvas, 0, y++, 'Lane ' + String(i + 1) + '  ' + lane.branch);
    }
  for (const [i, commit] of model.commits.entries()) {
    if (canvas.ownership)
      canvas.ownership.owner = { role: 'label', series: layout.commits[i]!.lane };
    const detail = relationLabel(commit);
    const label =
      String(i + 1) + '  ' + commit.id + commit.tags.map((t) => ' [' + t + ']').join('') + detail;
    drawText(canvas, 0, y, label);
    y += label.split('\n').length;
  }
}

export function ascii(model: GitModel, layout: GitLayout, ctx: TextRenderContext): string {
  const glyphs = glyphSetOf(ctx.config);
  const lr = model.direction === 'LR';
  const compact = asciiOptions(ctx.config).maxWidth !== undefined;
  const nameWidth = Math.max(0, ...layout.lanes.map((lane) => cellWidth(lane.branch)));
  const digits = String(model.commits.length).length;
  const time = (i: number) => 2 + i * Math.max(digits + 1, compact ? 3 : 4);
  const timeEnd = time(Math.max(0, model.commits.length - 1));
  const project = (t: number, l: number) =>
    lr
      ? { x: nameWidth + 1 + t, y: 2 + l }
      : { x: digits + 2 + l, y: 2 + (model.direction === 'BT' ? timeEnd + 2 - t : t) };
  const canvas = new Canvas(0, 0, ctx.styleCells);
  routes(model, layout, project, time).draw(canvas, glyphs);
  for (const [i, lane] of layout.lanes.entries()) {
    const origin = project(0, 2 * i);
    if (canvas.ownership) canvas.ownership.owner = { role: 'axis', series: i };
    if (lr) drawText(canvas, 0, origin.y, lane.branch);
    else drawText(canvas, origin.x, 0, String(i + 1));
  }
  for (const [i, commit] of model.commits.entries()) {
    const lane = layout.commits[i]!.lane;
    const at = project(time(i), 2 * lane);
    if (canvas.ownership) canvas.ownership.owner = { role: 'label' };
    drawText(canvas, lr ? at.x : 0, lr ? 0 : at.y, String(i + 1));
    if (canvas.ownership) canvas.ownership.owner = { role: 'series', series: lane };
    canvas.set(at.x, at.y, symbol(commit, glyphs.name === 'unicode'));
  }
  legend(canvas, model, layout);
  return finish(canvas, model.title, asciiOptions(ctx.config).maxWidth, ctx);
}
