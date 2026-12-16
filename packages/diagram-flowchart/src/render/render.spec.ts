// Layout-grown node boxes (D785): when a layout engine grows a node past its measured size,
// regular shapes and framed shapes (clouds) grow to fill the box, while fixed-size symbols
// and embedded blocks keep their measured picture.
import { describe, expect, it } from 'vitest';

declare function structuredClone<T>(value: T): T;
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
import type { FlowRenderContext, FlowWarning } from './context.ts';
import type { FlowLayout } from './render.ts';

const { theme: diagramTheme }: Pick<DiagramPlugin, 'theme'> = flowchart;

/** Renders `src` with a layout engine that widens and heightens every node by `(dw, dh)`. */
async function renderGrown(src: string, dw: number, dh: number): Promise<string> {
  const pre = preprocess(src);
  const resolved = resolveConfig(CORE_DEFAULTS, {}, undefined, [], {
    flowchart: flowchartConfigDefaults,
  } as never);
  const theme = createTheme(await loadTheme('classic'), { diagram: diagramTheme });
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

/** Renders `src` in the built-in theme `name`, laid out by `layered`. */
async function renderIn(name: Parameters<typeof loadTheme>[0], src: string) {
  const pre = preprocess(src);
  const config = resolveConfig(CORE_DEFAULTS, {}, undefined, [], {
    flowchart: flowchartConfigDefaults,
  } as never);
  const theme = createTheme(await loadTheme(name), { diagram: diagramTheme, cssVariables: false });
  const ctx: FlowRenderContext = {
    config,
    measurer: tableMeasurer,
    theme,
    layout: layered,
    warn: () => undefined,
  };
  const model = parseFlowchart(src, { preprocessed: pre }).model;
  const w = streamWriter();
  flowchart.render(model, flowchart.layout(model, ctx), ctx, w);
  return { svg: w.finish(), gap: theme.number('arrowheadGap') };
}

type Pt = readonly [number, number];

/** The decision diamond `id` as drawn: its outline about the page (curves in 16 pieces). */
function diamondOf(svg: string, id: string): { tag: string; outline: Pt[] } {
  const m = new RegExp(
    `data-id="${id}"[^>]*transform="translate\\(([-\\d.]+),([-\\d.]+)\\)"><(polygon|path) (?:points|d)="([^"]+)"`
  ).exec(svg)!;
  const [x, y] = [Number(m[1]), Number(m[2])];
  const nums = (text: string): number[] => (text.match(/-?[\d.]+/g) ?? []).map(Number);
  const outline: Pt[] = [];
  if (m[3] === 'polygon') {
    const c = nums(m[4]!);
    for (let i = 0; i < c.length; i += 2) outline.push([x + c[i]!, y + c[i + 1]!]);
    return { tag: 'polygon', outline };
  }
  // `M s Q tip e L s Q tip e … Z`: each tip's curve from `s` to `e` about the tip.
  for (const piece of m[4]!.split(/[ML]/).filter((t) => t.includes('Q'))) {
    const [sx, sy, cx, cy, ex, ey] = nums(piece) as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      const [a, b, c] = [(1 - u) ** 2, 2 * u * (1 - u), u ** 2];
      outline.push([x + a * sx + b * cx + c * ex, y + a * sy + b * cy + c * ey]);
    }
  }
  return { tag: 'path', outline };
}

/** The distance from `p` to the closed outline. */
function offOutline(p: Pt, outline: readonly Pt[]): number {
  let best = Infinity;
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length]!;
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const k = Math.max(
      0,
      Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))
    );
    best = Math.min(best, Math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dy));
  });
  return best;
}

/** Where the line straight down from `p` first meets the outline, as a distance from `p`. */
function below(p: Pt, outline: readonly Pt[]): number {
  let best = Infinity;
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length]!;
    if ((a[0] - p[0]) * (b[0] - p[0]) > 0 || a[0] === b[0]) return;
    const y = a[1] + ((p[0] - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
    if (y >= p[1]) best = Math.min(best, y - p[1]);
  });
  return best;
}

