import type { FlowModel } from './parser/index.ts';

/**
 * Every text the layout lays out as a label (`DiagramPlugin.labels`, D178): node texts, edge
 * texts, subgraph titles and notes, as written. Tooltips and URLs are not labels.
 */
export function flowchartLabels(model: FlowModel): readonly string[] {
  return [
    ...model.vertices.map((v) => v.text),
    ...model.edges.map((e) => e.text),
    ...model.subgraphs.map((s) => s.title),
    ...model.notes.map((n) => n.text),
  ];
}

/**
 * Every icon the layout draws outside labels (`DiagramPlugin.icons`, D293): icon shapes'
 * `icon`, as written. Icons in labels are in {@link flowchartLabels}.
 */
export function flowchartIcons(model: FlowModel): readonly string[] {
  return model.vertices.flatMap((v) => (v.icon === undefined ? [] : [v.icon]));
}
