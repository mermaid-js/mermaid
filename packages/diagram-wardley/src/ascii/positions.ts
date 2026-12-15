import type { TextRenderContext } from '@mermaid-js/core';
import { layoutLabel, type MeasuredLabel } from '@mermaid-js/core/text';
import { readLabel } from '@mermaid-js/core/text/markdown-warning';
import type { Point, WardleyLayout } from '../layout/types.ts';
import type { WardleyLabel, WardleyModel } from '../model.ts';

export interface Mark extends Point {
  id: string;
  label: MeasuredLabel;
  kind: string;
  style: string;
}
export function measureLabel(
  label: WardleyLabel,
  layout: WardleyLayout,
  ctx: TextRenderContext
): MeasuredLabel {
  const source = readLabel(label.text, { markdown: label.markdown }, ctx);
  return layoutLabel(source.text, layout.fonts.note, Infinity, ctx.measurer, {
    ...source,
    ...(ctx.inline && { inline: ctx.inline }),
  });
}

export function marksOf(
  model: WardleyModel,
  layout: WardleyLayout,
  ctx: TextRenderContext
): Mark[] {
  const measure = (s: WardleyLabel) => measureLabel(s, layout, ctx);
  const points: Mark[] = model.nodes.map((n, i) => ({
    x: n.x,
    y: n.y,
    id: n.astId,
    label: layout.nodes[i]!.label.label,
    kind: [n.className, n.sourceStrategy, n.inertia ? 'inertia' : ''].filter(Boolean).join(', '),
    style: 'wardleyComponentStroke',
  }));
  model.trends.forEach((t) =>
    points.push({
      x: t.targetX,
      y: t.targetY,
      id: t.astId,
      label: measure({ text: t.nodeId }),
      kind: 'evolution destination',
      style: 'wardleyEvolutionStroke',
    })
  );
  model.annotations.forEach((a) =>
    points.push({
      ...a,
      id: a.astId,
      label: measure(a.drawn),
      kind: 'annotation ' + a.number,
      style: 'wardleyAnnotationStroke',
    })
  );
  model.notes.forEach((n) =>
    points.push({
      ...n,
      id: n.astId,
      label: measure(n.drawn),
      kind: 'note',
      style: 'wardleyAnnotationStroke',
    })
  );
  for (const [kind, list] of [
    ['accelerator', model.accelerators],
    ['deaccelerator', model.deaccelerators],
  ] as const) {
    list.forEach((a) =>
      points.push({
        ...a,
        id: a.astId,
        label: measure(a.drawn),
        kind,
        style: 'wardleyEvolutionStroke',
      })
    );
  }
  return points;
}
export interface Group extends Point {
  key: string;
  marks: Mark[];
}
export interface Reference {
  key: string;
  group: Group;
  mark: Mark;
}
export function groupMarks(
  marks: Mark[],
  width: number,
  top: number,
  rows: number
): { groups: Map<string, Group>; refs: Map<string, Reference> } {
  const groups = new Map<string, Group>();
  const stride = 1 + String(marks.length).length;
  const slots = Math.max(1, Math.floor((width - stride - 2) / stride));
  for (const mark of marks) {
    const x = 2 + stride * Math.round((slots * mark.x) / 100);
    const y = top + Math.round(rows * (1 - mark.y / 100));
    const pos = x + ',' + y;
    const group = groups.get(pos) ?? { x, y, key: String(groups.size + 1), marks: [] };
    group.marks.push(mark);
    groups.set(pos, group);
  }
  const refs = new Map<string, Reference>();
  for (const group of groups.values())
    group.marks.forEach((mark, i) => {
      const key = group.marks.length === 1 ? group.key : group.key + '.' + String(i + 1);
      refs.set(mark.id, { group, key, mark });
    });
  return { groups, refs };
}
