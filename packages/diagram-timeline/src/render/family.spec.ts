import { describe, expect, it } from 'vitest';
import { PALETTE_LIMIT } from '@mermaid-js/core/theme';
import * as fx from '../layout/fixtures.ts';
import type { TimelineBox } from '../layout/index.ts';
import type { TimelineModel } from '../model.ts';
import { PALETTE_SLOTS } from './paint.ts';
import { elementsOf, type Element } from './properties.fixtures.ts';
import { renderForTest } from './testing.fixtures.ts';

/**
 * What each theme family draws (spec #291 "v12 family differences", D227, D257), read off the
 * SVG. Expected colours are v12 12.2.0's (`01-v12-timeline.md` §6): default `cScale0`
 * hsl(240 100% 76.27%) is #8686ff, `cScaleInv0` hsl(60 100% 86.27%) is #ffffb9.
 */
async function draw(model: TimelineModel, config: Record<string, unknown>, cssVariables?: boolean) {
  const r = await renderForTest(model, { config, cssVariables });
  const els = elementsOf(r.svg).elements;
  // The group of the box `ast` (sections carry their id on the node group itself).
  const node = (ast: string): Element[] => {
    const i = els.findIndex(
      (e) => e.attrs.class?.startsWith('timeline-node') && e.attrs['data-id'] === ast
    );
    const out: Element[] = [];
    for (let k = i + 1; k < els.length && !els[k]!.attrs.class?.startsWith('timeline-node'); k++) {
      if (els[k]!.attrs['data-id'] !== undefined && els[k]!.tag !== 'text') break;
      out.push(els[k]!);
    }
    return [els[i]!, ...out];
  };
  const part = (ast: string, tag: string) => node(ast).find((e) => e.tag === tag);
  return { r, els, node, part };
}

describe('classic themes (v12 genSections, svgDraw.js)', () => {
  it('fills boxes from cScale, text from cScaleLabel, a 3 px cScaleInv rule, no outline', async () => {
    const d = await draw(fx.sections, { theme: 'classic' });
    expect(d.node('sec:1')[0]!.attrs.class).toBe('timeline-node section--1');
    const path = d.part('sec:1', 'path')!;
    expect(path.attrs).toMatchObject({ class: 'node-bkg', fill: '#8686ff' });
    expect(path.attrs.stroke).toBeUndefined();
    expect(path.attrs.filter).toBeUndefined();
    expect(d.part('sec:1', 'line')!.attrs).toMatchObject({
      class: 'node-line--1',
      stroke: '#ffffb9',
      'stroke-width': '3',
    });
    expect(d.part('sec:1', 'text')!.attrs.fill).toBe('#ffffff');
    expect(d.part('sec:1', 'text')!.attrs['font-weight']).toBeUndefined();
  });

  it('rounds the top corners by 5 and keeps the bottom square', async () => {
    const d = await draw(fx.simple, { theme: 'forest' });
    const b = d.r.layout.periods[0]!;
    const path = d.part('per:1', 'path')!.attrs.d!;
    expect(path).toBe(
      `M${b.x},${+(b.y + b.height).toFixed(2)}L${b.x},${b.y + 5}Q${b.x},${b.y} ${b.x + 5},${b.y}` +
        `L${b.x + b.width - 5},${b.y}Q${b.x + b.width},${b.y} ${b.x + b.width},${b.y + 5}` +
        `L${b.x + b.width},${+(b.y + b.height).toFixed(2)}Z`
    );
  });

  it('draws the axis at 4 px and the connectors at 2 px, dashed, in cScaleLabel11', async () => {
    const d = await draw(fx.simple, {
      theme: 'classic',
      themeVariables: { cScaleLabel11: '#123456' },
    });
    const lines = d.els.filter((e) => e.tag === 'line' && !e.attrs.class);
    const axis = lines.at(-1)!;
    expect(axis.attrs).toMatchObject({ stroke: '#123456', 'stroke-width': '4' });
    expect(axis.attrs['stroke-dasharray']).toBeUndefined();
    for (const c of lines.slice(0, -1))
      expect(c.attrs).toMatchObject({
        stroke: '#123456',
        'stroke-width': '2',
        'stroke-dasharray': '5, 5',
      });
  });

  it('places a label half its padding below the top, its first line centred 1em lower', async () => {
    const d = await draw(fx.simple, { theme: 'classic' });
    const b = d.r.layout.periods[0]!;
    const text = d.part('per:1', 'text')!;
    // One line at 16 px: the line box centre is 20 / 2 + 16 below the top.
    const lineHeight = b.label.lineHeight;
    expect(Number(text.attrs.y)).toBeCloseTo(b.y + 10 + 16 - lineHeight / 2 + b.label.baseline, 1);
  });
});

