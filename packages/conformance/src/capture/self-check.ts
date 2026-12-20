/**
 * The model capturer's self-check (#1611): before `pnpm capture:v12` writes a line, it reads
 * these sources with v12 and their adapter, as the `model` kind does, and stops if one gives
 * other than the model written here. It was `flowchart/v12.spec.ts`, which tested the flowchart
 * DB snapshot (`flowchart/v12.ts`) against a live v12. The sources are also capture items
 * (`flowchart/model-capture.ts`), and `self-check.spec.ts` checks the captured models the same
 * way. It goes with the command at 13.0 (#1619).
 */
import { flowchartAdapter } from '../flowchart/v13.ts';
import type { Oracle } from '../oracle.ts';
import { diffPaths } from '../runner.ts';
import type { CorpusItem, DiagramAdapter } from '../types.ts';
import { v12AdapterModel } from './capture.ts';

/** One case: a source, the adapter that reads it, and what its v12 model must be. */
export interface SelfCheckCase extends CorpusItem {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- adapters of any model type (D863)
  adapter: DiagramAdapter<any>;
  /** Where `model` is not right, as paths or sentences; empty when it is. */
  check(model: unknown): string[];
}

const equals =
  (expected: unknown) =>
  (model: unknown): string[] =>
    diffPaths(expected, model, '', 20);

export const SELF_CHECK: readonly SelfCheckCase[] = [
  {
    // Vertices, edges, classes, subgraphs, tooltips and acc fields.
    id: 'self-check/flowchart-snapshot',
    adapter: flowchartAdapter,
    source: [
      'flowchart LR',
      '  accTitle: Title',
      '  accDescr: Description',
      '  A["#quot;q#quot; & #9829;"] -->|hi| B((round))',
      '  classDef hot fill:#f00,color:#fff',
      '  class B hot',
      '  subgraph S [Group]',
      '    direction TB',
      '    B',
      '  end',
      '  click A "https://example.com" "tip" _blank',
    ].join('\n'),
    check: equals({
      direction: 'LR',
      accTitle: 'Title',
      accDescr: 'Description',
      vertices: [
        {
          id: 'A',
          text: '&quot;q&quot; & &#9829;',
          type: 'square',
          labelType: 'string',
          styles: [],
          // v12 adds `clickable` for click statements and normalises the URL.
          classes: ['clickable'],
          link: 'https://example.com/',
          linkTarget: '_blank',
          props: {},
          dir: undefined,
        },
        {
          id: 'B',
          text: 'round',
          type: 'circle',
          labelType: 'text',
          styles: [],
          classes: ['hot'],
          link: undefined,
          linkTarget: undefined,
          props: {},
          dir: undefined,
        },
      ],
      edges: [
        {
          start: 'A',
          end: 'B',
          type: 'arrow_point',
          stroke: 'normal',
          length: 1,
          text: 'hi',
          labelType: 'text',
          id: 'L_A_B_0',
          classes: [],
          style: undefined,
          interpolate: undefined,
        },
      ],
      classes: [{ id: 'hot', styles: ['fill:#f00', 'color:#fff'], textStyles: ['color:#fff'] }],
      subGraphs: [{ id: 'S', title: 'Group', nodes: ['B'], dir: 'TB', classes: [] }],
      tooltips: [['A', 'tip']],
    }),
  },
  {
    // Vertices keep their insertion order.
    id: 'self-check/flowchart-vertex-order',
    adapter: flowchartAdapter,
    source: 'graph TD\n  z --> a\n  m',
    check(model: unknown): string[] {
      const ids = (model as { vertices: { id: string }[] }).vertices.map((v) => v.id);
      return ids.join() === 'z,a,m' ? [] : [`vertex order ${ids.join()}, not z,a,m`];
    },
  },
];

/** Every way `model` (`undefined`: none) is wrong for case `c`, each prefixed with its id. */
export function selfCheckProblems(c: SelfCheckCase, model: unknown): string[] {
  if (model === undefined) return [`${c.id}: no model by ${c.adapter.id}`];
  return c.check(model).map((p) => `${c.id}: ${p}`);
}

/** Every way the live capturer's models of {@link SELF_CHECK} are wrong; empty when right. */
export async function checkModelCapturer(oracle: Oracle): Promise<string[]> {
  const problems: string[] = [];
  for (const c of SELF_CHECK) {
    const result = await v12AdapterModel(c.adapter, c.source, oracle);
    if ('error' in result) problems.push(`${c.id}: v12 rejects it: ${result.error}`);
    else problems.push(...selfCheckProblems(c, result.model));
  }
  return problems;
}
