import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { layered, titleCrossings, type LayoutGraph } from '@mermaid-js/core/layout';
import { createMermaid } from 'mermaid';
import { REPO_ROOT } from './index.ts';

// `groupTitlePosition` in state and agentflow (D899, mermaid-js/mermaid-v13#1702), through
// `createMermaid().render()`. Both draw a title from the top of its frame, so they take the
// three `top-…` positions and `auto`, which tries those three. A layout loader registered as
// `layered` records each graph the engine is given and the model it returns; a title's place is
// read from the SVG, as a fraction of its frame.
const STATE = 'state-diagram/pr-check/should-render-multiple-composit-states.mmd';
const STATE_REGIONS = 'state-diagram/pr-check/should-render-concurrency-states.mmd';
const COLLAPSED = [
  'agentflow/nightly-check/8-should-redirect-cross-boundary-edges-to-the-collapsed-parent.mmd',
  'agentflow/visual-check/11-redirect-cross-boundary-edges-to-the-collapsed-parent.mmd',
];
const CROWDED: Record<Type, string> = {
  state: 'state-diagram/nightly-check/group-title-position-auto.mmd',
  agentflow: 'agentflow/nightly-check/group-title-position-auto.mmd',
};

type Type = 'state' | 'agentflow';

const CLUSTER =
  /<g class="(?:statediagram-state statediagram-cluster|cluster flow-cluster)[^"]*" data-id="([^"]*)"[^>]*><rect[^>]* x="([^"]*)" y="([^"]*)" width="([^"]*)" height="([^"]*)"[^>]*\/>(?:<rect class="inner" x="[^"]*" y="([^"]*)"[^>]*\/>)?<text class="cluster-label"[^>]* x="([^"]*)" y="([^"]*)"/g;

interface Layout {
  graph: LayoutGraph;
  model: ReturnType<typeof layered>;
}

interface Title {
  /** Where the title is in its frame, each 0 to 1: 0.5 is the middle. */
  across: number;
  down: number;
  /** The title's left and right edges, and the frame's left and right edges. */
  left: number;
  right: number;
  frameLeft: number;
  frameRight: number;
  /** The title's baseline and, in a state, the y of the strip under it. */
  y: number;
  strip: number | undefined;
}

async function render(type: Type, source: string, site: Record<string, unknown> = {}) {
  const layouts: Layout[] = [];
  const m = createMermaid();
  m.initialize({ deterministic: true, ...site });
  m.registerLayoutLoaders([
    {
      name: 'layered',
      loader: () =>
        Promise.resolve((graph: LayoutGraph) => {
          const model = layered(graph);
          layouts.push({ graph, model });
          return model;
        }),
    },
  ]);
  const out = await m.render('mermaid-0', source);
  const titleWidths = new Map(
    (layouts.at(-1)?.graph.groups ?? []).map((g) => [g.id, g.title?.width ?? 0])
  );
  const titles = new Map<string, Title>();
  for (const [, id, x, y, width, height, strip, tx, ty] of out.svg.matchAll(CLUSTER)) {
    const [fx, fy, w, h, tX, tY] = [x, y, width, height, tx, ty].map(Number) as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    const half = (titleWidths.get(id!) ?? 0) / 2;
    titles.set(id!, {
      across: (tX - fx) / w,
      down: (tY - fy) / h,
      left: tX - half,
      right: tX + half,
      frameLeft: fx,
      frameRight: fx + w,
      y: tY,
      strip: strip === undefined ? undefined : Number(strip),
    });
  }
  return { out, titles, layouts, warnings: out.warnings };
}

const read = (name: string) => readFile(join(REPO_ROOT, 'e2e/diagrams', name), 'utf8');
const given = ({ graph }: Layout) =>
  Object.fromEntries(graph.groups.map((g) => [g.id, g.titlePosition]));

const SUBJECTS: readonly { type: Type; name: string; ids: string[]; centred: string[] }[] = [
  {
    type: 'state',
    name: STATE,
    ids: ['TV', 'Console', 'Playing'],
    centred: ['TV', 'Console', 'Playing'],
  },
  {
    type: 'agentflow',
    name: COLLAPSED[0]!,
    ids: ['researcher', 'reporter'],
    centred: ['researcher'],
  },
];

describe.each(SUBJECTS)('$type groupTitlePosition', ({ type, name, ids, centred }) => {
  it('puts each title at the left or the right, inside the frame', async () => {
    const source = await read(name);
    const middle = await render(type, source);
    expect(middle.warnings).toEqual([]);
    // Unset, the engine keeps a title no route crosses in the middle; the D850 pass slides a
    // crossed one along its band (the agentflow reporter here). Keep the centring regression for
    // the titles it does not slide, and the D917 invariant plus the frame bounds for all of them.
    expect(titleCrossings(middle.layouts[0]!.graph, middle.layouts[0]!.model)).toEqual([]);
    for (const id of centred) {
      expect(middle.titles.get(id)!.across, `${id} centred`).toBeCloseTo(0.5, 1);
    }
    for (const id of ids) {
      const t = middle.titles.get(id)!;
      expect(t.left, `${id} left`).toBeGreaterThanOrEqual(t.frameLeft + 12);
      expect(t.right, `${id} right`).toBeLessThanOrEqual(t.frameRight - 12);
    }
    for (const [position, test] of [
      ['top-left', (a: number) => a < 0.45],
      ['top-right', (a: number) => a > 0.55],
    ] as const) {
      const { titles, warnings, layouts } = await render(type, source, {
        [type]: { groupTitlePosition: position },
      });
      expect(warnings).toEqual([]);
      expect(layouts).toHaveLength(1);
      for (const id of ids) {
        const t = titles.get(id)!;
        expect(test(t.across), `${id} ${position}`).toBe(true);
        // Both text edges stay inset from the frame borders, clear of the corner radius.
        expect(t.left, `${id} ${position} left`).toBeGreaterThanOrEqual(t.frameLeft + 12);
        expect(t.right, `${id} ${position} right`).toBeLessThanOrEqual(t.frameRight - 12);
        // The title keeps its height above the content: the same row as without the key.
        expect(t.y).toBeCloseTo(middle.titles.get(id)!.y, 2);
        expect(t.down).toBeLessThan(0.3);
      }
      expect(Object.values(given(layouts[0]!))).toEqual(ids.map(() => position));
    }
  });

  it('is unset, and draws the same, when no key is set', async () => {
    const { layouts, out } = await render(type, await read(name));
    expect(layouts).toHaveLength(1);
    for (const g of layouts[0]!.graph.groups) {
      expect(g.titlePosition).toBeUndefined();
      expect('titleLadder' in g).toBe(false);
    }
    const same = await render(type, await read(name), {
      [type]: { groupTitlePosition: 'top-center' },
    });
    expect(same.out.svg).toBe(out.svg);
  });

  it("takes the type's key over the top-level key, and the top-level key alone", async () => {
    const source = await read(name);
    const both = await render(type, source, {
      groupTitlePosition: 'top-right',
      [type]: { groupTitlePosition: 'top-left' },
    });
    expect(both.warnings).toEqual([]);
    for (const id of ids) expect(both.titles.get(id)!.across).toBeLessThan(0.45);
    const top = await render(type, source, { groupTitlePosition: 'top-right' });
    expect(top.warnings).toEqual([]);
    for (const id of ids) expect(top.titles.get(id)!.across).toBeGreaterThan(0.55);
  });

  it('does not warn on an ignored top-level value when the type key is valid', async () => {
    const { titles, warnings } = await render(type, await read(name), {
      groupTitlePosition: 'bottom-center',
      [type]: { groupTitlePosition: 'top-left' },
    });
    expect(warnings).toEqual([]);
    for (const id of ids) expect(titles.get(id)!.across).toBeLessThan(0.45);
  });

  it('reads the key from front matter', async () => {
    const source = await read(name);
    const { titles, warnings } = await render(
      type,
      `---\nconfig:\n  ${type}:\n    groupTitlePosition: top-right\n---\n${source.replace(/^---[\s\S]*?\n---\n/, '')}`
    );
    expect(warnings).toEqual([]);
    for (const id of ids) expect(titles.get(id)!.across).toBeGreaterThan(0.55);
  });

  it.each([
    [
      'the type',
      (v: string) => ({ [type]: { groupTitlePosition: v } }),
      `${type}.groupTitlePosition`,
    ],
    ['the top level', (v: string) => ({ groupTitlePosition: v }), 'groupTitlePosition'],
  ] as const)('ignores a bottom value from %s with one warning', async (_, site, path) => {
    const source = await read(name);
    const unset = await render(type, source);
    for (const value of ['bottom-left', 'bottom-center', 'bottom-right']) {
      const { out, warnings, layouts } = await render(type, source, site(value));
      expect(warnings.map((w) => w.code)).toEqual([`${type.toUpperCase()}_CONFIG_IGNORED`]);
      expect(warnings[0]).toMatchObject({ path });
      expect(warnings[0]!.message).toContain('top-left, top-center, top-right, auto');
      expect(layouts).toHaveLength(1);
      expect(out.svg).toBe(unset.out.svg);
    }
  });

  it('ignores a value that is not a position, with one warning', async () => {
    const source = await read(name);
    const unset = await render(type, source);
    const { out, warnings } = await render(type, source, {
      [type]: { groupTitlePosition: 'sideways' },
    });
    expect(warnings.map((w) => w.code)).toEqual([`${type.toUpperCase()}_CONFIG_IGNORED`]);
    expect(warnings[0]!.message).toContain('top-left, top-center, top-right, auto');
    expect(out.svg).toBe(unset.out.svg);
  });

  it('falls to the top-level key when its own is not a position', async () => {
    const { titles, warnings } = await render(type, await read(name), {
      groupTitlePosition: 'top-right',
      [type]: { groupTitlePosition: 'bottom-left' },
    });
    expect(warnings.map((w) => w.code)).toEqual([`${type.toUpperCase()}_CONFIG_IGNORED`]);
    for (const id of ids) expect(titles.get(id)!.across).toBeGreaterThan(0.55);
  });

  it('never puts an auto title at the bottom: the layout with the fewest crossings wins', async () => {
    const { layouts, titles, warnings } = await render(type, await read(CROWDED[type]));
    expect(warnings).toEqual([]);
    // Crossed at top-left, top-center and top-right: three layouts, never a fourth.
    expect(layouts.map((l) => Object.values(given(l)))).toEqual([
      ['top-left'],
      ['top-center'],
      ['top-right'],
    ]);
    const counts = layouts.map((l) => titleCrossings(l.graph, l.model).length);
    expect(Math.min(...counts)).toBeGreaterThan(0);
    for (const l of layouts) {
      for (const g of l.graph.groups) {
        expect('titleLadder' in g).toBe(false);
        expect(g.titlePosition).toMatch(/^top-/);
      }
    }
    // The drawn title is where the fewest routes cross it, the earliest on a tie.
    const best = counts.indexOf(Math.min(...counts));
    const place = ['top-left', 'top-center', 'top-right'][best]!;
    const { across } = titles.get('Box')!;
    expect(
      place === 'top-left' ? across < 0.45 : place === 'top-right' ? across > 0.55 : true
    ).toBe(true);
    expect(titles.get('Box')!.down).toBeLessThan(0.3);
  });
});

describe('state composite under a title at the side', () => {
  it('keeps the divider under the title', async () => {
    const source = await read(STATE);
    for (const position of ['top-left', 'top-right']) {
      const { titles } = await render('state', source, { state: { groupTitlePosition: position } });
      for (const id of ['TV', 'Console', 'Playing']) {
        const t = titles.get(id)!;
        // The strip line is below the title's baseline, as it is with the title in the middle.
        expect(t.strip, id).toBeDefined();
        expect(t.strip!).toBeGreaterThan(t.y - 14);
        expect(t.strip!).toBeLessThan(t.y + 14);
      }
    }
  });

  it('insets a side or auto title inside a composite split into -- regions', async () => {
    const source = await read(STATE_REGIONS);
    for (const position of ['top-left', 'top-right', 'auto'] as const) {
      const { titles, warnings } = await render('state', source, {
        state: { groupTitlePosition: position },
      });
      expect(warnings).toEqual([]);
      const t = titles.get('Active')!;
      // Both text edges clear the rounded frame border (rx=12) instead of sitting flush on it.
      expect(t.left, `${position} left`).toBeGreaterThanOrEqual(t.frameLeft + 12);
      expect(t.right, `${position} right`).toBeLessThanOrEqual(t.frameRight - 12);
      if (position === 'top-right') expect(t.across).toBeGreaterThan(0.55);
      else expect(t.across).toBeLessThan(0.45);
    }
  });
});

describe('agentflow text output', () => {
  it('leaves text output as it is, and warns of nothing', async () => {
    const source = await read(COLLAPSED[0]!);
    const text = async (site: Record<string, unknown>) => {
      const m = createMermaid();
      m.initialize({ deterministic: true, ...site });
      return m.render('mermaid-0', source, { format: 'ascii' });
    };
    const plain = await text({});
    for (const value of ['top-right', 'auto', 'bottom-left']) {
      const set = await text({ agentflow: { groupTitlePosition: value } });
      expect(set.text).toBe(plain.text);
      expect(set.warnings).toEqual(plain.warnings);
    }
  });
});

describe('agentflow auto and a collapsed flow', () => {
  it.each(COLLAPSED)('has no route through a title under auto: %s', async (name) => {
    const source = await read(name);
    const plain = await render('agentflow', source);
    // The D850/D917 pass slides a crossed title along its band, so the plain layout has no
    // crossing either. Every top step of agentflow's ladder searches the same band and centre
    // range as the fallback, so no auto step can clear a title the fallback leaves crossed.
    const plainDrawn = plain.layouts[0]!;
    expect(titleCrossings(plainDrawn.graph, plainDrawn.model)).toEqual([]);
    const { layouts, warnings, titles } = await render('agentflow', source, {
      agentflow: { groupTitlePosition: 'auto' },
    });
    expect(warnings).toEqual([]);
    const drawn = layouts.at(-1)!;
    expect(given(drawn)).toEqual({ researcher: 'top-left', reporter: 'top-left' });
    // The top-left route runs 0.5 px inside the title's edge and counts as clear through the
    // slack of `titleCrossings` (T3).
    expect(titleCrossings(drawn.graph, drawn.model)).toEqual([]);
    for (const g of drawn.graph.groups) expect(g.titlePosition).toMatch(/^top-/);
    for (const t of titles.values()) expect(t.down).toBeLessThan(0.3);
    // `auto` is still applied: the researcher title, centred without the key, is moved left by
    // its top-left start.
    expect(plain.titles.get('researcher')!.across).toBeCloseTo(0.5, 2);
    expect(titles.get('researcher')!.across).toBeLessThan(0.45);
  });
});
