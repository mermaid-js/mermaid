import { describe, expect, it } from 'vitest';
import type { DiagramPlugin } from '@mermaid-js/core';
import { CORE_DEFAULTS, resolveConfig } from '@mermaid-js/core/config';
import { hopWriter, type HopStyle } from '@mermaid-js/core/layout/hops';
import { preprocess } from '@mermaid-js/core/preprocess';
import { assertInert, streamWriter, treeWriter } from '@mermaid-js/core/svg';
import { tableMeasurer } from '@mermaid-js/core/text';
import { createTheme, loadTheme } from '@mermaid-js/core/theme';
import { draw as drawAscii } from '../ascii/flow.fixtures.ts';
import { flowchartConfigDefaults } from '../generated/config-defaults.ts';
import { parseFlowchart } from '../parser/index.ts';
import { flowchart } from '../plugin.ts';
import type { FlowRenderContext, FlowWarning } from './context.ts';

const { theme: diagramTheme }: Pick<DiagramPlugin, 'theme'> = flowchart;

interface RenderOpts {
  readonly theme?: Parameters<typeof loadTheme>[0] | 'auto';
  readonly stepDuration?: number;
  readonly stepNumbers?: boolean;
  readonly idPrefix?: string;
  readonly lineHops?: HopStyle;
  readonly curve?: 'linear';
  readonly rankSpacing?: number;
}

async function renderStep(src: string, opts: RenderOpts = {}) {
  const pre = preprocess(src);
  const site: Record<string, unknown> = {
    ...(opts.theme ? { theme: opts.theme } : {}),
    flowchart: {
      ...(opts.stepDuration !== undefined ? { stepDuration: opts.stepDuration } : {}),
      ...(opts.stepNumbers !== undefined ? { stepNumbers: opts.stepNumbers } : {}),
      ...(opts.curve !== undefined ? { curve: opts.curve } : {}),
      ...(opts.rankSpacing !== undefined ? { rankSpacing: opts.rankSpacing } : {}),
    },
  };
  const resolved = resolveConfig(CORE_DEFAULTS, site, undefined, [], {
    flowchart: flowchartConfigDefaults,
  } as never);
  const themeName = opts.theme === 'auto' ? 'default' : (opts.theme ?? 'default');
  const dark = opts.theme === 'auto' ? await loadTheme('dark') : undefined;
  const theme = createTheme(await loadTheme(themeName), {
    diagram: diagramTheme,
    dark,
    cssVariables: opts.theme === 'auto',
  });
  const warnings: FlowWarning[] = [];
  const ctx: FlowRenderContext = {
    config: resolved,
    measurer: tableMeasurer,
    theme,
    idPrefix: opts.idPrefix ?? 'm0',
    warn: (w) => warnings.push(w),
  };
  const model = parseFlowchart(src, { preprocessed: pre }).model;
  const layout = flowchart.layout(model, ctx);
  // R-ARCH-3: rendering must never call the text measurer (badge widths are measured pre-layout).
  const noMeasureCtx: FlowRenderContext = {
    ...ctx,
    measurer: {
      id: 'forbidden-in-render',
      width: () => {
        throw new Error('measurer.width called during render');
      },
      metrics: () => {
        throw new Error('measurer.metrics called during render');
      },
    },
  };
  const sw = opts.lineHops ? hopWriter(streamWriter(), opts.lineHops) : streamWriter();
  flowchart.render(model, layout, noMeasureCtx, sw);
  const svg = sw.finish();
  const tw = opts.lineHops ? hopWriter(treeWriter(), opts.lineHops) : treeWriter();
  flowchart.render(model, layout, noMeasureCtx, tw);
  expect(tw.finish()).toBe(svg);
  return { svg, warnings, auto: opts.theme === 'auto' };
}

