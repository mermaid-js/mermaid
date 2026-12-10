// Layout-grown node boxes (D785): when a layout engine grows a node past its measured size,
// regular shapes and framed shapes (clouds) grow to fill the box, while fixed-size symbols
// and embedded blocks keep their measured picture.
import { describe, expect, it } from 'vitest';
import type { DiagramPlugin } from '@mermaid-js/core';
import { CORE_DEFAULTS, resolveConfig } from '@mermaid-js/core/config';
import { layered, type LayoutEngine } from '@mermaid-js/core/layout';
import { preprocess } from '@mermaid-js/core/preprocess';
import { streamWriter } from '@mermaid-js/core/svg';
import { tableMeasurer } from '@mermaid-js/core/text';
import { createTheme, loadTheme } from '@mermaid-js/core/theme';
import { flowchartConfigDefaults } from '../generated/config-defaults.ts';
import { parseFlowchart } from '../parser/index.ts';
import { flowchart } from '../plugin.ts';
import type { FlowRenderContext } from './context.ts';

const { theme: diagramTheme }: Pick<DiagramPlugin, 'theme'> = flowchart;

/** Renders `src` with a layout engine that widens and heightens every node by `(dw, dh)`. */
async function renderGrown(src: string, dw: number, dh: number): Promise<string> {
  const pre = preprocess(src);
  const resolved = resolveConfig(CORE_DEFAULTS, {}, undefined, [], {
    flowchart: flowchartConfigDefaults,
  } as never);
  const theme = createTheme(await loadTheme('default'), { diagram: diagramTheme });
  const grow: LayoutEngine = (graph) => {
    const out = layered(graph);
    const nodes = new Map(
      [...out.nodes].map(([id, box]) => [
        id,
        { ...box, width: box.width + dw, height: box.height + dh },
      ])
    );
    return { ...out, nodes };
  };
  const ctx: FlowRenderContext = {
    config: resolved,
    measurer: tableMeasurer,
    theme,
    layout: grow,
    warn: () => undefined,
  };
  const model = parseFlowchart(src, { preprocessed: pre }).model;
  const layout = flowchart.layout(model, ctx);
  const w = streamWriter();
  flowchart.render(model, layout, ctx, w);
  return w.finish();
}

describe('layout-grown node boxes (D785)', () => {
  it('grows a plain rectangle and a cloud frame to fill a larger layout box', async () => {
    const src = ['flowchart LR', '  A[Box] --> C@{ shape: cloud, label: "Sky" }'].join('\n');
    const plain = await renderGrown(src, 0, 0);
    const grown = await renderGrown(src, 80, 40);
    const rectW = (svg: string, id: string) =>
      Number(new RegExp(`data-id="${id}"[^>]*><rect[^>]*width="([\\d.]+)"`).exec(svg)![1]);
    expect(rectW(grown, 'A')).toBeCloseTo(rectW(plain, 'A') + 80, 4);
    const cloudPath = (svg: string) => /data-id="C"[^>]*><path[^>]*d="([^"]+)"/.exec(svg)![1]!;
    expect(cloudPath(grown)).not.toBe(cloudPath(plain));
  });

  it('keeps fixed-size symbols and blocks at their measured size when the layout grows their box', async () => {
    const src = [
      'flowchart LR',
      '  S@{ shape: f-circ } --> B',
      '  mermaid B["Inner"] {',
      '    flowchart LR',
      '      X --> Y',
      '  }',
    ].join('\n');
    const plain = await renderGrown(src, 0, 0);
    const grown = await renderGrown(src, 60, 40);
    const circleR = (svg: string) =>
      Number(/data-id="S"[^>]*><circle[^>]*r="([\d.]+)"/.exec(svg)![1]);
    const blockW = (svg: string) =>
      Number(/data-id="B"[^>]*><rect[^>]*width="([\d.]+)"/.exec(svg)![1]);
    expect(circleR(grown)).toBe(circleR(plain));
    expect(blockW(grown)).toBe(blockW(plain));
  });
});
