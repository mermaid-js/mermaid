/**
 * What the agentflow layout spec (`layout.spec.ts`) compares with v12, for the capture
 * (`layout-capture.ts`, D863, #1615): the nodes and edges of v12's `getData()`, by id, as v12
 * wrote them (the spec decodes v12's entity placeholders).
 */
import type { LayoutCapture } from '../layout-capture.ts';
import type { CorpusItem } from '../types.ts';
import { agentflowCases, agentflowCorpus } from './corpus.ts';

/** v12's answer for a source: the ids of the nodes it drew and each edge's ends, or a rejection. */
export type AgentflowV12 =
  | { accepted: false }
  | { accepted: true; nodes: string[]; edges: [start: string, end: string][] };

/** The sources the spec lays out (those v13 parses without an error). */
export const agentflowLayoutCorpus = async (): Promise<CorpusItem[]> => [
  ...(await agentflowCorpus()),
  ...agentflowCases(),
];

interface AgentflowDbV12 {
  getData(): { nodes: { id: string }[]; edges: { start: string; end: string }[] };
}

export const layoutCapture = {
  runs: [{ items: agentflowLayoutCorpus }],
  async v12(item, oracle) {
    const v12 = await oracle.parse(item.source);
    if (!v12.accepted) return { accepted: false };
    const data = (v12.db as AgentflowDbV12).getData();
    return {
      accepted: true,
      nodes: data.nodes.map((n) => n.id),
      edges: data.edges.map((e) => [e.start, e.end]),
    };
  },
} satisfies LayoutCapture;
