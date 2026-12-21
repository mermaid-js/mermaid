/**
 * #548: agentflow's paints against their expected values, in the eleven themes v12 has too. The
 * values are the expected values (D658): the computed styles of 12.2.0's `dist/mermaid.min.js`
 * in headless Chromium (pitfall 17), for a task, a flow's frame and a collapsed card (the
 * separator and the dots) of one diagram, with v13's value where a decision made v13 differ:
 * - D152, D153, D227: v13 has no look, so the classic family draws without neo's gradient and
 *   shadow, where v12 drew agentflow with `look: neo` in every theme;
 * - D71, D331: `flowContainerStroke` is `secondaryBorderColor` and the dots `nodeBorder`, which
 *   core derives by its border rule in `base`, `redux` and `redux-color`, where v12 used
 *   khroma's `mkBorder`;
 * - D183: `neo-dark` draws 2 wide, as `neo`, and derives `secondaryBorderColor` with the dark
 *   rules;
 * - D152, D301, D302: the hand-drawn hook gets the paint v13 draws without the plugin, where v12
 *   sketched frames and cards as paths its stylesheet missed;
 * - D953: a flow's frame is filled `flowContainerBkg` (`titleColor` at 5%) where no palette slot
 *   fills it, where v12 left it unfilled.
 *
 * The v13 side is read off the render: the task's and the frame's stroke (`gradient` for the
 * neo gradient), fill, width and shadow, the separator's and the dots' colours, resolved through
 * the theme.
 */
import { describe, expect, it } from 'vitest';
import { createTheme, loadTheme, type ThemeName } from '@mermaid-js/core/theme';
import type { Attrs, OutlineDraw } from '@mermaid-js/core/svg';
import { agentflow } from '@mermaid-js/diagram-agentflow';
import { renderAgentflowForTest } from '@mermaid-js/diagram-agentflow/testing';
import { hex } from '../hex.ts';
import { V12_THEME_NAMES, v12ThemeName } from '../v12-calls.ts';

const SOURCE = `agentflow-beta TB
  flow outer["Outer"]
    t2["Task"]@{ shape: task }
  end
  flow coll["Collapsed"]
    s --> u
  end
  coll@{ view: "collapsed" }
`;

interface Paint {
  /** Task outline: a colour or `gradient`. */
  readonly stroke: string;
  readonly fill: string;
  readonly width: number;
  readonly shadow: boolean;
  /** The frame's stroke and fill. */
  readonly frame: string;
  readonly frameFill: string;
  readonly separator: string;
  readonly dots: string;
  /**
   * What the hand-drawn hook gets (`w.outline`): the frame's stroke, fill and shadow (`F`/`-`),
   * then the card's stroke and fill.
   */
  readonly handDrawn: string;
}

/**
 * The expected paints (D658): 12.2.0's computed styles (Chromium), with v13's value where a
 * decision made v13 differ (D152, D153, D227, D71, D331, D183, D953); redux-color's frame is the
 * first flow's slot. The keys are v12's theme names: its `default` and `dark` are v13's `classic` and
 * `classic-dark` (D909).
 */
const V12: Readonly<Record<string, Omit<Paint, 'handDrawn'>>> = {
  default: {
    stroke: '#9370db',
    fill: '#ececff',
    width: 1,
    shadow: false,
    frame: '#9370db',
    frameFill: '#3333330d',
    separator: '#eeeebc',
    dots: '#9370db',
  },
  dark: {
    stroke: '#cccccc',
    fill: '#1f2020',
    width: 1,
    shadow: false,
    frame: '#cccccc',
    frameFill: '#f9fffe0d',
    separator: '#2f2f2f',
    dots: '#cccccc',
  },
  forest: {
    stroke: '#13540c',
    fill: '#cde498',
    width: 1,
    shadow: false,
    frame: '#13540c',
    frameFill: '#3333330d',
    separator: '#b4e599',
    dots: '#13540c',
  },
  neutral: {
    stroke: '#999999',
    fill: '#eeeeee',
    width: 1,
    shadow: false,
    frame: '#999999',
    frameFill: '#3333330d',
    separator: '#e3e3e3',
    dots: '#999999',
  },
  base: {
    stroke: '#d9cfbc',
    fill: '#fff4dd',
    width: 1,
    shadow: false,
    frame: '#d9cfbc',
    frameFill: '#3333330d',
    separator: '#cfbcd9',
    dots: '#d9cfbc',
  },
  redux: {
    stroke: '#28253d',
    fill: '#ffffff',
    width: 2,
    shadow: true,
    frame: '#28253d',
    frameFill: '#28253d0d',
    separator: '#adadad',
    dots: '#28253d',
  },
  'redux-dark': {
    stroke: '#ffffff',
    fill: '#111113',
    width: 2,
    shadow: true,
    frame: '#ffffff',
    frameFill: '#dfe0e00d',
    separator: '#2f2f2f',
    dots: '#ffffff',
  },
  'redux-color': {
    stroke: '#2dd4bf',
    fill: '#f0fdfa',
    width: 2,
    shadow: true,
    frame: '#facc15',
    frameFill: '#fefce8',
    separator: '#adadad',
    dots: '#28253d',
  },
  'redux-dark-color': {
    stroke: '#2dd4bf',
    fill: '#111113',
    width: 2,
    shadow: true,
    frame: '#facc15',
    frameFill: '#dfe0e00d',
    separator: '#2f2f2f',
    dots: '#ffffff',
  },
  neo: {
    stroke: 'gradient',
    fill: '#ffffff',
    width: 2,
    shadow: true,
    frame: 'gradient',
    frameFill: '#0000000d',
    separator: '#b3b3b3',
    dots: '#000000',
  },
  'neo-dark': {
    stroke: 'gradient',
    fill: '#2a2020',
    width: 2,
    shadow: true,
    frame: 'gradient',
    frameFill: '#dfe0e00d',
    separator: '#6c6d6d',
    dots: '#cccccc',
  },
};

