// Swimlane lanes (D536) through the plugin's own layout and render, with the lane drawer passed
// as `ctx.layoutPart`. How lanes look in every direction is in the conformance swimlane specs.
import { describe, expect, it } from 'vitest';
import type { DiagramPlugin } from '@mermaid-js/core';
import { CORE_DEFAULTS, resolveConfig } from '@mermaid-js/core/config';
import { swimlane } from '@mermaid-js/core/layout/swimlane';
import { preprocess } from '@mermaid-js/core/preprocess';
import { streamWriter } from '@mermaid-js/core/svg';
import { tableMeasurer } from '@mermaid-js/core/text';
import { createTheme, loadTheme } from '@mermaid-js/core/theme';
import { flowchartConfigDefaults } from '../generated/config-defaults.ts';
import { makeLanes } from '../lanes.ts';
import { parseFlowchart } from '../parser/index.ts';
import { flowchart } from '../plugin.ts';
import type { FlowRenderContext, FlowWarning } from './context.ts';

const { theme: diagramTheme }: Pick<DiagramPlugin, 'theme'> = flowchart;

/** Draws `body` as a flowchart the swimlane engine lays out, and collects its warnings. */
async function draw(...body: string[]) {
  const src = ['flowchart LR', ...body].join('\n');
  const warnings: FlowWarning[] = [];
  const ctx: FlowRenderContext = {
    config: resolveConfig(CORE_DEFAULTS, {}, undefined, [], {
      flowchart: flowchartConfigDefaults,
    } as never),
    measurer: tableMeasurer,
    theme: createTheme(await loadTheme('classic'), { diagram: diagramTheme }),
    layout: swimlane,
    layoutPart: makeLanes,
    warn: (warning) => warnings.push(warning),
  };
  const model = parseFlowchart(src, { preprocessed: preprocess(src) }).model;
  const w = streamWriter();
  flowchart.render(model, flowchart.layout(model, ctx), ctx, w);
  return { svg: w.finish(), warnings };
}

const laneOf = (svg: string, id: string): string =>
  new RegExp(`<g class="cluster swimlane[^"]*" data-id="${id}"[^>]*>(.*?)</g>`, 's').exec(svg)![1]!;

describe('lane tooltips', () => {
  it('draws the tooltip of a lane as its title, first in its group (#2159)', async () => {
    const { svg, warnings } = await draw(
      'subgraph L1 [One]\n a\n end',
      'subgraph L2 [Two]\n b\n end',
      'a --> b',
      'click L1 callback "tip for a lane"'
    );
    expect(laneOf(svg, 'L1')).toMatch(/^<title>tip for a lane<\/title><rect class="swimlane-body"/);
    expect(laneOf(svg, 'L2')).toMatch(/^<rect class="swimlane-body"/);
    expect(warnings).toEqual([]);
  });
});

describe('lane warnings (D536)', () => {
  it('names both lanes of a node listed in two, also through a nested subgraph', async () => {
    const { warnings } = await draw(
      'subgraph L1\n a\n end',
      'subgraph L2\n subgraph inner\n a\n b\n end\n end'
    );
    expect(warnings.map(({ code, astIds }) => [code, astIds])).toEqual([
      ['SWIMLANE_SHARED_NODE', ['s:L1', 's:L2']],
      ['SWIMLANE_NESTED_LANE', ['s:inner']],
    ]);
    expect(warnings[0]!.message).toContain('node "a" is listed in lanes "L1" and "L2"');
    expect(warnings[1]!.message).toContain('"inner" is nested in "L2"');
  });

  it('does not warn of a node listed twice in one lane', async () => {
    const { warnings } = await draw('subgraph L1\n subgraph inner\n a\n end\n a\n end');
    expect(warnings.map((warning) => warning.code)).toEqual(['SWIMLANE_NESTED_LANE']);
  });
});
