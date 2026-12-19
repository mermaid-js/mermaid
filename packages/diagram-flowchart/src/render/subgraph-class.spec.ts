// Subgraph classes and inline styles when a subgraph id is also linked as a node (#6191).
import { describe, expect, it } from 'vitest';
import type { DiagramPlugin } from '@mermaid-js/core';
import { CORE_DEFAULTS, resolveConfig } from '@mermaid-js/core/config';
import { layered } from '@mermaid-js/core/layout';
import { preprocess } from '@mermaid-js/core/preprocess';
import { streamWriter } from '@mermaid-js/core/svg';
import { tableMeasurer } from '@mermaid-js/core/text';
import { createTheme, loadTheme, type Theme } from '@mermaid-js/core/theme';
import { flowchartConfigDefaults } from '../generated/config-defaults.ts';
import { parseFlowchart } from '../parser/index.ts';
import { flowchart } from '../plugin.ts';
import type { FlowRenderContext } from './context.ts';

const { theme: diagramTheme }: Pick<DiagramPlugin, 'theme'> = flowchart;
let cachedTheme: Theme | undefined;

async function renderSvg(src: string): Promise<string> {
  const pre = preprocess(src);
  const config = resolveConfig(CORE_DEFAULTS, {}, undefined, [], {
    flowchart: flowchartConfigDefaults,
  } as never);
  cachedTheme ??= createTheme(await loadTheme('classic'), {
    diagram: diagramTheme,
    cssVariables: false,
  });
  const ctx: FlowRenderContext = {
    config,
    measurer: tableMeasurer,
    theme: cachedTheme,
    layout: layered,
    warn: () => undefined,
  };
  const model = parseFlowchart(src, { preprocessed: pre }).model;
  const w = streamWriter();
  flowchart.render(model, flowchart.layout(model, ctx), ctx, w);
  return w.finish();
}

/** Extracts the cluster `<g>` class list and its outline `<rect>` fill/stroke for `id`. */
function clusterOf(svg: string, id: string) {
  const match = new RegExp(`<g ([^>]*data-id="${id}"[^>]*)><rect ([^>]*)/?>`).exec(svg);
  if (!match) throw new Error(`cluster "${id}" not found in SVG`);
  const attr = (attrs: string, name: string) =>
    new RegExp(`(?:^| )${name}="([^"]*)"`).exec(attrs)?.[1];
  const classAttr = attr(match[1]!, 'class') ?? '';
  return {
    classes: classAttr.split(/\s+/).filter(Boolean),
    fill: attr(match[2]!, 'fill'),
    stroke: attr(match[2]!, 'stroke'),
  };
}

describe('subgraph classes and styles when linked (#6191)', () => {
  it('preserves a class assigned before linking the subgraph', async () => {
    const svg = await renderSvg(
      [
        'flowchart TD',
        '  classDef person fill:#f9f,stroke:#909',
        '  subgraph mother',
        '    child',
        '  end',
        '  class mother person',
        '  mother-->next',
      ].join('\n')
    );
    expect(clusterOf(svg, 'mother')).toEqual({
      classes: ['cluster', 'person'],
      fill: '#f9f',
      stroke: '#909',
    });
  });

  it('preserves a class assigned after linking the subgraph without duplicating it', async () => {
    const svg = await renderSvg(
      [
        'flowchart TD',
        '  classDef person fill:#f9f,stroke:#909',
        '  subgraph mother',
        '    child',
        '  end',
        '  mother-->next',
        '  class mother person',
      ].join('\n')
    );
    expect(clusterOf(svg, 'mother')).toEqual({
      classes: ['cluster', 'person'],
      fill: '#f9f',
      stroke: '#909',
    });
  });

  it('preserves both a prior class and inline style before linking the subgraph', async () => {
    const svg = await renderSvg(
      [
        'flowchart TD',
        '  classDef person fill:#f9f,stroke:#909',
        '  subgraph mother',
        '    child',
        '  end',
        '  class mother person',
        '  style mother stroke:#333',
        '  mother-->next',
      ].join('\n')
    );
    expect(clusterOf(svg, 'mother')).toEqual({
      classes: ['cluster', 'person'],
      fill: '#f9f',
      stroke: '#333',
    });
  });

  it('preserves an inline style applied before linking the subgraph', async () => {
    const svg = await renderSvg(
      [
        'flowchart TD',
        '  subgraph mother',
        '    child',
        '  end',
        '  style mother fill:#bbf',
        '  mother-->next',
      ].join('\n')
    );
    const cluster = clusterOf(svg, 'mother');
    expect(cluster.classes).toEqual(['cluster']);
    expect(cluster.fill).toBe('#bbf');
  });

  it('merges an inline link class with prior classes on the subgraph', async () => {
    const svg = await renderSvg(
      [
        'flowchart TD',
        '  classDef base fill:#efe,stroke:#090',
        '  classDef person stroke:#909',
        '  subgraph mother',
        '    child',
        '  end',
        '  class mother base',
        '  mother:::person-->next',
      ].join('\n')
    );
    expect(clusterOf(svg, 'mother')).toEqual({
      classes: ['cluster', 'base', 'person'],
      fill: '#efe',
      stroke: '#909',
    });
  });
});
