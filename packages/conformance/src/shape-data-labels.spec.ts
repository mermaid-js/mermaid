/**
 * #1548: the parity bridge for #1368's shape-data label rule (`shape-data-labels.ts`) forgives
 * exactly that rule. With it a source whose only difference from v12 is a shape-data label
 * with no `labelType` agrees; a wrong label type anywhere else, or any other wrong field, is
 * still a difference.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { parseFlowchart } from '@mermaid-js/diagram-flowchart';
import { agentflowV12Snapshot } from './agentflow/v12.ts';
import type { AgentflowSnapshot } from './agentflow/v12.ts';
import {
  agentflowV13Snapshot,
  bridgeAgentflowV12,
  parseAgentflowForParity,
} from './agentflow/v13.ts';
import { flowchartV12Snapshot } from './flowchart/v12.ts';
import type { FlowSnapshot, FlowVertexSnapshot } from './flowchart/v12.ts';
import {
  bridgeFlowchartV12,
  flowchartV13Snapshot,
  parseFlowchartForParity,
} from './flowchart/v13.ts';
import { loadOracle } from './oracle.ts';
import type { Oracle } from './oracle.ts';
import { diffPaths } from './runner.ts';
import { untypedDataLabels } from './shape-data-labels.ts';

let oracle: Oracle;
beforeAll(async () => {
  oracle = await loadOracle();
});

async function v12Of(source: string): Promise<unknown> {
  const r = await oracle.parse(source);
  if (!r.accepted) throw new Error(`v12 rejects ${source}: ${r.error}`);
  return r.db;
}

/**
 * Where v13's flowchart snapshot of `source`, changed by `tamper`, differs from v12's after the
 * bridge (or before it, with `bridge: false`).
 */
async function flowDiff(
  source: string,
  tamper: (v13: FlowSnapshot) => void = () => undefined,
  bridge = true
): Promise<string[]> {
  const v12 = flowchartV12Snapshot(await v12Of(source));
  const v13 = flowchartV13Snapshot(parseFlowchartForParity(source));
  tamper(v13);
  return diffPaths(bridge ? bridgeFlowchartV12(v12, source) : v12, v13, '', 50);
}

const vertex = (s: FlowSnapshot, id: string): FlowVertexSnapshot => {
  const v = s.vertices.find((x) => x.id === id);
  if (!v) throw new Error(`no vertex ${id}`);
  return v;
};

