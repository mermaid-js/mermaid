/**
 * The v13 side of flowchart parity: the flowchart plugin's parse and the normaliser from its
 * `FlowModel` to the {@link FlowSnapshot} that `v12.ts` takes from mermaid@12's FlowDB.
 *
 * One difference is bridged here instead of being a divergence: v12 stored click URLs after
 * `@braintree/sanitize-url` (it is not `loose` from diagram text), while v13 keeps the URL as
 * written and checks it when SVG is written. The normaliser applies v12's sanitiser to the
 * v13 URL, so the comparison checks that both read the same URL.
 *
 * A second is bridged on v12's side ({@link bridgeFlowchartV12}): #1368's reading of a
 * shape-data label with no `labelType` (`../shape-data-labels.ts`).
 */
import { sanitizeUrl } from '@braintree/sanitize-url';
import { detectFlowchart, parseFlowchart } from '@mermaid-js/diagram-flowchart/testing';
import type { FlowModel } from '@mermaid-js/diagram-flowchart/testing';
import { modelOrThrow } from '../parity-parse.ts';
import { readUntypedDataLabel, untypedDataLabels } from '../shape-data-labels.ts';
import type { DiagramAdapter } from '../types.ts';
import { FLOWCHART_V12_TYPES, flowchartV12Snapshot } from './v12.ts';
import type { FlowSnapshot } from './v12.ts';

export function flowchartV13Snapshot(model: FlowModel): FlowSnapshot {
  const tips = new Map(model.tooltips);
  const tooltips: [string, string][] = [];
  for (const v of model.vertices) {
    const tip = tips.get(v.id);
    if (tip !== undefined) tooltips.push([v.id, tip]);
  }
  return {
    direction: model.direction,
    accTitle: model.accTitle,
    accDescr: model.accDescr,
    vertices: model.vertices.map((v) => ({
      id: v.id,
      text: v.text,
      type: v.type,
      labelType: v.labelType,
      styles: [...v.styles],
      classes: [...v.classes],
      link: v.link ? sanitizeUrl(v.link) : undefined,
      linkTarget: v.linkTarget,
      props: { ...v.props },
      dir: v.dir,
    })),
    edges: model.edges.map((e) => ({
      start: e.start,
      end: e.end,
      type: e.type,
      stroke: e.stroke,
      length: e.length,
      text: e.text,
      labelType: e.labelType,
      id: e.id,
      classes: [...e.classes],
      style: e.style ? [...e.style] : undefined,
      interpolate: e.interpolate,
    })),
    classes: model.classes.map((c) => ({
      id: c.id,
      styles: [...c.styles],
      textStyles: [...c.textStyles],
    })),
    subGraphs: model.subgraphs.map((s) => ({
      id: s.id,
      title: s.title,
      nodes: [...s.nodes].sort(),
      dir: s.dir,
      classes: [...s.classes],
    })),
    tooltips,
  };
}

/**
 * v12's snapshot with #1368's shape-data label rule (#1432, #1548): a vertex whose last label
 * was `@{ label }` with no `labelType`, and that v12 read as that label in markdown, takes the
 * label and label type #1368 gives it. Every other vertex and field is left as v12 read it.
 */
export function bridgeFlowchartV12(v12: FlowSnapshot, source: string): FlowSnapshot {
  if (!source.includes('@{')) return v12;
  const labels = untypedDataLabels(source, parseFlowchart(source).ast);
  if (labels.size === 0) return v12;
  const vertices = v12.vertices.map((v) =>
    v.labelType === 'markdown' && v.text !== undefined && labels.get(v.id) === v.text
      ? { ...v, ...readUntypedDataLabel(v.text) }
      : v
  );
  return { ...v12, vertices };
}

/** v13 parse for parity: the model, or a throw carrying the first error diagnostic. */
export const parseFlowchartForParity = (text: string): FlowModel =>
  modelOrThrow(parseFlowchart(text));

export const flowchartAdapter: DiagramAdapter<FlowModel> = {
  id: 'flowchart',
  v12Types: FLOWCHART_V12_TYPES,
  detect: (text) => detectFlowchart(text) !== undefined,
  parse: parseFlowchartForParity,
  normaliseV13: flowchartV13Snapshot,
  normaliseV12: flowchartV12Snapshot,
  bridgeV12: (v12, source) => bridgeFlowchartV12(v12 as FlowSnapshot, source),
};