/**
 * What the hand-drawn hook gets for the frame and the card in each theme (D152, D301, D302): the
 * paint they have without the plugin (`nodeBorder` or their palette slot, the frame filled
 * `flowContainerBkg` where no slot fills it (D953), the card filled, the shadow where the theme
 * has one).
 */
const V12_HAND_DRAWN: Readonly<Record<string, string>> = {
  default: 'frame #9370db #3333330d -; card #9370db #ececff',
  dark: 'frame #cccccc #f9fffe0d -; card #cccccc #1f2020',
  forest: 'frame #13540c #3333330d -; card #13540c #cde498',
  neutral: 'frame #999999 #3333330d -; card #999999 #eeeeee',
  base: 'frame #d9cfbc #3333330d -; card #d9cfbc #fff4dd',
  redux: 'frame #28253d #28253d0d F; card #28253d #ffffff',
  'redux-dark': 'frame #ffffff #dfe0e00d F; card #ffffff #111113',
  'redux-color': 'frame #facc15 #fefce8 F; card #818cf8 #eef2ff',
  'redux-dark-color': 'frame #facc15 #dfe0e00d F; card #818cf8 #111113',
  neo: 'frame gradient #0000000d F; card gradient #ffffff',
  'neo-dark': 'frame gradient #dfe0e00d F; card gradient #2a2020',
};

/** The start-tag attributes of the first `<tag>` in `svg` from the tag that holds `from` on. */
function first(svg: string, tag: string, from: string): Record<string, string> {
  const at = svg.lastIndexOf('<', svg.indexOf(from));
  const m = new RegExp(`<${tag}\\b([^>]*?)/?>`).exec(svg.slice(at));
  const out: Record<string, string> = {};
  for (const a of m![1]!.matchAll(/([\w:-]+)="([^"]*)"/g)) out[a[1]!] = a[2]!;
  return out;
}

async function v13(name: ThemeName): Promise<Paint> {
  // The frame (`group`) and the card (the `flow-collapsed` rect) as a drawer receives them.
  const sketched: { frame?: Attrs; card?: Attrs } = {};
  const outline: OutlineDraw = (role, _tag, attrs) => {
    if (role === 'group') sketched.frame ??= attrs;
    if (role === 'node' && attrs.class === 'flow-collapsed') sketched.card = attrs;
    return false;
  };
  const r = await renderAgentflowForTest(SOURCE, { config: { theme: name }, outline });
  const theme = createTheme(await loadTheme(name), {
    diagram: agentflow.theme,
    cssVariables: false,
  });
  // An alias `var(--_x)` resolves to the theme variable it is declared for.
  const aliases = new Map(
    [...r.svg.matchAll(/--_([\w-]+):var\(--mermaid-([\w-]+),/g)].map((m) => [m[1]!, m[2]!])
  );
  const resolve = (v: string | undefined): string => {
    if (v === undefined) return 'none';
    if (v.startsWith('url(')) return 'gradient';
    const alias = /^var\(--_([\w-]+)\)$/.exec(v)?.[1];
    return alias ? hex(theme.value(aliases.get(alias)!), (x) => x) : hex(v, (x) => x);
  };
  const paint = (v: Attrs['stroke']): string => resolve(v);
  const task = first(r.svg, 'rect', 'data-id="t2"');
  const frame = first(r.svg, 'rect', 'data-id="outer"');
  return {
    stroke: resolve(task.stroke),
    fill: resolve(task.fill),
    width: theme.number('strokeWidth'),
    shadow: task.filter !== undefined && frame.filter !== undefined,
    frame: resolve(frame.stroke),
    frameFill: resolve(frame.fill),
    separator: resolve(first(r.svg, 'line', 'collapsed-separator').stroke),
    dots: resolve(first(r.svg, 'circle', 'collapsed-indicator').fill),
    handDrawn: `frame ${paint(sketched.frame?.stroke)} ${paint(sketched.frame?.fill)} ${
      sketched.frame?.filter === undefined ? '-' : 'F'
    }; card ${paint(sketched.card?.stroke)} ${paint(sketched.card?.fill)}`,
  };
}

describe('agentflow paints against their expected values in all eleven themes', () => {
  it('draws every expected paint in every theme', async () => {
    const found: string[] = [];
    // The themes v12 has too: the new `default` and `dark` have no expected values here (D909).
    for (const name of V12_THEME_NAMES) {
      const now = await v13(name);
      const old = v12ThemeName(name);
      const then: Paint = { ...V12[old]!, handDrawn: V12_HAND_DRAWN[old]! };
      for (const key of Object.keys(then) as (keyof Paint)[])
        if (now[key] !== then[key])
          found.push(`${name}.${key} v13 ${now[key]} expected ${then[key]}`);
    }
    expect(found).toEqual([]);
  });
});