describe('the shape-data label bridge (#1548)', () => {
  it('forgives a shape-data label with no labelType, and only with the bridge', async () => {
    const plain = 'flowchart LR\n  A@{ label: "data **b**" } --> B';
    expect(await flowDiff(plain, undefined, false)).toEqual(['vertices[0].labelType']);
    expect(await flowDiff(plain)).toEqual([]);
    const md = 'flowchart LR\n  A@{ label: "`data **b**`" } --> B';
    expect(await flowDiff(md, undefined, false)).toEqual(['vertices[0].text']);
    expect(await flowDiff(md)).toEqual([]);
  });

  it('reads blocks back to back, a string over two lines and a directive as v12 did', async () => {
    const sources = [
      'flowchart TB\nF@{ shape: rect, }@{ label: x } --> b',
      'flowchart TB\n  A@{\n    label: "one\n      two"\n  }\n',
      'flowchart TB\n  A@{ label: "`sha%%{init: {}}%%pe`" }',
    ];
    for (const src of sources) {
      expect(await flowDiff(src, undefined, false)).not.toEqual([]);
      expect(await flowDiff(src)).toEqual([]);
    }
  });

  it('does not forgive a wrong labelType on a bracket label', async () => {
    const src = 'flowchart LR\n  A["`md`"] --> B["plain"]\n  C@{ label: "data" }';
    expect(await flowDiff(src)).toEqual([]);
    expect(
      await flowDiff(src, (s) => {
        vertex(s, 'A').labelType = 'text';
        vertex(s, 'B').labelType = 'markdown';
      })
    ).toEqual(['vertices[0].labelType', 'vertices[1].labelType']);
  });

  it('does not forgive a bracket label that came after the shape-data one', async () => {
    // Z keeps the bridge at work on the source.
    const src = 'flowchart LR\n  A@{ label: "data" }\n  A["`md`"]\n  Z@{ label: "z" }';
    expect(await flowDiff(src)).toEqual([]);
    expect(await flowDiff(src, (s) => void (vertex(s, 'A').labelType = 'text'))).toEqual([
      'vertices[0].labelType',
    ]);
  });

  it('does not forgive a shape-data label with a labelType', async () => {
    for (const type of ['markdown', 'string', 'text']) {
      const src = `flowchart LR\n  A@{ label: "data", labelType: "${type}" }\n  Z@{ label: "z" }`;
      expect(await flowDiff(src)).toEqual([]);
      const other = type === 'text' ? 'markdown' : 'text';
      expect(await flowDiff(src, (s) => void (vertex(s, 'A').labelType = other))).toEqual([
        'vertices[0].labelType',
      ]);
    }
  });

  it('does not forgive any other field of a bridged vertex, nor of the model', async () => {
    const src = 'flowchart LR\n  A@{ label: "data", shape: rounded } -- "e" --> B';
    expect(await flowDiff(src)).toEqual([]);
    const cases: [(s: FlowSnapshot) => void, string][] = [
      [(s) => void (vertex(s, 'A').text = 'other'), 'vertices[0].text'],
      [(s) => void (vertex(s, 'A').type = 'rect'), 'vertices[0].type'],
      [(s) => void vertex(s, 'A').classes.push('c'), 'vertices[0].classes.length'],
      [(s) => void (s.edges[0]!.labelType = 'markdown'), 'edges[0].labelType'],
      [(s) => void (s.direction = 'TB'), 'direction'],
    ];
    for (const [tamper, path] of cases) expect(await flowDiff(src, tamper)).toEqual([path]);
  });

  it('finds the vertices from the source', () => {
    const labels = (src: string) => untypedDataLabels(src, parseFlowchart(src).ast);
    expect(
      labels('flowchart LR\n  A@{ label: "x" } & B@{ label: 2 }\n  C@{ shape: rect }')
    ).toEqual(new Map([['A', 'x']]));
    expect(labels('flowchart LR\n  A@{ label: "x" }\n  A["y"]')).toEqual(new Map());
    expect(labels('flowchart LR\n  A@{ label: "x" }\n  A@{ label: "y", labelType: text }')).toEqual(
      new Map()
    );
    expect(labels('flowchart LR\n  A@{ label: "x" }\n  A@{ shape: rect }')).toEqual(
      new Map([['A', 'x']])
    );
    expect(labels('flowchart LR\n  subgraph S\n    A@{ label: "x" }\n  end')).toEqual(
      new Map([['A', 'x']])
    );
  });
});

describe('the shape-data label bridge in agentflow (#1548)', () => {
  async function afDiff(
    source: string,
    tamper: (v13: AgentflowSnapshot) => void = () => undefined
  ): Promise<string[]> {
    const v12 = agentflowV12Snapshot(await v12Of(source));
    const v13 = agentflowV13Snapshot(parseAgentflowForParity(source));
    tamper(v13);
    return diffPaths(bridgeAgentflowV12(v12, source), v13, '', 50);
  }
  const label = (s: AgentflowSnapshot, id: string) =>
    s.vertices.find((v) => (v as { id: string }).id === id) as { label: string };

  it('forgives the backticks of a markdown string and nothing else', async () => {
    const src = 'agentflow-beta TB\n  A["`md`"] --> C\n  C@{ label: "`data`" }';
    expect(await afDiff(src)).toEqual([]);
    const diff = await afDiff(src, (s) => {
      label(s, 'A').label = '`md`';
      label(s, 'C').label = 'other';
    });
    expect(diff).toHaveLength(2);
    expect(diff.every((p) => /^vertices\[\d+\]\.label$/.test(p))).toBe(true);
  });
});