// D909: the decision diamond's tips are rounded in `default` and `dark`. An edge still ends on
// the outline as drawn: a line that leaves the diamond starts on it, at a tip on the curve, and
// an arrowhead stops the theme's `arrowheadGap` short of it.
describe('edge ends on the rounded decision diamond (D909)', () => {
  // One edge in and out, at the top and bottom tips; then several, spread along the sides.
  const AT_TIPS = 'flowchart TD\n  A --> B{Decide}\n  B --> C';
  const SPREAD =
    'flowchart TD\n  A --> B{Decide}\n  F --> B\n  G --> B\n  B --> C\n  B --> D\n  B --> E';
  const first = (d: string): Pt => {
    const [x, y] = /^M([-\d.]+),([-\d.]+)/.exec(d)!.slice(1).map(Number);
    return [x!, y!];
  };
  const edges = (svg: string) =>
    [
      ...svg.matchAll(
        /data-ast="e:(\w+)&gt;(\w+)"><path d="([^"]+)"[^>]*><path class="marker" d="([^"]+)"/g
      ),
    ].map(([, from, to, line, marker]) => ({ from, to, start: first(line!), tip: first(marker!) }));

  it.each([
    ['default', 'path'],
    ['dark', 'path'],
    ['redux-color', 'polygon'],
    ['redux-dark-color', 'polygon'],
  ] as const)('%s: every end at the diamond is on the %s it draws', async (name, tag) => {
    for (const src of [AT_TIPS, SPREAD]) {
      const { svg, gap } = await renderIn(name, src);
      const diamond = diamondOf(svg, 'B');
      expect(diamond.tag).toBe(tag);
      const found = edges(svg);
      expect(found).toHaveLength(src === AT_TIPS ? 2 : 6);
      for (const e of found) {
        const at = `${name}: ${e.from}>${e.to}`;
        if (e.from === 'B') expect(offOutline(e.start, diamond.outline), at).toBeLessThan(0.05);
        else expect(below(e.tip, diamond.outline), at).toBeCloseTo(gap, 1);
      }
    }
  });

  it('ends at a tip 1.41 px inside the sharp tip, on the curve', async () => {
    const tipOf = async (name: 'default' | 'redux-color') => {
      const { svg } = await renderIn(name, AT_TIPS);
      const ys = diamondOf(svg, 'B').outline.map((p) => p[1]);
      const out = edges(svg).find((e) => e.from === 'B')!;
      return { bottom: Math.max(...ys), start: out.start[1] };
    };
    const [round, sharp] = [await tipOf('default'), await tipOf('redux-color')];
    expect(round.start).toBeCloseTo(round.bottom, 1);
    expect(sharp.start).toBeCloseTo(sharp.bottom, 1);
    // A 4 px radius on a right-angled tip: the curve's middle is 4 / (2 * sqrt 2) inside it.
    expect(sharp.bottom - round.bottom).toBeCloseTo(1.414, 1);
  });
});

describe('the theme’s own paint of solid symbols and embed frames (D909)', () => {
  /** The first element drawn for node `id`: its outline. */
  const outline = (svg: string, id: string) => {
    const tag = new RegExp(`data-id="${id}"[^>]*>(<[a-z]+ [^>]*>)`).exec(svg)?.[1] ?? '';
    const attr = (name: string) => new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1];
    return { fill: attr('fill'), stroke: attr('stroke') };
  };
  const symbol = (style = '') =>
    ['flowchart LR', '  S@{ shape: f-circ } --> A', ...(style ? [`  style S ${style}`] : [])].join(
      '\n'
    );
  const embed = (style = '') =>
    [
      'flowchart LR',
      '  mermaid B["Inner"] {',
      '    flowchart LR',
      '      X --> Y',
      '  }',
      ...(style ? [`  style B ${style}`] : []),
    ].join('\n');

  it('draws a solid symbol in the line colour in `default`, the node border elsewhere', async () => {
    expect(outline((await renderIn('default', symbol())).svg, 'S').stroke).toBe('#1f2240');
    expect(outline((await renderIn('dark', symbol())).svg, 'S').stroke).toBe('#e8e9f7');
    expect(outline((await renderIn('classic', symbol())).svg, 'S').stroke).toBe('#9370db');
  });

  it('keeps the line colour under a style that sets no stroke, and takes a style’s stroke', async () => {
    const faded = await renderIn('default', symbol('opacity:0.5'));
    expect(outline(faded.svg, 'S').stroke).toBe('#1f2240');
    const red = await renderIn('default', symbol('stroke:#ff0000'));
    expect(outline(red.svg, 'S').stroke).toBe('#ff0000');
  });

  it('fills an embedded diagram’s frame like its panel in `default`, the node fill elsewhere', async () => {
    expect(outline((await renderIn('default', embed())).svg, 'B').fill).toBe('#ffffff');
    expect(outline((await renderIn('dark', embed())).svg, 'B').fill).toBe('#13141f');
    expect(outline((await renderIn('classic', embed())).svg, 'B').fill).toBe('#ececff');
  });

  it('keeps the panel-coloured frame under a style that sets no fill, and takes a style’s fill', async () => {
    const red = outline((await renderIn('default', embed('stroke:#ff0000'))).svg, 'B');
    expect(red).toEqual({ fill: '#ffffff', stroke: '#ff0000' });
    const own = await renderIn('default', embed('fill:#abcdef'));
    expect(outline(own.svg, 'B').fill).toBe('#abcdef');
  });
});