describe('redux themes (v12 genReduxSections)', () => {
  it('draws square boxes in mainBkg with a nodeBorder outline at strokeWidth and the shadow', async () => {
    const d = await draw(fx.sections, { theme: 'redux' });
    const path = d.part('per:1', 'path')!;
    expect(path.attrs.d).not.toContain('Q');
    expect(path.attrs).toMatchObject({
      fill: 'var(--_mb)',
      stroke: 'var(--_nb)',
      'stroke-width': 'var(--_sw)',
      filter: 'var(--_ds)',
    });
    expect(d.part('per:1', 'line')).toBeUndefined();
    expect(d.part('per:1', 'text')!.attrs).toMatchObject({
      fill: 'var(--_nb)',
      'font-weight': '600',
    });
    expect(d.r.svg).toContain(
      '--_ds:var(--mermaid-dropShadow,drop-shadow(4px 4px 0 rgb(0 0 0 / 0.06)))'
    );
  });

  it('draws the axis and connectors in nodeBorder at strokeWidth', async () => {
    const d = await draw(fx.simple, { theme: 'redux-dark' });
    for (const l of d.els.filter((e) => e.tag === 'line'))
      expect(l.attrs).toMatchObject({ stroke: 'var(--_nb)', 'stroke-width': '2' });
  });

  it('places a period label its whole padding below the top, an event label half plus 3', async () => {
    const d = await draw(fx.simple, { theme: 'redux' });
    const p = d.r.layout.periods[1]!;
    const e = p.events[0]!;
    const centre = (b: TimelineBox, off: number) =>
      b.y + off + 14 - b.label.lineHeight / 2 + b.label.baseline;
    expect(Number(d.part(p.ast, 'text')!.attrs.y)).toBeCloseTo(centre(p, 20), 1);
    expect(Number(d.part(e.ast, 'text')!.attrs.y)).toBeCloseTo(centre(e, 13), 1);
  });

  it('fills redux-color boxes with the border palette slot, stamped with data-color-id (D257)', async () => {
    const d = await draw(fx.sections, { theme: 'redux-color' });
    const [g, path] = d.node('sec:2');
    expect(g!.attrs['data-color-id']).toBe('color-1');
    expect(path!.attrs.fill).toBe(path!.attrs.stroke);
    expect(path!.attrs.fill).toMatch(/^#/);
  });

  it('keeps mainBkg in redux-dark-color, whose fill palette is empty, with the slot outline', async () => {
    const d = await draw(fx.sections, { theme: 'redux-dark-color' });
    const path = d.part('sec:2', 'path')!;
    expect(path.attrs.fill).toBe('var(--_mb)');
    expect(path.attrs.stroke).toMatch(/^#/);
  });

  it('turns per-slot colour on in any redux theme that is given a border palette', async () => {
    const d = await draw(fx.sections, {
      theme: 'redux',
      themeVariables: { borderColorArray: ['#ff0000', '#00ff00'] },
    });
    expect(d.part('sec:2', 'path')!.attrs.stroke).toBe('#00ff00');
  });
});

describe('indigo themes (D909: redux geometry, tint and outline)', () => {
  // Tailwind 400 and 50 of slots 0 and 1; in dark the 400 mixed 16% into the page (#13141f).
  it('default: a box fills its slot’s pale tint with the slot’s outline, text and lines in the ink', async () => {
    const d = await draw(fx.sections, { theme: 'default' }, false);
    const [g, path] = d.node('sec:2');
    expect(g!.attrs['data-color-id']).toBe('color-1');
    expect(path!.attrs).toMatchObject({ fill: '#f0fdfa', stroke: '#2dd4bf', 'stroke-width': '2' });
    expect(path!.attrs.d).not.toContain('Q');
    expect(d.part('sec:1', 'path')!.attrs).toMatchObject({ fill: '#fdf4ff', stroke: '#e879f9' });
    expect(d.part('sec:2', 'text')!.attrs).toMatchObject({ fill: '#1f2240', 'font-weight': '600' });
    for (const l of d.els.filter((e) => e.tag === 'line'))
      expect(l.attrs).toMatchObject({ stroke: '#1f2240', 'stroke-width': '2' });
    for (const a of d.els.filter((e) => e.attrs.class === 'arrowhead'))
      expect(a.attrs.fill).toBe('#1f2240');
  });

  it('dark: the outline colour mixed into the page as the fill, the light ink', async () => {
    const d = await draw(fx.sections, { theme: 'dark' }, false);
    expect(d.part('sec:2', 'path')!.attrs).toMatchObject({ fill: '#173339', stroke: '#2dd4bf' });
    expect(d.part('sec:2', 'text')!.attrs.fill).toBe('#e8e9f7');
    for (const l of d.els.filter((e) => e.tag === 'line')) expect(l.attrs.stroke).toBe('#e8e9f7');
    for (const a of d.els.filter((e) => e.attrs.class === 'arrowhead'))
      expect(a.attrs.fill).toBe('#e8e9f7');
  });

  it.each(['default', 'dark'])(
    '%s: paints an event as its period, not brightened',
    async (theme) => {
      const d = await draw(fx.simple, { theme }, false);
      const period = d.part('per:1', 'path')!.attrs;
      const event = d.part('ev:1.1', 'path')!.attrs;
      expect([event.fill, event.stroke]).toEqual([period.fill, period.stroke]);
      expect(d.part('ev:1.1', 'text')!.attrs.fill).toBe(d.part('per:1', 'text')!.attrs.fill);
    }
  );

  it('follows textColor, lineColor and the border palette, wrapping a short list', async () => {
    const many = fx.timeline(Array.from({ length: 4 }, (_, i) => [`${2000 + i}`] as const));
    const themeVariables = {
      textColor: '#010101',
      lineColor: '#020202',
      borderColorArray: ['#ff0000', '#00ff00', '#0000ff'],
    };
    const d = await draw(many, { themeVariables }, false);
    expect(d.part('per:2', 'path')!.attrs.stroke).toBe('#00ff00');
    expect(d.part('per:4', 'path')!.attrs.stroke).toBe('#ff0000');
    expect(d.part('per:4', 'path')!.attrs.fill).toBe(d.part('per:1', 'path')!.attrs.fill);
    expect(d.part('per:1', 'text')!.attrs.fill).toBe('#010101');
    expect(d.els.find((e) => e.tag === 'line')!.attrs.stroke).toBe('#020202');
  });

  it('declares its colours as variables, so theme auto switches them with the page', async () => {
    const d = await draw(fx.simple, { theme: 'auto' });
    const path = d.part('per:1', 'path')!.attrs;
    expect(path.fill).toBe('var(--_tlf0)');
    expect(path.stroke).toBe('var(--_tlb0)');
    expect(d.part('per:1', 'text')!.attrs.fill).toBe('var(--_tx)');
    expect(d.part('ev:1.1', 'path')!.attrs.fill).toBe('var(--_tlf0)');
  });

  it.each(['default', 'dark'])(
    '%s: honours cScale<n> and cScaleLabel<n> overrides, keeping tints on other slots (D949, #9377)',
    async (theme) => {
      const d = await draw(
        fx.sections,
        {
          theme,
          themeVariables: {
            cScale0: '#ff0000',
            cScaleLabel0: '#ffffff',
            cScale1: '#00ff00',
          },
        },
        false
      );
      expect(d.part('sec:1', 'path')!.attrs).toMatchObject({ fill: '#ff0000', stroke: '#ff0000' });
      expect(d.part('sec:1', 'text')!.attrs.fill).toBe('#ffffff');
      expect(d.part('sec:2', 'path')!.attrs).toMatchObject({ fill: '#00ff00', stroke: '#00ff00' });
      expect(d.part('sec:2', 'text')!.attrs.fill).toBe(theme === 'dark' ? '#e8e9f7' : '#1f2240');
    }
  );

  it('selects cScale<n> and cScaleLabel<n> independently of a short borderColorArray (D949)', async () => {
    const many = fx.timeline([['2000'], ['2001'], ['2002']]);
    const d = await draw(
      many,
      {
        theme: 'default',
        themeVariables: {
          borderColorArray: ['#aa0000'],
          cScale0: '#111111',
          cScale1: '#123456',
          cScaleLabel1: '#abcdef',
        },
      },
      false
    );
    expect(d.part('per:1', 'path')!.attrs).toMatchObject({ fill: '#111111', stroke: '#111111' });
    expect(d.part('per:2', 'path')!.attrs).toMatchObject({ fill: '#123456', stroke: '#123456' });
    expect(d.part('per:2', 'text')!.attrs.fill).toBe('#abcdef');
    // Slot 2 is untouched: keeps borderColorArray[0] tint and outline, without leaking cScale0.
    expect(d.part('per:3', 'path')!.attrs).toMatchObject({ fill: '#fdf4ff', stroke: '#aa0000' });
    expect(d.part('per:3', 'text')!.attrs.fill).toBe('#1f2240');
  });

  it.each(['redux', 'redux-dark', 'redux-color', 'redux-dark-color'])(
    '%s: honours author cScale<n> and cScaleLabel<n> overrides (D949)',
    async (theme) => {
      const base = await draw(fx.sections, { theme }, false);
      const d = await draw(
        fx.sections,
        {
          theme,
          themeVariables: { cScale0: '#ff0000', cScaleLabel0: '#ffffff' },
        },
        false
      );
      expect(d.part('sec:1', 'path')!.attrs).toMatchObject({ fill: '#ff0000', stroke: '#ff0000' });
      expect(d.part('sec:1', 'text')!.attrs.fill).toBe('#ffffff');
      // Untouched slot keeps the theme's exact default paint.
      expect(d.part('sec:2', 'path')!.attrs).toEqual(base.part('sec:2', 'path')!.attrs);
      expect(d.part('sec:2', 'text')!.attrs.fill).toBe(base.part('sec:2', 'text')!.attrs.fill);
    }
  );

  it.each(['neo', 'neo-dark'])(
    '%s: honours author cScale<n>, cScaleLabel<n> and cScaleInv<n> under gradient (D949)',
    async (theme) => {
      const base = await draw(fx.sections, { theme });
      const d = await draw(fx.sections, {
        theme,
        themeVariables: { cScale0: '#ff0000', cScaleLabel0: '#ffffff', cScaleInv0: '#00ff00' },
      });
      expect(d.part('sec:1', 'path')!.attrs).toMatchObject({
        fill: '#ff0000',
        stroke: 'url(#mermaid-0-gradient)',
      });
      expect(d.part('sec:1', 'text')!.attrs.fill).toBe('#ffffff');
      expect(d.part('sec:1', 'line')!.attrs.stroke).toBe('#00ff00');
      expect(d.part('sec:2', 'path')!.attrs.fill).toBe(base.part('sec:2', 'path')!.attrs.fill);
      expect(d.part('sec:2', 'line')!.attrs.stroke).toBe(base.part('sec:2', 'line')!.attrs.stroke);
    }
  );

  it.each([
    ['useGradient: true', { useGradient: true }],
    ['empty borderColorArray', { borderColorArray: [] }],
  ])('default with %s still honours cScale<n> and cScaleLabel<n> (D949)', async (_, extra) => {
    const d = await draw(
      fx.sections,
      {
        theme: 'default',
        themeVariables: { ...extra, cScale0: '#ff0000', cScaleLabel0: '#ffffff' },
      },
      false
    );
    expect(d.part('sec:1', 'path')!.attrs).toMatchObject({ fill: '#ff0000', stroke: '#ff0000' });
    expect(d.part('sec:1', 'text')!.attrs.fill).toBe('#ffffff');
  });

  it('honours whole-list cScale / cScaleLabel overrides (array and comma string) and ignores invalid lists (D949)', async () => {
    const csv = await draw(
      fx.sections,
      {
        theme: 'default',
        themeVariables: {
          cScale: 'rgb(255, 0, 0), #00ff00',
          cScaleLabel: '#ffffff, #111111',
        },
      },
      false
    );
    expect(csv.part('sec:1', 'path')!.attrs).toMatchObject({
      fill: 'rgb(255, 0, 0)',
      stroke: 'rgb(255, 0, 0)',
    });
    expect(csv.part('sec:1', 'text')!.attrs.fill).toBe('#ffffff');
    expect(csv.part('sec:2', 'path')!.attrs).toMatchObject({ fill: '#00ff00', stroke: '#00ff00' });
    expect(csv.part('sec:2', 'text')!.attrs.fill).toBe('#111111');

    const arr = await draw(
      fx.sections,
      { theme: 'redux', themeVariables: { cScale: ['#123456', '#654321'] } },
      false
    );
    expect(arr.part('sec:1', 'path')!.attrs.fill).toBe('#123456');
    expect(arr.part('sec:2', 'path')!.attrs.fill).toBe('#654321');

    const base = await draw(fx.sections, { theme: 'default' }, false);
    const invalid = await draw(
      fx.sections,
      { theme: 'default', themeVariables: { cScale: ['not-a-color'], cScaleLabel: [] } },
      false
    );
    expect(invalid.part('sec:1', 'path')!.attrs).toEqual(base.part('sec:1', 'path')!.attrs);

    // Trailing, leading and repeated commas drop empty fields, matching core's `splitTopLevel`.
    const trailing = await draw(
      fx.sections,
      { theme: 'default', themeVariables: { cScale: '#ff0000,', cScaleLabel: ',#ffffff,,' } },
      false
    );
    expect(trailing.part('sec:1', 'path')!.attrs).toMatchObject({
      fill: '#ff0000',
      stroke: '#ff0000',
    });
    expect(trailing.part('sec:1', 'text')!.attrs.fill).toBe('#ffffff');
    expect(trailing.part('sec:2', 'path')!.attrs).toMatchObject({
      fill: '#ff0000',
      stroke: '#ff0000',
    });

    const neoTrailing = await draw(fx.sections, {
      theme: 'neo',
      themeVariables: { cScale: '#ff0000,', cScaleInv: '#00ff00,' },
    });
    expect(neoTrailing.part('sec:1', 'path')!.attrs.fill).toBe('#ff0000');
    expect(neoTrailing.part('sec:1', 'line')!.attrs.stroke).toBe('#00ff00');

    // Unbalanced parentheses are rejected just like core's `splitTopLevel`.
    for (const bad of ['rgb(255, 0, 0', '#ff0000)']) {
      const rejected = await draw(
        fx.sections,
        { theme: 'default', themeVariables: { cScale: bad } },
        false
      );
      expect(rejected.part('sec:1', 'path')!.attrs).toEqual(base.part('sec:1', 'path')!.attrs);
    }
  });

  it('keeps the redux paint where the theme is given no border palette', async () => {
    const d = await draw(fx.simple, { themeVariables: { borderColorArray: [] } });
    expect(d.part('per:1', 'path')!.attrs).toMatchObject({
      fill: 'var(--_mb)',
      stroke: 'var(--_nb)',
    });
    expect(d.part('per:1', 'text')!.attrs.fill).toBe('var(--_nb)');
  });

  it('is a flag, not a theme name: timelineTintedBoxes turns it on and off (D152)', async () => {
    const off = await draw(fx.sections, { themeVariables: { timelineTintedBoxes: false } });
    const redux = await draw(fx.sections, { theme: 'redux-color' });
    const path = off.part('sec:2', 'path')!.attrs;
    expect(path.fill).toBe(path.stroke);
    expect(path.fill).toBe(redux.part('sec:2', 'path')!.attrs.fill);
    expect(off.part('sec:2', 'text')!.attrs.fill).toBe('var(--_nb)');
  });
});

describe('neo themes (D227: classic geometry, gradient outlines, mainBkg fill)', () => {
  it('keeps the rounded corners and the rule, fills mainBkg and outlines with the gradient', async () => {
    const d = await draw(fx.simple, { theme: 'neo' });
    expect(d.r.svg).toMatch(/^<svg [^>]*><defs><linearGradient id="mermaid-0-gradient"/);
    const path = d.part('per:1', 'path')!;
    expect(path.attrs.d).toContain('Q');
    expect(path.attrs).toMatchObject({
      fill: 'var(--_mb)',
      stroke: 'url(#mermaid-0-gradient)',
      'stroke-width': '2',
    });
    expect(path.attrs.filter).toBeUndefined();
    // A zero-height line can't take the gradient: the rule is plain (D185).
    expect(d.part('per:1', 'line')!.attrs).toMatchObject({
      stroke: 'var(--_nb)',
      'stroke-width': '2',
    });
  });

  it('draws classic boxes plain when the gradient is turned off', async () => {
    const d = await draw(fx.simple, { theme: 'neo-dark', themeVariables: { useGradient: false } });
    expect(d.r.svg).not.toContain('<defs>');
    const path = d.part('per:1', 'path')!;
    expect(path.attrs.fill).toMatch(/^#/);
    expect(path.attrs.stroke).toBeUndefined();
  });
});

describe('an author’s lineColor (#4263)', () => {
  /** The paint of the axis, the connectors and their arrowheads, not the rules under boxes. */
  const linePaints = (d: Awaited<ReturnType<typeof draw>>) => {
    const lines = d.els.filter((e) => e.tag === 'line' && !e.attrs.class);
    const heads = d.els.filter((e) => e.attrs.class === 'arrowhead');
    expect(lines.length).toBe(d.r.layout.connectors.length + 1);
    expect(heads.length).toBe(lines.length);
    return new Set([...lines.map((e) => e.attrs.stroke), ...heads.map((e) => e.attrs.fill)]);
  };
  const THEMES = [
    ...['default', 'dark', 'classic', 'classic-dark', 'base', 'forest', 'neutral'],
    ...['redux', 'redux-dark', 'redux-color', 'redux-dark-color', 'neo', 'neo-dark'],
  ];

  it.each(THEMES)(
    '%s: colours the axis, connectors and arrowheads, and only those',
    async (theme) => {
      for (const model of [fx.simple, fx.verticalSimple]) {
        const base = await draw(model, { theme }, false);
        const d = await draw(model, { theme, themeVariables: { lineColor: '#ff0000' } }, false);
        expect(linePaints(d)).toEqual(new Set(['#ff0000']));
        const boxes = (x: typeof d) =>
          x.els.filter((e) => e.tag === 'text' || e.attrs.class?.startsWith('node-'));
        expect(boxes(d)).toEqual(boxes(base));
      }
    }
  );

  it.each(['base', 'redux'])('%s: is a live variable, declared on the root', async (theme) => {
    const d = await draw(fx.simple, { theme, themeVariables: { lineColor: '#ff0000' } });
    expect(linePaints(d)).toEqual(new Set(['var(--_l)']));
    expect(d.r.svg).toContain('--_l:var(--mermaid-lineColor,#ff0000)');
    // Every alias drawn with is declared, nodeBorder's too.
    for (const [, alias] of d.r.svg.matchAll(/="var\((--_\w+)\)"/g))
      expect(d.r.svg).toContain(`${alias}:`);
  });

  it('colours the lines under theme auto, also without the tinted boxes', async () => {
    for (const extra of [{}, { timelineTintedBoxes: false }, { timelineScaleColors: true }]) {
      const themeVariables = { ...extra, lineColor: '#ff0000' };
      const d = await draw(fx.simple, { theme: 'auto', themeVariables });
      expect(linePaints(d)).toEqual(new Set(['var(--_l)']));
      const declared = [...d.r.svg.matchAll(/--_l:([^;}"]*)/g)].map((m) => m[1]);
      expect(declared.length).toBeGreaterThan(0);
      for (const value of declared) expect(value).toBe('var(--mermaid-lineColor,#ff0000)');
    }
  });

  it('wins over cScaleLabel11, which keeps colouring the text in slot 11', async () => {
    const twelve = fx.timeline(Array.from({ length: 12 }, (_, i) => [`${2000 + i}`] as const));
    const themeVariables = { lineColor: '#ff0000', cScaleLabel11: '#123456' };
    const d = await draw(twelve, { theme: 'classic', themeVariables }, false);
    expect(linePaints(d)).toEqual(new Set(['#ff0000']));
    expect(d.part('per:12', 'text')!.attrs.fill).toBe('#123456');
  });

  it('changes nothing for a lineColor the theme derives or drops', async () => {
    const plain = await draw(fx.simple, { theme: 'base' }, false);
    for (const themeVariables of [{ background: '#222222' }, { lineColor: 'not-a-color' }]) {
      const d = await draw(fx.simple, { theme: 'base', themeVariables }, false);
      expect(linePaints(d)).toEqual(linePaints(plain));
    }
  });
});

describe('events (v12 .eventWrapper { filter: brightness(120%) })', () => {
  it('computes 120% brightness into the event colours', async () => {
    const d = await draw(fx.simple, { theme: 'classic' });
    // #8686ff × 1.2 = #a1a1ff; #ffffb9 × 1.2 stays #ffffde.
    expect(d.part('ev:1.1', 'path')!.attrs.fill).toBe('#a1a1ff');
    expect(d.part('ev:1.1', 'line')!.attrs.stroke).toBe('#ffffde');
    expect(d.r.svg).not.toContain('brightness');
  });

  it('brightens theme variables too, but keeps them live under theme auto', async () => {
    const redux = await draw(fx.simple, { theme: 'redux', themeVariables: { mainBkg: '#808080' } });
    expect(redux.part('ev:1.1', 'path')!.attrs.fill).toBe('#9a9a9a');
    // Without the border palette, so the fill is mainBkg, a colour that switches with the page.
    // The plain outline brightens with the rest of the group (#404040 × 1.2 = #4d4d4d).
    const outlined = await draw(fx.simple, {
      theme: 'redux',
      themeVariables: { nodeBorder: '#404040' },
    });
    expect(outlined.part('ev:1.1', 'path')!.attrs.stroke).toBe('#4d4d4d');
    expect(outlined.part('per:1', 'path')!.attrs.stroke).toBe('var(--_nb)');
    // A gradient outline is not brightened.
    const grad = await draw(fx.simple, { theme: 'redux', themeVariables: { useGradient: true } });
    expect(grad.part('ev:1.1', 'path')!.attrs.stroke).toBe('url(#mermaid-0-gradient)');
    const auto = await draw(fx.simple, {
      theme: 'auto',
      themeVariables: { borderColorArray: [], bkgColorArray: [] },
    });
    expect(auto.part('ev:1.1', 'path')!.attrs.fill).toBe('var(--_mb)');
  });
});

describe('slots and classes', () => {
  it('numbers classes section-<slot mod 12 − 1>, as v12 does', async () => {
    const many = fx.timeline(Array.from({ length: 14 }, (_, i) => [`${2000 + i}`] as const));
    const d = await draw(many, { theme: 'classic' });
    const classes = d.els
      .filter((e) => e.attrs.class?.startsWith('timeline-node'))
      .map((e) => e.attrs.class);
    expect(classes[0]).toBe('timeline-node section--1');
    expect(classes[11]).toBe('timeline-node section-10');
    expect(classes[12]).toBe('timeline-node section--1');
  });

  it('gives boxes that share a section-<n> class one colour, past slot 11', async () => {
    const many = fx.timeline(Array.from({ length: 14 }, (_, i) => [`${2000 + i}`] as const));
    const five = ['#110000', '#220000', '#330000', '#440000', '#550000'];
    const classic = await draw(many, { theme: 'classic', themeVariables: { cScale: five } });
    // Slot 12 is class section--1 like slot 0: (12 mod 12) mod 5 = 0, not 12 mod 5 = 2.
    expect(classic.part('per:13', 'path')!.attrs.fill).toBe(
      classic.part('per:1', 'path')!.attrs.fill
    );
    const redux = await draw(many, {
      theme: 'redux-color',
      themeVariables: { borderColorArray: five, bkgColorArray: five },
    });
    const [g12, p12] = redux.node('per:13');
    const [g0, p0] = redux.node('per:1');
    expect(g12!.attrs['data-color-id']).toBe(g0!.attrs['data-color-id']);
    expect(p12!.attrs.fill).toBe(p0!.attrs.fill);
  });

  it('paints every period in slot 0 under disableMulticolor', async () => {
    const d = await draw(fx.seven, { theme: 'classic', timeline: { disableMulticolor: true } });
    const fills = new Set(fx.seven.periods.map((p) => d.part(p.ast, 'path')!.attrs.fill));
    expect(fills).toEqual(new Set(['#8686ff']));
  });

  it('follows cScale<n> and cScaleLabel<n> overrides (D258)', async () => {
    const d = await draw(fx.sections, {
      theme: 'classic',
      themeVariables: { cScale1: '#ff0000', cScaleLabel1: '#00ff00', cScaleInv1: '#0000ff' },
    });
    expect(d.part('sec:2', 'path')!.attrs.fill).toBe('#ff0000');
    expect(d.part('sec:2', 'text')!.attrs.fill).toBe('#00ff00');
    expect(d.part('sec:2', 'line')!.attrs.stroke).toBe('#0000ff');
  });
});

describe('label markup (D710, D711)', () => {
  const textOf = (svg: string, ast: string) =>
    new RegExp(`<text data-id="${ast}"[^>]*>(.*?)</text>`).exec(svg)![1]!;
  // A label's runs without the line positions.
  const runs = (svg: string, ast: string) => textOf(svg, ast).replace(/ x="[^"]*" y="[^"]*"/g, '');

  it('draws <b>, <i> and <u> in sections, periods, events and the title; <br> breaks', async () => {
    const m = fx.timeline(['a <b>bold</b> c', ['a <i>it</i> c<br>next', 'a <u>u</u> &amp; c']], {
      title: 'T <b>x</b>',
    });
    const d = await draw(m, { theme: 'classic' });
    expect(runs(d.r.svg, 'sec:1')).toBe(
      '<tspan>a </tspan><tspan font-weight="bold">bold</tspan><tspan> c</tspan>'
    );
    expect(runs(d.r.svg, 'per:1')).toBe(
      '<tspan>a </tspan><tspan font-style="italic">it</tspan><tspan> c</tspan><tspan>next</tspan>'
    );
    expect(runs(d.r.svg, 'ev:1.1')).toBe(
      '<tspan>a </tspan><tspan text-decoration="underline">u</tspan><tspan> &amp; c</tspan>'
    );
    expect(d.r.svg).toMatch(/class="timeline-title"[^>]*>.*<tspan font-weight="bold">x<\/tspan>/);
    expect(d.r.svg).not.toContain('&lt;b&gt;');
  });

  it('draws two code spans with their backticks: the label is not one markdown string', async () => {
    const d = await draw(fx.timeline(['s', ['`npm` or `pnpm`']]), { theme: 'classic' });
    expect(runs(d.r.svg, 'per:1')).toBe('`npm` or `pnpm`');
  });

  it('draws other tags, List<T> and escaped tags as written text (#1440)', async () => {
    const d = await draw(fx.timeline(['s', ['a <span>in</span> c', 'List<T> and &lt;b&gt;']]), {
      theme: 'classic',
    });
    expect(textOf(d.r.svg, 'per:1')).toBe('a &lt;span&gt;in&lt;/span&gt; c');
    expect(textOf(d.r.svg, 'ev:1.1')).toBe('List&lt;T&gt; and &lt;b&gt;');
  });

  it('lays out markdown strings as markdown; markdown elsewhere stays as written (#1368)', async () => {
    const d = await draw(fx.timeline(['"`**md** sec`"', ['"`*em*`"', '**not** md', '`*bare*`']]), {
      theme: 'classic',
    });
    expect(runs(d.r.svg, 'sec:1')).toBe('<tspan font-weight="bold">md</tspan><tspan> sec</tspan>');
    expect(runs(d.r.svg, 'per:1')).toBe('<tspan font-style="italic">em</tspan>');
    expect(textOf(d.r.svg, 'ev:1.1')).toBe('**not** md');
    // Bare backticks are no markdown string: drawn as written.
    expect(textOf(d.r.svg, 'ev:1.2')).toBe('`*bare*`');
  });
});

describe('structure', () => {
  it('wraps periods, events and lines in v12 classes, with labels and connectors data-id only', async () => {
    const d = await draw(fx.simple, { theme: 'classic' });
    const wrapper = d.els.find((e) => e.attrs['data-ast'] === 'per:1')!;
    expect(wrapper.attrs.class).toBe('taskWrapper');
    expect(d.els.find((e) => e.attrs['data-ast'] === 'ev:1.1')!.attrs.class).toBe('eventWrapper');
    const connector = d.els.find(
      (e) => e.attrs.class === 'lineWrapper' && e.attrs['data-id'] === 'per:1'
    )!;
    expect(connector.attrs['data-ast']).toBeUndefined();
    for (const t of d.els.filter((e) => e.tag === 'text'))
      expect(t.attrs['data-ast']).toBeUndefined();
  });

  it('draws arrowheads as filled paths in TD as in LR (D253)', async () => {
    for (const m of [fx.verticalSimple, fx.simple]) {
      const d = await draw(m, { theme: 'classic' });
      const heads = d.els.filter((e) => e.attrs.class === 'arrowhead');
      expect(heads.length).toBe(d.r.layout.connectors.length + 1);
      const { left, tip } = d.r.layout.axis.arrow;
      const n = (v: number) => +v.toFixed(2);
      expect(d.r.svg).toContain(`M${n(left.x)},${n(left.y)}L${n(tip.x)},${n(tip.y)}`);
    }
  });

  it('draws the TD axis first and the LR axis last', async () => {
    const td = await draw(fx.verticalSimple, { theme: 'classic' });
    expect(td.els[1]!.attrs.class).toBe('lineWrapper');
    const lr = await draw(fx.simple, { theme: 'classic' });
    expect(lr.els.at(-3)!.attrs).toEqual({ class: 'lineWrapper' });
  });

  it('draws the title bold at 4ex in textColor, left-aligned where the layout put it (D218, D254)', async () => {
    const d = await draw(fx.simple, { theme: 'classic' });
    const t = d.els.find((e) => e.attrs.class === 'timeline-title')!;
    expect(t.attrs).toMatchObject({
      fill: 'var(--_tx)',
      'font-size': '32',
      'font-weight': '700',
      'text-anchor': 'start',
      x: String(d.r.layout.title!.x),
    });
  });

  it('writes accTitle and accDescr as <title> and <desc> (R-A11Y-1)', async () => {
    const d = await draw(
      { ...fx.simple, accTitle: 'Social media', accDescr: 'When each one began' },
      {}
    );
    expect(d.r.svg).toMatch(/aria-labelledby="mermaid-0-title" aria-describedby="mermaid-0-desc"/);
    expect(d.r.svg).toContain('<title id="mermaid-0-title">Social media</title>');
    expect(d.r.svg).toContain('<desc id="mermaid-0-desc">When each one began</desc>');
  });

  it('sizes the root to 100% with a max-width, or to the drawing when useMaxWidth is off', async () => {
    const on = await draw(fx.simple, {});
    const w = Math.ceil(on.r.layout.bounds.width);
    expect(on.els[0]!.attrs.width).toBe('100%');
    expect(on.els[0]!.attrs.style).toContain(`max-width:${w}px`);
    const off = await draw(fx.simple, { timeline: { useMaxWidth: false } });
    expect(off.els[0]!.attrs).toMatchObject({
      width: String(w),
      height: String(Math.ceil(off.r.layout.bounds.height)),
    });
  });
});

describe('palette slots', () => {
  it('wrap at core’s palette length, kept as a literal to stay out of core’s theme chunk', () => {
    expect(PALETTE_SLOTS).toBe(PALETTE_LIMIT);
  });
});