describe('flowchart step-by-step edge animation (D948, #9384)', () => {
  it('draws travelling dots, highlights, timing, and reduced-motion style for ordered steps', async () => {
    const src = `flowchart LR
  Client e1@--> API
  API e2@--> Cache
  Cache e3@--> DB
  e1@{ step: 1 }
  e2@{ step: 2 }
  e3@{ step: 3 }`;
    const { svg } = await renderStep(src);
    assertInert(svg);

    expect(svg.match(/class="edge-step-highlight"/g)).toHaveLength(3);
    expect(svg.match(/class="edge-step-dot"/g)).toHaveLength(3);
    expect(svg.match(/<animateMotion\b/g)).toHaveLength(3);

    // Cycle duration is 3 * 1 = 3s; step 1 plays [0, 1/3], step 2 [1/3, 2/3], step 3 [2/3, 1].
    expect(svg).toContain('keyPoints="0;1;1" keyTimes="0;0.333333;1" calcMode="linear" dur="3"');
    expect(svg).toContain(
      'keyPoints="0;0;1;1" keyTimes="0;0.333333;0.666667;1" calcMode="linear" dur="3"'
    );
    expect(svg).toContain('keyPoints="0;0;1" keyTimes="0;0.666667;1" calcMode="linear" dur="3"');

    // Reduced-motion style is scoped to both svg[data-p=...] and its own step marks (ADR-15 safe).
    expect(svg).toContain('data-p="m0"');
    expect(svg.match(/class="edge-step-highlight"[^>]*data-p="m0"/g)).toHaveLength(3);
    expect(svg.match(/class="edge-step-dot"[^>]*data-p="m0"/g)).toHaveLength(3);
    expect(svg).toContain(
      '<style>@media (prefers-reduced-motion:reduce){svg[data-p=m0] .edge-step-dot[data-p=m0],svg[data-p=m0] .edge-step-highlight[data-p=m0]{display:none}}</style>'
    );
  });

  it('plays shared step numbers together and preserves gaps in step numbering', async () => {
    const src = `flowchart LR
  A e1@--> B
  B e2@--> C
  B e3@--> D
  e1@{ step: 1 }
  e2@{ step: 3 }
  e3@{ step: 3 }`;
    const { svg } = await renderStep(src, { stepDuration: 0.5 });
    assertInert(svg);

    // Max step is 3 (gap at step 2), cycle = 3 * 0.5 = 1.5s.
    expect(svg).toContain('dur="1.5"');
    // Two edges share step 3 and have identical timing windows.
    const step3Motions = svg.match(/keyPoints="0;0;1" keyTimes="0;0\.666667;1"/g);
    expect(step3Motions).toHaveLength(2);
  });

  it('draws a single-step edge without opacity windows and keeps animateMotion continuous', async () => {
    const src = `flowchart LR
  A e1@--> B
  e1@{ step: 1 }`;
    const { svg } = await renderStep(src, { stepDuration: 2 });
    assertInert(svg);

    expect(svg).toContain('class="edge-step-highlight"');
    expect(svg).toContain('class="edge-step-dot"');
    expect(svg).toMatch(/<animateMotion path="M0,0[^"]*" dur="2" repeatCount="indefinite"\/>/);
  });

  it('uses the edge stroke colour from linkStyle for highlight and dot', async () => {
    const src = `flowchart LR
  A e1@--> B
  e1@{ step: 1 }
  linkStyle 0 stroke:#ff5500`;
    const { svg } = await renderStep(src);
    assertInert(svg);

    expect(svg).toMatch(/class="edge-step-highlight"[^>]*stroke="#ff5500"/);
    expect(svg).toMatch(/class="edge-step-dot"[^>]*fill="#ff5500"/);
  });

  it('combines step animation with animate / animation on the same edge', async () => {
    const src = `flowchart LR
  A e1@--> B
  B e2@--> C
  e1@{ step: 1, animate: true }
  e2@{ step: 2, animation: slow }`;
    const { svg } = await renderStep(src);
    assertInert(svg);

    expect(svg).toContain('attributeName="stroke-dashoffset"');
    expect(svg).toContain('class="edge-step-highlight"');
    expect(svg).toContain('class="edge-step-dot"');
    expect(svg).toContain('<animateMotion');
  });

  it('combines reduced-motion rule with theme: auto in a single <style>', async () => {
    const src = `flowchart LR
  A e1@--> B
  e1@{ step: 1 }`;
    const { svg } = await renderStep(src, { theme: 'auto' });
    assertInert(svg, { themeStyle: true });

    expect(svg.match(/<style>/g)).toHaveLength(1);
    expect(svg).toContain('@media (prefers-color-scheme:dark){');
    expect(svg).toContain('@media (prefers-reduced-motion:reduce){');
  });

  it('emits no step elements or <style> when no edge has a step', async () => {
    const src = `flowchart LR
  A --> B`;
    const { svg } = await renderStep(src);
    assertInert(svg);

    expect(svg).not.toContain('edge-step-');
    expect(svg).not.toContain('<style>');
  });

  it('draws step number badges clear of labels, nodes, arrowheads, and other badges when stepNumbers is true', async () => {
    const src = `flowchart LR
  Client e1@--> API
  API e2@-->|miss| Cache
  Cache e3@--> DB
  e1@{ step: 1 }
  e2@{ step: 2 }
  e3@{ step: 3 }`;
    const { svg } = await renderStep(src, { stepNumbers: true });
    assertInert(svg);

    expect(svg).toContain('<g class="edge-step-badges">');
    expect(svg.match(/class="edge-step-badge"/g)).toHaveLength(3);
    expect(svg).toContain('>1</text>');
    expect(svg).toContain('>2</text>');
    expect(svg).toContain('>3</text>');

    // Badges sit in a layer after nodes.
    expect(svg.indexOf('class="edge-step-badges"')).toBeGreaterThan(svg.indexOf('class="nodes"'));

    // Every badge has a contrasting fill/text pair and distinct coordinates.
    const positions = [
      ...svg.matchAll(/class="edge-step-badge" transform="translate\(([^,]+),([^)]+)\)"/g),
    ].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
    expect(positions).toHaveLength(3);
    for (let i = 0; i < positions.length; i++) {
      for (let j = i + 1; j < positions.length; j++) {
        const dist = Math.hypot(
          positions[i]!.x - positions[j]!.x,
          positions[i]!.y - positions[j]!.y
        );
        expect(dist).toBeGreaterThanOrEqual(18);
      }
    }
  });

  it('drops step animation in ASCII output with an ASCII_DROPPED warning', async () => {
    const src = `flowchart LR
  A e1@--> B
  B e2@--> C
  e1@{ step: 1 }
  e2@{ step: 2 }`;
    const { warnings } = await drawAscii(src);
    const dropped = warnings.find((w) => w.code === 'ASCII_DROPPED' && w.feature === 'animation');
    expect(dropped).toBeDefined();
    expect(dropped?.astIds?.length).toBeGreaterThan(0);
  });

  it('accepts large safe-integer step values, small stepDurations, and ignores non-safe integers without breaking assertInert', async () => {
    const big = await renderStep(`flowchart LR\n  A e1@--> B\n  e1@{ step: 1000000000000000 }`);
    assertInert(big.svg);
    expect(big.svg).toContain('data-step="1000000000000000"');
    expect(big.svg).toContain('dur="1000000000000000"');

    const fast = await renderStep(
      `flowchart LR\n  A e1@--> B\n  B e2@--> C\n  C e3@--> D\n  e1@{ step: 1 }\n  e2@{ step: 2 }\n  e3@{ step: 3 }`,
      { stepDuration: 0.001 }
    );
    assertInert(fast.svg);
    expect(fast.svg).toContain('dur="0.003"');
    expect(fast.svg).not.toContain('dur="0"');

    const wide = await renderStep(
      `flowchart LR\n  A e1@--> B\n  B e2@--> C\n  e1@{ step: 1 }\n  e2@{ step: 3000000 }`
    );
    assertInert(wide.svg);
    expect(wide.svg).toContain('keyTimes="0;0.0000003333333333;1"');
    expect(wide.svg).toContain('keyTimes="0;0.9999996666666666;1"');
    expect(wide.svg).toContain('keyTimes="0;0.9999996666666666"');
    expect(wide.svg).not.toContain('keyTimes="0;1"');

    const unsafe = await renderStep(`flowchart LR\n  A e1@--> B\n  e1@{ step: 1e25 }`);
    assertInert(unsafe.svg);
    expect(unsafe.svg).not.toContain('data-step=');
  });

  it('preserves author opacity and stroke-opacity on step marks without affecting the base edge twice', async () => {
    const hidden = await renderStep(`flowchart LR
  A e1@--> B
  e1@{ step: 1 }
  linkStyle 0 opacity:0`);
    assertInert(hidden.svg);
    expect(hidden.svg).toContain('<g opacity="0"><path class="edge-step-highlight"');

    const faded = await renderStep(`flowchart LR
  A e1@--> B
  B e2@--> C
  e1@{ step: 1 }
  e2@{ step: 2 }
  linkStyle 0 opacity:0.5,stroke-opacity:0.4`);
    assertInert(faded.svg);
    expect(faded.svg).toContain('<g opacity="0.2"><path class="edge-step-highlight"');
  });

  it('expands wide step numbers into a pill badge and keeps tight-gap badges clear of nodes', async () => {
    const wide = await renderStep(`flowchart LR\n  A e1@--> B\n  e1@{ step: 1000 }`, {
      stepNumbers: true,
    });
    assertInert(wide.svg);
    const pill = /class="edge-step-badge"[^>]*><rect [^>]*width="(\d+)"[^>]*\/>/.exec(wide.svg);
    expect(pill).not.toBeNull();
    expect(Number(pill![1])).toBeGreaterThanOrEqual(28);

    const tight = await renderStep(`flowchart LR\n  A e1@--> B\n  e1@{ step: 1 }`, {
      stepNumbers: true,
      rankSpacing: 10,
    });
    assertInert(tight.svg);
    const badgePos = /class="edge-step-badge" transform="translate\(([^,]+),([^)]+)\)"/.exec(
      tight.svg
    );
    expect(badgePos).not.toBeNull();
    const bx = Number(badgePos![1]);
    const by = Number(badgePos![2]);
    // Verify badge clears every laid-out node box (no negative clearance overlap).
    const nodes = [
      ...tight.svg.matchAll(
        /<g class="node [^"]*"[^>]*transform="translate\(([^,]+),([^)]+)\)"[^>]*><rect[^>]*width="([^"]+)" height="([^"]+)"/g
      ),
    ];
    expect(nodes.length).toBe(2);
    for (const n of nodes) {
      const dx = Math.abs(bx - Number(n[1])) - Number(n[3]) / 2 - 9;
      const dy = Math.abs(by - Number(n[2])) - Number(n[4]) / 2 - 9;
      expect(Math.max(dx, dy)).toBeGreaterThanOrEqual(0);
    }
  });

  it('falls back to nodeTextColor (matching theme.ink) for contrasting custom-coloured step badges', async () => {
    const src = `flowchart LR
  A e1@--> B
  e1@{ step: 1 }
  linkStyle 0 stroke:#ffff00`;
    const { svg } = await renderStep(src, { theme: 'auto', stepNumbers: true });
    assertInert(svg, { themeStyle: true });
    // Yellow stroke + dark nodeTextColor contrasts -> theme.ink returns undefined -> uses nodeTextColor (var(--_nt)), not primaryTextColor.
    expect(svg).toMatch(
      /class="edge-step-badge"[^>]*><circle r="9" fill="#ffff00"\/><text[^>]*fill="var\(--_nt\)">1<\/text>/
    );
  });

  it('keeps highlight and animateMotion aligned with hopped edges under lineHops arc and gap', async () => {
    // K_{3,3} is non-planar, so linear routing always produces at least one crossing hop.
    const src = `flowchart LR
  A e1@--> D
  A e2@--> E
  A e3@--> F
  B e4@--> D
  B e5@--> E
  B e6@--> F
  C e7@--> D
  C e8@--> E
  C e9@--> F
  e1@{ step: 1 }
  e2@{ step: 2 }
  e3@{ step: 3 }
  e4@{ step: 4 }
  e5@{ step: 5 }
  e6@{ step: 6 }
  e7@{ step: 7 }
  e8@{ step: 8 }
  e9@{ step: 9 }`;
    for (const lineHops of ['arc', 'gap'] as const) {
      const { svg } = await renderStep(src, { lineHops, curve: 'linear' });
      assertInert(svg);
      const edgeGroups = [...svg.matchAll(/<g class="edge [^"]*"[^>]*>([\s\S]*?)<\/g>/g)].map(
        (m) => m[1]!
      );
      const hoppedStepGroup = edgeGroups.find(
        (g) =>
          g.includes('edge-step-highlight') &&
          (lineHops === 'arc' ? g.includes('A6,6') : /d="M[^"]*M/.test(g))
      );
      expect(hoppedStepGroup, `expected a hopped stepped edge for ${lineHops}`).toBeDefined();
      const mainD = /<path d="([^"]+)"/.exec(hoppedStepGroup!)?.[1];
      const highlightD = /class="edge-step-highlight"[^>]*d="([^"]+)"/.exec(hoppedStepGroup!)?.[1];
      const motionPath = /<animateMotion path="([^"]+)"/.exec(hoppedStepGroup!)?.[1];
      expect(mainD).toBeDefined();
      expect(highlightD).toBe(mainD);
      expect(motionPath).toBeDefined();
      if (lineHops === 'arc') expect(motionPath).toContain('A6,6');
      else expect(motionPath).toMatch(/^M0,0.*M/);
    }
  });
});