describe('flowchart warnings and postLayout shape mutation (review A6, C6)', () => {
  async function layoutWarnings(
    src: string,
    overrides: Record<string, unknown> = {}
  ): Promise<FlowWarning[]> {
    const pre = preprocess(src);
    const config = resolveConfig(CORE_DEFAULTS, overrides, undefined, [], {
      flowchart: flowchartConfigDefaults,
    } as never);
    const theme = createTheme(await loadTheme('default'), {
      diagram: diagramTheme,
      cssVariables: false,
    });
    const warnings: FlowWarning[] = [];
    const ctx: FlowRenderContext = {
      config,
      measurer: tableMeasurer,
      theme,
      layout: layered,
      warn: (w) => warnings.push(w),
    };
    const model = parseFlowchart(src, { preprocessed: pre }).model;
    flowchart.layout(model, ctx);
    return warnings;
  }

  it('A6: warns once for a dropped linkStyle default property when edge 0 also has linkStyle', async () => {
    const src = [
      'flowchart TD',
      '  A-->B',
      '  linkStyle default foo:bar',
      '  linkStyle 0 stroke:red',
    ].join('\n');
    const warnings = await layoutWarnings(src);
    expect(warnings.filter((w) => w.code === 'STYLE_PROPERTY_DROPPED')).toHaveLength(1);
  });

  it('A6: warns about unknown default curve in original order relative to edge and spacing warnings', async () => {
    const noEdges = await layoutWarnings('flowchart TD\n  A', {
      curve: 'bogusCurve',
      flowchart: { nodeSpacing: -5 },
    });
    expect(noEdges.map((w) => w.code)).toEqual(['FLOWCHART_CONFIG_IGNORED', 'CURVE_UNKNOWN']);

    const edgeStyleAndCurve = await layoutWarnings(
      [
        'flowchart TD',
        '  A-->B',
        '  linkStyle default interpolate bogusCurve',
        '  linkStyle 0 foo:bar',
      ].join('\n')
    );
    expect(edgeStyleAndCurve.map((w) => w.code)).toEqual([
      'STYLE_PROPERTY_DROPPED',
      'CURVE_UNKNOWN',
    ]);

    const ownAndDefaultCurve = await layoutWarnings(
      [
        'flowchart TD',
        '  A-->B',
        '  A-->C',
        '  linkStyle default interpolate bogusDef',
        '  linkStyle 0 interpolate bogusOwn',
      ].join('\n')
    );
    expect(ownAndDefaultCurve.map((w) => w.message)).toEqual([
      expect.stringContaining('bogusOwn'),
      expect.stringContaining('bogusDef'),
    ]);
  });

  it('A6: warns about invalid diagramPadding after subgraph titlePosition warnings, and wrappingWidth before minNodeWidth', async () => {
    const src = [
      'flowchart TD',
      '  subgraph sg1 [Title]',
      '    A',
      '  end',
      '  sg1@{ titlePosition: bogusPos }',
    ].join('\n');
    const warnings = await layoutWarnings(src, { flowchart: { diagramPadding: -5 } });
    expect(warnings.map((w) => w.code)).toEqual([
      'FLOWCHART_TITLE_POSITION',
      'FLOWCHART_CONFIG_IGNORED',
    ]);

    const lengthOrder = await layoutWarnings('flowchart TD\n  A', {
      flowchart: { wrappingWidth: -5, minNodeWidth: -5 },
    });
    expect(lengthOrder.map((w) => w.path)).toEqual([
      'flowchart.wrappingWidth',
      'flowchart.minNodeWidth',
    ]);
  });

  it('C6: honours a postLayout mutation of view.shape when rendering', async () => {
    const src = 'flowchart LR\n  A[Hello] --> B[World]';
    const pre = preprocess(src);
    const config = resolveConfig(CORE_DEFAULTS, {}, undefined, [], {
      flowchart: flowchartConfigDefaults,
    } as never);
    const theme = createTheme(await loadTheme('default'), {
      diagram: diagramTheme,
      cssVariables: false,
    });
    const ctx: FlowRenderContext = {
      config,
      measurer: tableMeasurer,
      theme,
      layout: layered,
      warn: () => undefined,
    };
    const model = parseFlowchart(src, { preprocessed: pre }).model;
    const layout: FlowLayout = flowchart.layout(model, ctx);
    // Simulate a postLayout hook mutating view.shape on layout.flow.nodes.
    layout.flow!.nodes.find((n) => n.id === 'A')!.shape = 'diam';
    layout.flow!.nodes.find((n) => n.id === 'B')!.shape = 'f-circ';
    const w = streamWriter();
    flowchart.render(model, layout, ctx, w);
    const svg = w.finish();
    // Node A was mutated from rect to diam (default theme draws a rounded-tip diamond <path>, not <rect>).
    expect(svg).toMatch(/data-id="A"[^>]*><path /);
    // Node B was mutated from rect to f-circ (a solid symbol in default theme uses #1f2240 stroke).
    expect(svg).toMatch(/data-id="B"[^>]*><circle[^>]*stroke="#1f2240"/);
  });
});

