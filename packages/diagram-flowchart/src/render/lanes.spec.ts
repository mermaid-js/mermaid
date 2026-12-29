/**
 * Swimlane warnings (D536): a node or subgraph listed in two lanes, and a subgraph nested in a
 * lane. These branches live in `lanes.ts`, which a plain flowchart never loads.
 */
import { describe, expect, it } from 'vitest';
import { CORE_DEFAULTS, resolveConfig } from '@mermaid-js/core/config';
import { swimlane } from '@mermaid-js/core/layout/swimlane';
import { preprocess } from '@mermaid-js/core/preprocess';
import { tableMeasurer } from '@mermaid-js/core/text';
import { createTheme, loadTheme } from '@mermaid-js/core/theme';
import { flowchartConfigDefaults } from '../generated/config-defaults.ts';
import { parseFlowchart } from '../parser/index.ts';
import { makeLanes } from '../lanes.ts';
import type { FlowRenderContext, FlowWarning } from './context.ts';
import { layoutFlowchart } from './render.ts';

async function warningsOf(src: string): Promise<FlowWarning[]> {
  const pre = preprocess(src);
  const config = resolveConfig(CORE_DEFAULTS, {}, undefined, [], {
    flowchart: flowchartConfigDefaults,
  } as never);
  const theme = createTheme(await loadTheme('classic'), { cssVariables: false });
  const warnings: FlowWarning[] = [];
  const ctx: FlowRenderContext = {
    config,
    measurer: tableMeasurer,
    theme,
    layout: swimlane,
    layoutPart: makeLanes,
    warn: (w) => warnings.push(w),
  };
  const model = parseFlowchart(src, { preprocessed: pre }).model;
  layoutFlowchart(model, ctx);
  return warnings;
}

describe('swimlane warnings (D536)', () => {
  it('warns when a node is listed in two lanes, and keeps it in the first', async () => {
    const warnings = await warningsOf(
      'swimlane-beta TB\n  subgraph A\n    a\n  end\n  subgraph B\n    a\n  end'
    );
    expect(warnings).toEqual([
      {
        code: 'SWIMLANE_SHARED_NODE',
        message: 'Swimlane node "a" is listed in lanes "A" and "B"; it is drawn in "A" only.',
        astIds: ['s:A', 's:B'],
      },
    ]);
  });

  it('warns once when a lane is redeclared with the same shared member', async () => {
    const warnings = await warningsOf(
      'swimlane-beta TB\n  subgraph A\n    x\n  end\n  subgraph B\n    x\n  end\n  subgraph B\n    x\n  end'
    );
    expect(warnings.map((w) => [w.code, w.astIds])).toEqual([
      ['SWIMLANE_SHARED_NODE', ['s:A', 's:B']],
    ]);
  });

  it('names a subgraph listed in two lanes as a subgraph', async () => {
    const warnings = await warningsOf(
      'swimlane-beta TB\n  subgraph A\n    subgraph S\n      x\n    end\n  end\n  subgraph B\n    S\n  end'
    );
    expect(warnings.find((w) => w.code === 'SWIMLANE_SHARED_NODE')?.message).toBe(
      'Swimlane subgraph "S" is listed in lanes "A" and "B"; it is drawn in "A" only.'
    );
  });

  it('resolves a node kept by a nested group to its lane', async () => {
    const warnings = await warningsOf(
      'swimlane-beta TB\n  subgraph lane1\n    subgraph inner\n      a\n    end\n  end\n  subgraph lane2\n    a\n  end'
    );
    expect(warnings.map((w) => [w.code, w.astIds])).toEqual([
      ['SWIMLANE_SHARED_NODE', ['s:lane1', 's:lane2']],
      ['SWIMLANE_NESTED_LANE', ['s:inner']],
    ]);
  });

  it('warns for each subgraph nested in a lane', async () => {
    const warnings = await warningsOf(
      'swimlane-beta TB\n  subgraph L1\n    subgraph G1\n      a\n    end\n  end'
    );
    expect(warnings).toEqual([
      {
        code: 'SWIMLANE_NESTED_LANE',
        message:
          'Swimlane subgraph "G1" is nested in "L1"; only top-level subgraphs are lanes, so it is drawn as a plain box.',
        astIds: ['s:G1'],
      },
    ]);
  });

  it('is silent for a node listed in a lane and in a group nested inside it', async () => {
    const warnings = await warningsOf(
      'swimlane-beta TB\n  subgraph L[Lane]\n    subgraph G\n      a\n    end\n    a\n  end'
    );
    expect(warnings.map((w) => w.code)).toEqual(['SWIMLANE_NESTED_LANE']);
  });
});