describe('render reads layout.flow as it is after layout (review C6)', () => {
  type Flow = NonNullable<FlowLayout['flow']>;

  async function mutated(
    src: string,
    mutate: (flow: Flow, layout: FlowLayout) => void,
    cssVariables = false
  ): Promise<string> {
    const config = resolveConfig(CORE_DEFAULTS, {}, undefined, [], {
      flowchart: flowchartConfigDefaults,
    } as never);
    const theme = createTheme(await loadTheme('default'), {
      diagram: diagramTheme,
      cssVariables,
    });
    const ctx: FlowRenderContext = {
      config,
      measurer: tableMeasurer,
      theme,
      layout: layered,
      warn: () => undefined,
    };
    const model = parseFlowchart(src, { preprocessed: preprocess(src) }).model;
    const layout = flowchart.layout(model, ctx);
    mutate(layout.flow!, layout);
    const w = streamWriter();
    flowchart.render(model, layout, ctx, w);
    return w.finish();
  }

  /** The element that starts at `marker`, through its matching `</g>`. */
  function group(svg: string, marker: string): string | undefined {
    const start = svg.indexOf(marker);
    if (start < 0) return undefined;
    let depth = 0;
    const re = /<g\b[^>]*?(\/?)>|<\/g>/g;
    re.lastIndex = start;
    for (let m; (m = re.exec(svg)); ) {
      if (m[0] === '</g>') depth--;
      else if (m[1] !== '/') depth++;
      if (depth === 0) return svg.slice(start, re.lastIndex);
    }
    return undefined;
  }
  const rootStyle = (svg: string): string => /^<svg[^>]*?\sstyle="([^"]*)"/.exec(svg)![1]!;
  const firstLabel = async (src: string) => {
    let label: Flow['edges'][number]['label'] | undefined;
    await mutated(src, (f) => (label = f.edges[0]!.label));
    return label!;
  };

  it('draws an edge label added after layout, and drops the paint of one emptied', async () => {
    const hello = await firstLabel('flowchart LR\n  A-- hello -->B');
    const none = await firstLabel('flowchart LR\n  A-->B');
    const added = await mutated('flowchart LR\n  A-->B', (f, l) => {
      f.edges[0]!.label = hello;
      const r = l.edges.get(f.edges[0]!.id)!;
      const [p, q] = r.points;
      (r as { label?: unknown }).label = {
        x: (p!.x + q!.x) / 2,
        y: p!.y,
        width: hello.width,
        height: hello.height,
      };
    });
    expect(group(added, '<g class="edgeLabels"')).toBe(
      '<g class="edgeLabels"><g class="edgeLabel" data-id="L_A_B_0"><rect x="162.22" y="16" width="45.57" height="24.1" rx="6" fill="#ffffff" stroke="#1f2240" stroke-width="1"/><text fill="#1f2240" x="185" y="32.67" text-anchor="middle">hello</text></g></g>'
    );
    const addedCss = await mutated(
      'flowchart LR\n  A-->B',
      (f) => (f.edges[0]!.label = hello),
      true
    );
    expect(rootStyle(addedCss)).toContain('--mermaid-flowchartEdgeLabelBackground');
    const emptied = await mutated(
      'flowchart LR\n  A-- text -->B',
      (f) => (f.edges[0]!.label = none),
      true
    );
    expect(rootStyle(emptied)).not.toContain('flowchartEdgeLabel');
  });

  it('draws a node whose block was set after layout as a block', async () => {
    const src = 'flowchart LR\n  A-->B';
    const svg = await mutated(src, (f) => (f.nodes[1]!.block = 'embed'));
    expect(group(svg, '<g class="node embed"')).toBe(
      '<g class="node embed" data-id="B" data-ast="n:B" transform="translate(286,28.05)" role="img" aria-label="B"><rect x="-76" y="-20.05" width="152" height="40.1" rx="12" fill="#ffffff" stroke="#6a6fdc" stroke-width="2" filter="drop-shadow(4px 4px 0 rgb(0 0 0 / 0.06))"/><rect class="embed-panel" x="-68" y="8.05" width="136" height="4" rx="4" fill="#ffffff" stroke="none"/><text x="0" y="4.62" text-anchor="middle">B</text></g>'
    );
    const css = await mutated(src, (f) => (f.nodes[1]!.block = 'embed'), true);
    expect(rootStyle(css)).toContain('--mermaid-embedBkg');
  });

  it('ends edges at a view replaced after layout', async () => {
    const src = 'flowchart LR\n  A((a))-->B';
    const edge =
      '<g class="edgePaths" fill="none" stroke="#1f2240" stroke-width="2" stroke-linecap="round"><g class="edge flowchart-link edge-thickness-normal edge-pattern-solid" data-id="L_A_B_0" data-ast="e:A&gt;B"><path d="M72,30L88.5,30" fill="none"/><path class="marker" d="M98,30L87.5,36.39L87.5,23.61Z" fill="#1f2240" stroke="none"/></g></g>';
    const both = await mutated(src, (f) => {
      const v = f.views.get('A')!;
      const next = { ...v, shape: 'rect', w: v.w + 40 };
      (f.views as Map<string, typeof v>).set('A', next);
      f.nodes[f.nodes.indexOf(v)] = next;
    });
    expect(group(both, '<g class="node default" data-id="A"')).toBe(
      '<g class="node default" data-id="A" data-ast="n:A" transform="translate(30,30)"><rect x="-42" y="-22" width="84" height="44" fill="#f0f1fe" stroke="#6a6fdc" stroke-width="2" filter="drop-shadow(4px 4px 0 rgb(0 0 0 / 0.06))"/><text x="0" y="4.62" text-anchor="middle">a</text></g>'
    );
    expect(group(both, '<g class="edgePaths"')).toBe(edge);
    const mapOnly = await mutated(src, (f) => {
      const v = f.views.get('A')!;
      (f.views as Map<string, typeof v>).set('A', { ...v, shape: 'rect', w: v.w + 40 });
    });
    expect(group(mapOnly, '<g class="edgePaths"')).toBe(edge);
  });

  it('ends a retargeted edge at its new end', async () => {
    const svg = await mutated(
      'flowchart TD\n  A-->B\n  A-->C([c])',
      (f) => (f.edges[0]!.target = 'C')
    );
    expect(group(svg, '<g class="edgePaths"')).toBe(
      '<g class="edgePaths" fill="none" stroke="#1f2240" stroke-width="2" stroke-linecap="round"><g class="edge flowchart-link edge-thickness-normal edge-pattern-solid" data-id="L_A_B_0" data-ast="e:A&gt;B"><path d="M165.51,48.1L165.51,68.1A5,5 0 0,1 160.51,73.1L89,73.1A5,5 0 0,0 84,78.1L84,104.65" fill="none"/><path class="marker" d="M84,114.15L77.61,103.65L90.39,103.65Z" fill="#1f2240" stroke="none"/></g><g class="edge flowchart-link edge-thickness-normal edge-pattern-solid" data-id="L_A_C_0" data-ast="e:A&gt;C"><path d="M213.51,48.1L213.51,68.1A5,5 0 0,0 218.51,73.1L290.01,73.1A5,5 0 0,1 295.01,78.1L295.01,84.6" fill="none"/><path class="marker" d="M295.01,94.1L288.62,83.6L301.4,83.6Z" fill="#1f2240" stroke="none"/></g></g>'
    );
    const source = await mutated(
      'flowchart LR\n  A-->B\n  C{c}-->D',
      (f) => (f.edges[0]!.source = 'C')
    );
    expect(group(source, '<g class="edgePaths"')).toBe(
      '<g class="edgePaths" fill="none" stroke="#1f2240" stroke-width="2" stroke-linecap="round"><g class="edge flowchart-link edge-thickness-normal edge-pattern-solid" data-id="L_A_B_0" data-ast="e:A&gt;B"><path d="M91.05,28.05L210.6,28.05" fill="none"/><path class="marker" d="M220.1,28.05L209.6,34.44L209.6,21.66Z" fill="#1f2240" stroke="none"/></g><g class="edge flowchart-link edge-thickness-normal edge-pattern-solid" data-id="L_C_D_0" data-ast="e:C&gt;D"><path d="M172.69,181.15L210.6,181.15" fill="none"/><path class="marker" d="M220.1,181.15L209.6,187.54L209.6,174.76Z" fill="#1f2240" stroke="none"/></g></g>'
    );
  });

  it('draws a node turned into a collapsed subgraph card after layout', async () => {
    const src = 'flowchart LR\n  A-->B';
    const svg = await mutated(src, (f) => (f.nodes[1]!.shape = 'collapsedGroup'));
    expect(group(svg, '<g class="node cluster collapsed"')).toBe(
      '<g class="node cluster collapsed" data-id="B" data-ast="n:B" transform="translate(286,28.05)"><rect x="-76" y="-20.05" width="152" height="40.1" rx="12" fill="#f0f1fe" stroke="#6a6fdc" stroke-width="2" filter="drop-shadow(4px 4px 0 rgb(0 0 0 / 0.06))"/><line class="collapsed-separator" x1="-68" y1="-7.95" x2="68" y2="-7.95" stroke="#bdbccc" stroke-width="0.75" stroke-dasharray="3,3"/><circle class="collapsed-indicator" cx="-10" cy="2.05" r="2.5" fill="#bdbccc" opacity="0.6"/><circle class="collapsed-indicator" cx="0" cy="2.05" r="2.5" fill="#bdbccc" opacity="0.6"/><circle class="collapsed-indicator" cx="10" cy="2.05" r="2.5" fill="#bdbccc" opacity="0.6"/><text x="0" y="4.62" text-anchor="middle">B</text></g>'
    );
    const css = await mutated(src, (f) => (f.nodes[1]!.shape = 'collapsedGroup'), true);
    expect(rootStyle(css)).toContain('--mermaid-clusterBorder');
  });

  it('keeps plain flowchart layouts structured-cloneable', async () => {
    let cloned: unknown;
    await mutated('flowchart LR\n  A[one]-->B((two))', (_f, l) => {
      cloned = structuredClone(l);
    });
    expect(cloned).toBeDefined();
  });

  it('gives each empty node, edge, and group label its own mutable arrays', async () => {
    const src = 'flowchart LR\n  A[""]\n  B[""]\n  A --> B\n  B --> A';
    const svg = await mutated(src, (f) => {
      const a = f.views.get('A')!;
      const b = f.views.get('B')!;
      expect(a.label.lines).not.toBe(b.label.lines);
      expect(a.label.indents).not.toBe(b.label.indents);
      expect(a.label.widths).not.toBe(b.label.widths);
      expect(f.edges[0]!.label.lines).not.toBe(f.edges[1]!.label.lines);
      a.label.lines.push([{ text: 'ONLY_A', style: 0, width: 40 }]);
      a.label.indents.push(0);
      a.label.widths.push(40);
      (a.label as { width: number; height: number }).width = 40;
      (a.label as { width: number; height: number }).height = a.label.lineHeight;
    });
    expect(group(svg, '<g class="node default" data-id="A"')).toContain('ONLY_A');
    expect(group(svg, '<g class="node default" data-id="B"')).not.toContain('ONLY_A');
  });
});
