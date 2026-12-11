// The C4 renderer (spec #522 T4) through the plugin's own seam: parsed sources laid out and
// drawn with core's render context (`renderC4ForTest`). Structure and classes (D458), the five
// shapes on their laid-out boxes (D446), colours from config, `Update*Style` and the theme table
// (D456) through the colour check (`C4_COLOR_INVALID`), relations with inline arrowheads and
// their `<title>` (D455), the root, and the `w.outline` hook (D301). The corpus properties are
// `conformance/src/c4/render.spec.ts`.
import { describe, expect, it } from 'vitest';
import type { OutlineDraw, OutlineRole } from '@mermaid-js/core/svg';
import { composite, contrastRatio, parseColor, type Rgba } from '@mermaid-js/core/theme';
import { C4_COLOR_INVALID } from '../codes.ts';
import { c4 } from '../plugin.ts';
import { fixtureSource } from '../layout/mmd.fixtures.ts';
import { renderC4ForTest } from './harness.ts';

/** Every `<tag>` start tag's attributes, in document order. */
function elements(svg: string, tag: string): Record<string, string>[] {
  const out: Record<string, string>[] = [];
  for (const m of svg.matchAll(new RegExp(`<(?:${tag})\\b([^>]*?)/?>`, 'g'))) {
    const attrs: Record<string, string> = {};
    for (const a of m[1]!.matchAll(/([\w:-]+)="([^"]*)"/g)) attrs[a[1]!] = a[2]!;
    out.push(attrs);
  }
  return out;
}

const hasClass = (e: Record<string, string>, cls: string): boolean =>
  (e.class ?? '').split(' ').includes(cls);
const byClass = (svg: string, tag: string, cls: string) =>
  elements(svg, tag).filter((e) => hasClass(e, cls));
/** The markup of the first `<g …>` whose start tag holds `attr`, to its matching `</g>`. */
function group(svg: string, attr: string): string {
  const start =
    new RegExp(`<g\\b[^>]*${attr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).exec(svg)?.index ?? -1;
  expect(start, attr).toBeGreaterThanOrEqual(0);
  let depth = 0;
  for (const m of svg.slice(start).matchAll(/<g\b[^>]*?(\/?)>|<\/g>/g)) {
    if (m[0] === '</g>') depth--;
    else if (m[1] !== '/') depth++;
    if (depth === 0) return svg.slice(start, start + m.index + m[0].length);
  }
  throw new Error(`unclosed ${attr}`);
}

/** The element ids written (`id=`, not `data-id=`). */
const ids = (svg: string): string[] =>
  [...svg.matchAll(/(?<![\w-])id="([^"]*)"/g)].map((m) => m[1]!);

const CONTEXT = `C4Context
title System Context
accTitle: Banking
accDescr: The bank's context
Person(customer, "Customer", "A customer of the bank")
Person_Ext(other, "Other")
Enterprise_Boundary(b0, "Bank") {
  System(sys, "Banking System", "Handles accounts")
  SystemDb(db, "Database")
}
Rel(customer, sys, "Uses", "HTTPS")
BiRel(sys, db, "Reads and writes")
Rel_Back(other, customer, "Calls")`;

describe('structure (spec #522 Renderer, D458)', () => {
  it('draws the title, then boundaries, elements and relations, each with data-id and data-ast', async () => {
    const { svg, layout } = await renderC4ForTest(CONTEXT);
    const order = ['class="c4-title"', 'class="c4-boundaries"', 'class="c4-elements"'];
    order.push('class="c4-relations"');
    const at = order.map((s) => svg.indexOf(s));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(elements(svg, 'g').filter((g) => g['data-ast'] !== undefined)).toEqual([
      { class: 'c4-boundary', 'data-id': 'b0', 'data-ast': 'boundary:b0' },
      ...layout.elements.map((e) => ({
        class: `node c4-shape c4-${e.kind}${e.kind.startsWith('external_') ? ' c4-external' : ''}`,
        'data-id': e.alias,
        'data-ast': e.ast,
      })),
    ]);
    // Relations: data-ast on the path only; their text carries data-id.
    expect(byClass(svg, 'path', 'c4-rel').map((p) => [p['data-ast'], p['data-id']])).toEqual([
      ['rel:customer-&gt;sys', 'customer-&gt;sys'],
      ['rel:sys-&gt;db', 'sys-&gt;db'],
      ['rel:other-&gt;customer', 'other-&gt;customer'],
    ]);
    for (const t of elements(svg, 'text')) expect(t['data-ast']).toBeUndefined();
  });

  it('writes v12’s element classes and text sections, the external kinds marked', async () => {
    const { svg } = await renderC4ForTest(CONTEXT);
    const person = group(svg, 'class="node c4-shape c4-person"');
    expect(byClass(person, 'text', 'c4-name')).toHaveLength(1);
    expect(byClass(person, 'text', 'c4-type')).toHaveLength(1);
    expect(byClass(person, 'text', 'c4-descr')).toHaveLength(1);
    expect(person).toContain('>[Person]<');
    expect(person).toContain('font-weight="bold">Customer<');
    const other = group(svg, 'class="node c4-shape c4-external_person c4-external"');
    expect(byClass(other, 'text', 'c4-descr')).toHaveLength(0);
    expect(svg).toContain('>[Software System]<');
  });

  it('writes the accessible title and description, and only their ids', async () => {
    const { svg } = await renderC4ForTest(CONTEXT, { idPrefix: 'd' });
    expect(svg).toContain('aria-labelledby="d-title" aria-describedby="d-desc"');
    expect(svg).toMatch(
      /<title id="d-title">Banking<\/title><desc id="d-desc">The bank\S* context<\/desc>/
    );
    expect(ids(svg)).toEqual(['d-title', 'd-desc']);
    expect(byClass(svg, 'text', 'c4-title')).toHaveLength(1);
    expect(svg).toContain('>System Context</text>');
  });

  it('writes no title, description or ids when the diagram has none', async () => {
    const { svg } = await renderC4ForTest('C4Context\nPerson(a, "A")');
    expect(ids(svg)).toEqual([]);
    expect(svg).not.toMatch(/<title|<desc|aria-labelledby|c4-title/);
  });

  it('sizes the viewBox to the layout’s canvas, and follows c4.useMaxWidth', async () => {
    const { svg, layout } = await renderC4ForTest(CONTEXT);
    const [root] = elements(svg, 'svg');
    const w = Math.ceil(layout.width);
    const h = Math.ceil(layout.height);
    expect(root).toMatchObject({ viewBox: `0 0 ${w} ${h}`, width: '100%', role: 'img' });
    expect(root!['aria-roledescription']).toBe('c4');
    expect(root!.style).toContain(`max-width:${w}px`);
    const fixed = await renderC4ForTest(CONTEXT, { config: { c4: { useMaxWidth: false } } });
    expect(elements(fixed.svg, 'svg')[0]).toMatchObject({ width: String(w), height: String(h) });
  });
});

describe('the five shapes on their laid-out boxes (D446)', () => {
  const SHAPES = `C4Container
Person(p, "P")
Container(r, "R")
ContainerDb(c, "C")
ContainerQueue(q, "Q")
Container(f, "F", $tags="component")`;

  it('draws each outline as the layout’s outline, inner lines as dividers', async () => {
    const roles: [string, OutlineRole, string][] = [];
    const outline: OutlineDraw = (role, tag, attrs) => {
      roles.push([String(attrs.class ?? ''), role, tag]);
      return false;
    };
    const { svg, layout } = await renderC4ForTest(SHAPES, { outline });
    const box = (alias: string) => layout.elements.find((e) => e.alias === alias)!.box;
    const at = (alias: string) => group(svg, `class="node c4-shape c4-${alias}"`);
    const num = (v: string | undefined): number => Number(v);

    const p = box('p');
    const person = group(svg, 'class="node c4-shape c4-person"');
    const [body] = elements(person, 'rect');
    const close = (got: number[], want: number[]): void =>
      got.forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 1));
    // The figure (#683): head radius 0.23 × the width (16 to 80), overlapping the body by 0.27
    // of itself.
    const radius = Math.min(80, Math.max(16, p.width * 0.23));
    const neck = 2 * radius - 0.27 * radius;
    close([body!.x, body!.y, body!.width, body!.height, body!.rx].map(num), [
      p.x,
      p.y + neck,
      p.width,
      p.height - neck,
      12,
    ]);
    const [head] = elements(person, 'circle');
    close([head!.cx, head!.cy, head!.r].map(num), [p.x + p.width / 2, p.y + radius, radius]);

    const r = box('r');
    const [rounded] = elements(at('container'), 'rect');
    expect([rounded!.x, rounded!.width, rounded!.rx].map(num)).toEqual([r.x, r.width, 12]);

    // `fr-rect`: v12's square subroutine, frame lines 8 in.
    const f = box('f');
    const fr = group(svg, 'data-id="f"');
    const [square] = elements(fr, 'rect');
    expect(square!.rx).toBeUndefined();
    const coords = (d: string): number[] => d.split(/[ML,]/).filter(Boolean).map(Number);
    const bottom = f.y + f.height;
    coords(elements(fr, 'path')[0]!.d!).forEach((v, k) =>
      expect(v).toBeCloseTo(
        [f.x + 8, f.y, f.x + 8, bottom, f.x + f.width - 8, f.y, f.x + f.width - 8, bottom][k]!,
        1
      )
    );
    expect(group(svg, 'data-id="c"')).toMatch(/<path class="label-container"[^>]*d="M[^"]*A/);
    expect(group(svg, 'data-id="q"')).toMatch(/<path class="label-container"[^>]*d="M[^"]*A/);

    expect(roles.filter(([, role]) => role === 'node').map(([, , tag]) => tag)).toEqual([
      'rect',
      'circle',
      'rect',
      'path',
      'path',
      'rect',
    ]);
    // The cylinder's and the queue's rim, fr-rect's frame lines.
    expect(roles.filter(([, role]) => role === 'divider')).toHaveLength(3);
  });

  it('keeps every outline inside the element’s box, so ends lie on what is drawn', async () => {
    const { layout } = await renderC4ForTest(
      `${SHAPES}\nRel(p, r, "a")\nRel(r, c, "b")\nRel(c, q, "c")\nRel(q, f, "d")`
    );
    for (const rel of layout.relations) {
      const from = layout.elements.find((e) => e.alias === rel.from)!.box;
      const to = layout.elements.find((e) => e.alias === rel.to)!.box;
      const inside = (pt: { x: number; y: number }, b: typeof from) =>
        pt.x >= b.x - 0.01 &&
        pt.x <= b.x + b.width + 0.01 &&
        pt.y >= b.y - 0.01 &&
        pt.y <= b.y + b.height + 0.01;
      expect(inside(rel.start, from), `${rel.from}`).toBe(true);
      expect(inside(rel.end, to), `${rel.to}`).toBe(true);
    }
  });
});

describe('element colours: config, UpdateElementStyle and the colour check', () => {
  // The colours as values, to compare them; the next test covers the references.
  const draw = (src: string, options: Parameters<typeof renderC4ForTest>[1] = {}) =>
    renderC4ForTest(src, { cssVariables: false, ...options });

  it('draws the theme’s element colours as references, so `auto` and a host’s CSS reach them (R-THEME-2, R-THEME-8)', async () => {
    const { svg } = await renderC4ForTest(`C4Context\nPerson(p, "P")\nSystem_Ext(s, "S")`, {
      config: { theme: 'auto' },
    });
    const person = elements(group(svg, 'data-id="p" data-ast'), 'rect')[0]!;
    expect(person.fill).toBe('var(--_c4pbg)');
    expect(person.stroke).toBe('var(--_c4pbd)');
    expect(svg).toContain('var(--mermaid-c4PersonBgColor,');
    // The dark half of `auto` declares them again, so the elements follow the page.
    const dark = /@media \(prefers-color-scheme:dark\)\{[^}]*\}/.exec(svg)?.[0] ?? '';
    expect(dark).toContain('--_c4pbg:');
    expect(dark).toContain('--_c4etx:');
  });
  it('fills and strokes with v12’s palette by kind, text #FFFFFF, 2px outlines', async () => {
    const { svg } = await draw(CONTEXT, { config: { theme: 'classic' } });
    const fills = (alias: string) => {
      const g = group(svg, `data-id="${alias}" data-ast`);
      return [elements(g, 'rect|path')[0], elements(g, 'text')[0]!.fill];
    };
    expect(fills('customer')).toEqual([
      expect.objectContaining({ fill: '#08427B', stroke: '#073B6F', 'stroke-width': '2' }),
      '#FFFFFF',
    ]);
    expect(fills('other')[0]).toMatchObject({ fill: '#686868', stroke: '#8A8A8A' });
    expect(fills('sys')[0]).toMatchObject({ fill: '#1168BD', stroke: '#3C7FC0' });
  });

  it('takes the config’s colours, and UpdateElementStyle’s over them', async () => {
    const src = `C4Context\nPerson(a, "A")\nPerson(b, "B")\nUpdateElementStyle(b, $bgColor="grey", $fontColor="red", $borderColor="#123456")`;
    const { svg, warnings } = await draw(src, {
      config: { c4: { person_bg_color: 'rgb(1, 2, 3)', person_border_color: 'teal' } },
    });
    expect(warnings).toEqual([]);
    const a = group(svg, 'data-id="a" data-ast');
    expect(elements(a, 'rect')[0]).toMatchObject({ fill: 'rgb(1, 2, 3)', stroke: 'teal' });
    const b = group(svg, 'data-id="b" data-ast');
    expect(elements(b, 'rect')[0]).toMatchObject({ fill: 'grey', stroke: '#123456' });
    expect(elements(b, 'text').map((t) => t.fill)).toEqual(['red', 'red']);
  });

  it('draws the theme’s colours by kind in `default` and `dark` (D909): the box, neutral externals, the page’s ink', async () => {
    const src = `C4Container
Person(p, "P")
Person_Ext(pe, "PE")
SystemDb(sd, "SD")
SystemQueue_Ext(sqe, "SQE")
Container(c, "C")
ContainerDb_Ext(cde, "CDE")
ComponentQueue(cq, "CQ")
Component_Ext(ce, "CE")`;
    // [own stroke, external stroke, text], and each alias's fill: a nuance of the group's fill,
    // the person the darkest and the component the lightest.
    const LOOK = {
      default: ['#6a6fdc', '#8b8d9c', '#1f2240'],
      dark: ['#8a8ff5', '#7d7f92', '#e8e9f7'],
    };
    const FILLS: Record<string, Record<string, string>> = {
      default: {
        p: '#d0d2f6',
        pe: '#dcdce1',
        sd: '#e0e1fa',
        sqe: '#e8e9ec',
        c: '#f0f1fe',
        cde: '#f5f5f7',
        cq: '#f8f8ff',
        ce: '#fafafb',
      },
      dark: {
        p: '#3c3e73',
        pe: '#343544',
        sd: '#2f325f',
        sqe: '#292a37',
        c: '#23254a',
        cde: '#1d1e2b',
        cq: '#1b1d35',
        ce: '#181925',
      },
    };
    for (const [theme, [stroke, extStroke, text]] of Object.entries(LOOK)) {
      const { svg } = await draw(src, { config: { theme } });
      for (const alias of ['p', 'pe', 'sd', 'sqe', 'c', 'cde', 'cq', 'ce']) {
        const g = group(svg, `data-id="${alias}" data-ast`);
        const external = alias.endsWith('e');
        // Every outline, the rim of a cylinder and of a queue included, at v12's width.
        for (const shape of elements(g, 'rect|path|circle')) {
          expect(shape.stroke, `${theme} ${alias}`).toBe(external ? extStroke : stroke);
          expect(shape['stroke-width'], `${theme} ${alias}`).toBe('2');
          if (shape.fill !== 'none')
            expect(shape.fill, `${theme} ${alias}`).toBe(FILLS[theme]![alias]);
        }
        for (const t of elements(g, 'text')) expect(t.fill, `${theme} ${alias}`).toBe(text);
      }
    }
  });

  it('follows the author’s mainBkg, nodeBorder and textColor in `default`, and its own variables in any theme (D909)', async () => {
    const src = `C4Context\nPerson(a, "A")\nSystem_Ext(s, "S")`;
    const shape = (svg: string, alias: string) => {
      const g = group(svg, `data-id="${alias}" data-ast`);
      const { fill, stroke } = elements(g, 'rect')[0]!;
      return [fill, stroke, elements(g, 'text')[0]!.fill];
    };
    const shared = await draw(src, {
      config: {
        themeVariables: { mainBkg: '#eeffee', nodeBorder: '#006600', textColor: '#002200' },
      },
    });
    // A person is its nuance of the author's fill; an external system of the neutral grey.
    expect(shape(shared.svg, 'a')).toEqual(['#b5dab5', '#006600', '#002200']);
    expect(shape(shared.svg, 's')).toEqual(['#e8e9ec', '#8b8d9c', '#002200']);
    const themeVariables = {
      c4PersonBgColor: '#111111',
      c4ExternalSystemBorderColor: '#222222',
      c4ElementTextColor: '#eeeeee',
    };
    for (const theme of ['default', 'classic']) {
      const { svg } = await draw(src, { config: { theme, themeVariables } });
      expect(shape(svg, 'a')[0], theme).toBe('#111111');
      expect(shape(svg, 's')[1], theme).toBe('#222222');
      expect(shape(svg, 'a')[2], theme).toBe('#eeeeee');
    }
  });

  it('lets a config colour win over the theme’s in `default` and `dark`, the schema’s default as written included (D909)', async () => {
    const src = `---
config:
  c4:
    system_border_color: '#00ff00'
---
C4Context
Person(a, "A")
System(s, "S")
SystemDb(d, "D")`;
    for (const theme of ['default', 'dark', 'classic']) {
      const { svg, warnings } = await draw(src, {
        config: { theme, c4: { person_bg_color: '#08427B', person_border_color: 'teal' } },
      });
      expect(warnings, theme).toEqual([]);
      const a = group(svg, 'data-id="a" data-ast');
      expect(elements(a, 'rect')[0], theme).toMatchObject({ fill: '#08427B', stroke: 'teal' });
      // Front matter sets the kind it names, and no other: a `_db` kind has its own key.
      expect(elements(group(svg, 'data-id="s" data-ast'), 'rect')[0]!.stroke, theme).toBe(
        '#00ff00'
      );
      expect(elements(group(svg, 'data-id="d" data-ast'), 'path')[0]!.stroke, theme).not.toBe(
        '#00ff00'
      );
    }
  });

  it('inks an element on a fill the author chose with whichever of the ink and the page reads better (D909)', async () => {
    const src = `C4Context
Person(a, "A")
System(s, "S")
System(t, "T")
System(u, "U")
UpdateElementStyle(s, $bgColor="#08427B")
UpdateElementStyle(t, $bgColor="#ffffcc")
UpdateElementStyle(u, $bgColor="#08427B", $fontColor="pink")`;
    const text = (svg: string, alias: string) =>
      elements(group(svg, `data-id="${alias}" data-ast`), 'text')[0]!.fill;
    const config = { c4: { person_bg_color: '#000000' } };
    const light = await draw(src, { config: { ...config, theme: 'default' } });
    expect(['a', 's', 't', 'u'].map((alias) => text(light.svg, alias))).toEqual([
      '#ffffff',
      '#ffffff',
      '#1f2240',
      'pink',
    ]);
    const dark = await draw(src, { config: { ...config, theme: 'dark' } });
    expect(['a', 's', 't', 'u'].map((alias) => text(dark.svg, alias))).toEqual([
      '#e8e9f7',
      '#e8e9f7',
      '#13141f',
      'pink',
    ]);
    // Every other theme draws v12's white on any fill.
    for (const theme of ['classic', 'classic-dark', 'redux-color', 'neo']) {
      const { svg } = await draw(src, { config: { ...config, theme } });
      expect(
        ['a', 's', 't'].map((alias) => text(svg, alias)),
        theme
      ).toEqual(['#FFFFFF', '#FFFFFF', '#FFFFFF']);
    }
  });

  it('drops a colour the check refuses and draws the default, with one C4_COLOR_INVALID naming each', async () => {
    const src = `C4Context
Person(a, "A")
System(s, "S")
Rel(a, s, "uses")
UpdateElementStyle(a, $bgColor="red;stroke:url(javascript:alert(1))", $fontColor="expression(x)")
UpdateRelStyle(a, s, $lineColor="url(#x)")`;
    const { svg, warnings } = await draw(src, {
      config: { theme: 'classic', c4: { system_bg_color: 'url(https://x)' } },
    });
    expect(svg).not.toMatch(/javascript|expression|url\(/);
    expect(warnings).toHaveLength(1);
    const [w] = warnings;
    expect(w!.code).toBe(C4_COLOR_INVALID);
    expect(w!.message).toContain('$bgColor of a');
    expect(w!.message).toContain('$fontColor of a');
    expect(w!.message).toContain('$lineColor of a -> s');
    expect(w!.message).toContain('c4.system_bg_color "url(https://x)"');
    expect(w!.astIds).toEqual(['element:a', 'rel:a->s']);
    expect(w!.path).toBe('c4.system_bg_color');
    expect(elements(group(svg, 'data-id="a" data-ast'), 'rect')[0]!.fill).toBe('#08427B');
    expect(elements(group(svg, 'data-id="s" data-ast'), 'rect')[0]!.fill).toBe('#1168BD');
    expect(byClass(svg, 'path', 'c4-rel')[0]!.stroke).toBe('#333333');
  });

  it('draws the default for a misspelt colour, with one C4_COLOR_INVALID naming each (D690)', async () => {
    const src = `C4Context
Person(a, "A")
Boundary(b, "B", "system", $bgColor="lightgren", $borderColor="#12345") {
System(s, "S")
}
Rel(a, s, "uses")
UpdateElementStyle(a, $bgColor="redd", $fontColor="bluu", $borderColor="darkgrey")
UpdateRelStyle(a, s, $textColor="redd", $lineColor="bluu")`;
    const { svg, warnings } = await draw(src, {
      config: { theme: 'classic', c4: { system_bg_color: 'greeen' } },
    });
    expect(svg).not.toMatch(/lightgren|#12345"|redd|bluu|greeen/);
    expect(warnings.map((w) => w.code)).toEqual([C4_COLOR_INVALID]);
    for (const where of [
      '$bgColor of b "lightgren"',
      '$borderColor of b "#12345"',
      '$bgColor of a "redd"',
      '$fontColor of a "bluu"',
      '$textColor of a -> s "redd"',
      '$lineColor of a -> s "bluu"',
      'c4.system_bg_color "greeen"',
    ])
      expect(warnings[0]!.message).toContain(where);
    const person = group(svg, 'data-id="a" data-ast');
    expect(elements(person, 'rect')[0]).toMatchObject({ fill: '#08427B', stroke: 'darkgrey' });
    expect(elements(group(svg, 'data-id="s" data-ast'), 'rect')[0]!.fill).toBe('#1168BD');
    expect(byClass(svg, 'path', 'c4-rel')[0]!.stroke).toBe('#333333');
  });

  it('reads an empty UpdateElementStyle slot as not given: the default, with no warning (#774)', async () => {
    const { svg, warnings } = await draw(
      fixtureSource('nightly-check/styling/update-element-style-empty-slots'),
      { config: { theme: 'classic' } }
    );
    expect(warnings).toEqual([]);
    for (const alias of ['a', 'b'])
      expect(elements(group(svg, `data-id="${alias}" data-ast`), 'rect')[0]).toMatchObject({
        fill: '#438DD5',
        stroke: '#3C7FC0',
      });
  });

  it('still warns for a non-empty colour the check refuses, beside an empty slot', async () => {
    const src = `C4Container\nContainer(a, "A")\nUpdateElementStyle(a, , "url(#x)")`;
    const { warnings } = await draw(src);
    expect(warnings.map((w) => [w.code, w.message.includes('$fontColor of a')])).toEqual([
      [C4_COLOR_INVALID, true],
    ]);
    expect(warnings[0]!.message).not.toContain('$bgColor');
  });
});

/** Resolve a paint attribute (literal or `var(--_alias)`) against the root `<svg style>` map. */
function resolvePaint(svg: string, paint: string): Rgba {
  const style = elements(svg, 'svg')[0]!.style ?? '';
  const map = new Map([...style.matchAll(/--_(\w+):([^;]+)(?:;|$)/g)].map(([, k, v]) => [k!, v!]));
  let cur = paint.trim();
  for (let depth = 0; depth < 8; depth++) {
    const ref = /^var\((--[\w-]+)(?:,(.*))?\)$/.exec(cur);
    if (!ref) break;
    const own = /^--_(\w+)$/.exec(ref[1]!);
    const next = own ? map.get(own[1]!) : ref[2];
    if (next === undefined) break;
    cur = next.trim();
  }
  const rgba = parseColor(cur);
  expect(rgba, `parseColor(${paint} -> ${cur})`).toBeDefined();
  return rgba!;
}

/** Effective background colour of a boundary `rect` (compositing translucent fills over the page). */
function boundaryBg(svg: string, rectFill: string, pageHex: string): Rgba {
  const page = parseColor(pageHex)!;
  if (rectFill === 'none') return page;
  const given = resolvePaint(svg, rectFill);
  return given[3] < 1 ? composite(given, page) : given;
}

describe('boundaries', () => {
  it('draws a dashed frame (solid for a deployment node), rx 2.5, its header in c4BoundaryColor', async () => {
    const src = `C4Deployment
Deployment_Node(n, "Node", "Ubuntu") {
  Boundary(b, "Boundary", "TYPE") {
    Container(c, "C")
  }
}
UpdateElementStyle(b, $bgColor="lightyellow", $borderColor="green", $fontColor="red")`;
    const { svg } = await renderC4ForTest(src);
    const node = group(svg, 'class="c4-boundary c4-deployment-node"');
    expect(elements(node, 'rect')[0]).toMatchObject({
      rx: '2.5',
      fill: 'none',
      stroke: 'var(--_c4b)',
    });
    expect(elements(node, 'rect')[0]!['stroke-dasharray']).toBeUndefined();
    const b = group(svg, 'class="c4-boundary" data-id="b"');
    expect(elements(b, 'rect')[0]).toMatchObject({
      fill: 'lightyellow',
      stroke: 'green',
      'stroke-dasharray': '7 7',
      'stroke-width': '1',
    });
    // v12 never drew a boundary's `$fontColor`.
    expect(elements(b, 'text').map((t) => [t.class, t.fill])).toEqual([
      ['c4-boundary-label', 'var(--_c4b)'],
      ['c4-boundary-type', 'var(--_c4b)'],
    ]);
    expect(b).toContain('>[TYPE]<');
  });

  it('picks >= 4.5:1 WCAG AA header contrast on a light $bgColor in dark themes (D853)', async () => {
    const src = `C4Context
Boundary(b, "Boundary", "TYPE", $descr="Details") {
  System(s, "S")
}
UpdateElementStyle(b, $bgColor="lightyellow")`;
    for (const config of [
      { theme: 'classic-dark' },
      { theme: 'redux-dark' },
      { theme: 'redux-dark-color' },
      { theme: 'neo-dark' },
      { theme: 'base', themeVariables: { darkMode: true } },
    ]) {
      const { svg } = await renderC4ForTest(src, { config });
      const b = group(svg, 'class="c4-boundary" data-id="b"');
      const rectFill = elements(b, 'rect')[0]!.fill!;
      expect(rectFill, JSON.stringify(config)).toBe('lightyellow');
      const bg = boundaryBg(svg, rectFill, '#333333');
      const texts = elements(b, 'text');
      expect(texts.map((t) => t.class)).toEqual([
        'c4-boundary-label',
        'c4-boundary-type',
        'c4-boundary-descr',
      ]);
      for (const t of texts) {
        const ink = resolvePaint(svg, t.fill!);
        expect(
          contrastRatio(ink, bg),
          `${JSON.stringify(config)} ${t.class} (${t.fill})`
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('picks >= 4.5:1 WCAG AA header contrast on a dark $bgColor in light themes (D853)', async () => {
    const src = `C4Context
Boundary(b, "Boundary", "TYPE", $bgColor="#1e3a8a") {
  System(s, "S")
}`;
    for (const theme of ['default', 'forest', 'neutral', 'base', 'redux', 'redux-color', 'neo']) {
      const { svg } = await renderC4ForTest(src, { config: { theme } });
      const b = group(svg, 'class="c4-boundary" data-id="b"');
      const bg = boundaryBg(svg, elements(b, 'rect')[0]!.fill!, '#ffffff');
      for (const t of elements(b, 'text')) {
        expect(
          contrastRatio(resolvePaint(svg, t.fill!), bg),
          `${theme} ${t.class} (${t.fill})`
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('keeps c4BoundaryColor on unstyled, invalid-fill, and already-contrasting boundaries (D456, D853)', async () => {
    const src = `C4Context
Boundary(plain, "Plain", "TYPE") {
  System(s1, "S1")
}
Boundary(bad, "Bad", "TYPE", $bgColor="notacolour") {
  System(s2, "S2")
}
Boundary(darkFill, "Dark", "TYPE", $bgColor="#1e3a8a") {
  System(s3, "S3")
}
Boundary(lightFill, "Light", "TYPE", $bgColor="lightyellow") {
  System(s4, "S4")
}`;
    for (const theme of ['default', 'redux', 'neo']) {
      const { svg } = await renderC4ForTest(src, { config: { theme } });
      for (const id of ['plain', 'bad', 'lightFill']) {
        const b = group(svg, `class="c4-boundary" data-id="${id}"`);
        expect(
          elements(b, 'text').map((t) => t.fill),
          `${theme} ${id}`
        ).toEqual(['var(--_c4b)', 'var(--_c4b)']);
      }
    }
    for (const theme of ['dark', 'redux-dark', 'redux-dark-color', 'neo-dark']) {
      const { svg } = await renderC4ForTest(src, { config: { theme } });
      for (const id of ['plain', 'bad', 'darkFill']) {
        const b = group(svg, `class="c4-boundary" data-id="${id}"`);
        expect(
          elements(b, 'text').map((t) => t.fill),
          `${theme} ${id}`
        ).toEqual(['var(--_c4b)', 'var(--_c4b)']);
      }
    }
  });

  it('composites translucent $bgColor fills over the page background before measuring contrast (D853)', async () => {
    const src = `C4Context
Boundary(strong, "Strong", "TYPE", $bgColor="rgba(255, 255, 224, 0.85)") {
  System(s1, "S1")
}
Boundary(faint, "Faint", "TYPE", $bgColor="rgba(255, 255, 224, 0.1)") {
  System(s2, "S2")
}`;
    const { svg } = await renderC4ForTest(src, { config: { theme: 'classic-dark' } });
    const strong = group(svg, 'class="c4-boundary" data-id="strong"');
    const strongBg = boundaryBg(svg, elements(strong, 'rect')[0]!.fill!, '#333333');
    for (const t of elements(strong, 'text')) {
      expect(t.fill).toBe('var(--_bg)');
      expect(contrastRatio(resolvePaint(svg, t.fill!), strongBg)).toBeGreaterThanOrEqual(4.5);
    }
    const faint = group(svg, 'class="c4-boundary" data-id="faint"');
    const faintBg = boundaryBg(svg, elements(faint, 'rect')[0]!.fill!, '#333333');
    for (const t of elements(faint, 'text')) {
      expect(t.fill).toBe('var(--_c4b)');
      expect(contrastRatio(resolvePaint(svg, t.fill!), faintBg)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('declares only the aliases used when a filled boundary overrides both $bgColor and $borderColor', async () => {
    const src = `C4Context
Boundary(b, "Boundary", "TYPE", $bgColor="lightyellow", $borderColor="green") {
  System(s, "S")
}`;
    const { svg } = await renderC4ForTest(src, { config: { theme: 'classic-dark' } });
    const style = elements(svg, 'svg')[0]!.style!;
    expect(style).toContain('--_bg:');
    expect(style).not.toContain('--_c4b:');
  });
});

describe('relations (D455)', () => {
  it('draws inline arrowheads, none as <marker>: at the end, at both ends for BiRel, at the start only for Rel_Back', async () => {
    const { svg, layout } = await renderC4ForTest(CONTEXT);
    expect(svg).not.toContain('<marker');
    const heads = (from: string) =>
      byClass(group(svg, `class="c4-relation" data-id="${from}`), 'path', 'marker');
    expect(heads('customer')).toHaveLength(1);
    expect(heads('sys')).toHaveLength(2);
    expect(heads('other')).toHaveLength(1);
    // Rel_Back's head is at its start: its tip on the start's outline.
    const back = layout.relations.find((r) => r.from === 'other')!;
    const tip = /^M([-\d.]+),([-\d.]+)/.exec(heads('other')[0]!.d!)!;
    expect([Number(tip[1]), Number(tip[2])]).toEqual([
      +back.start.x.toFixed(2),
      +back.start.y.toFixed(2),
    ]);
    // v12's markers took the page's text colour (the root's fill), whatever the line's.
    for (const h of byClass(svg, 'path', 'marker')) expect(h.fill).toBe('var(--_tx)');
  });

  it('writes the label, the italic [techn] and the descr as the relation’s <title>', async () => {
    const src = `C4Context\nPerson(a, "A")\nSystem(b, "B")\nRel(a, b, "Uses", "HTTPS", "Reads the accounts")`;
    const { svg } = await renderC4ForTest(src);
    const rel = group(svg, 'class="c4-relation"');
    expect(rel).toMatch(
      /^<g class="c4-relation" data-id="a-&gt;b"><title>Reads the accounts<\/title><path class="c4-rel c4-rel-rel"/
    );
    // One text for both lines: the label, then [techn] in italic under it.
    const tag = group(rel, 'class="edgeLabel"');
    expect(elements(tag, 'text')).toHaveLength(1);
    expect(tag).toMatch(/>Uses<\/tspan><tspan [^>]*font-style="italic">\[HTTPS\]</);
  });

  it('draws the label as the shared tag (D626–D629): the relation’s stroke, 1 px solid, radius 6, on c4EdgeLabelBackground, the box the layout placed', async () => {
    const src = `C4Context\nPerson(a, "A")\nSystem(b, "B")\nRel(a, b, "Uses", "HTTPS")`;
    const { svg, layout } = await renderC4ForTest(src);
    const rel = group(svg, 'class="c4-relation"');
    const line = byClass(rel, 'path', 'c4-rel')[0]!;
    const tag = group(rel, 'class="edgeLabel"');
    expect(tag).toMatch(/^<g class="edgeLabel" data-id="a-&gt;b">/);
    const box = elements(tag, 'rect')[0]!;
    expect(box).toMatchObject({
      rx: '6',
      fill: 'var(--_c4elb)',
      stroke: line.stroke,
      'stroke-width': '1',
    });
    expect(box['stroke-dasharray']).toBeUndefined();
    // The box drawn is the box the layout kept the other labels and the shapes off.
    const placed = layout.relations[0]!.labelBox!;
    expect([box.x, box.y, box.width, box.height].map(Number)).toEqual(
      [placed.x, placed.y, placed.width, placed.height].map((v) => +v.toFixed(2))
    );
    expect(svg).not.toMatch(/c4-rel-label|c4-rel-techn/);
  });

  it('numbers C4Dynamic’s relations in model order', async () => {
    const src = `C4Dynamic\nPerson(a, "A")\nSystem(b, "B")\nRel(a, b, "first")\nRelIndex(9, b, a, "second")`;
    const { svg } = await renderC4ForTest(src);
    expect(svg).toContain('>1: first<');
    expect(svg).toContain('>2: second<');
  });

  it('draws and numbers every C4Dynamic step, also steps between the same pair (#680)', async () => {
    const src = `C4Dynamic\nPerson(a, "A")\nSystem(b, "B")\nRel(a, b, "one")\nRel(b, a, "two")\nRel(a, b, "three")\nRel(a, b, "four")\nRel(b, a, "five")`;
    const { svg } = await renderC4ForTest(src);
    for (const label of ['1: one', '2: two', '3: three', '4: four', '5: five'])
      expect(svg).toContain(`>${label}<`);
    // Their lines are side by side, not on top of each other.
    const ds = byClass(svg, 'path', 'c4-rel').map((p) => p.d);
    expect(ds).toHaveLength(5);
    expect(new Set(ds).size).toBe(5);
  });

  it('takes UpdateRelStyle’s colours for the line and its text, not its heads', async () => {
    const src = `C4Context\nPerson(a, "A")\nSystem(b, "B")\nRel(a, b, "Uses", "HTTPS")\nUpdateRelStyle(a, b, $textColor="blue", $lineColor="red")`;
    const { svg } = await renderC4ForTest(src);
    expect(byClass(svg, 'path', 'c4-rel')[0]!.stroke).toBe('red');
    expect(byClass(svg, 'path', 'marker')[0]!.fill).toBe('var(--_tx)');
    const tag = group(svg, 'class="edgeLabel"');
    expect(elements(tag, 'text')[0]!.fill).toBe('blue');
    // The tag's border follows the line (D627).
    expect(elements(tag, 'rect')[0]!.stroke).toBe('red');
  });
});

describe('the theme table (D456)', () => {
  const SRC = `C4Context\ntitle T\nBoundary(b, "B") {\nPerson(a, "A")\n}\nSystem(s, "S")\nRel(a, s, "uses")`;
  const roots = async (config: Record<string, unknown>) => {
    const { svg } = await renderC4ForTest(SRC, { config });
    return elements(svg, 'svg')[0]!.style!;
  };

  it('draws textColor relations (D714), v12’s #444444 boundaries and the page’s textColor title in light themes', async () => {
    for (const theme of ['classic', 'forest', 'neutral', 'base', 'redux', 'neo']) {
      const style = await roots({ theme });
      expect(style, theme).toContain('--_c4r:var(--mermaid-c4RelationColor,var(--_tx))');
      expect(style, theme).toContain('--_c4b:var(--mermaid-c4BoundaryColor,#444444)');
      expect(style, theme).toContain('--_c4t:var(--mermaid-c4TitleColor,var(--_tx))');
    }
  });

  it('draws a muted ink for boundaries in `default` and `dark` (D909)', async () => {
    expect(await roots({ theme: 'default' })).toContain(
      '--_c4b:var(--mermaid-c4BoundaryColor,#5b5e78)'
    );
    expect(await roots({ theme: 'dark' })).toContain(
      '--_c4b:var(--mermaid-c4BoundaryColor,#b9bbd0)'
    );
  });

  it('draws textColor relations (D714) and nodeBorder boundaries under the dark trait and darkMode', async () => {
    for (const config of [
      { theme: 'classic-dark' },
      { theme: 'neo-dark' },
      { theme: 'redux-dark' },
      { theme: 'base', themeVariables: { darkMode: true } },
    ]) {
      const style = await roots(config);
      expect(style, JSON.stringify(config)).toContain(
        '--_c4r:var(--mermaid-c4RelationColor,var(--_tx))'
      );
      expect(style, JSON.stringify(config)).toContain(
        '--_c4b:var(--mermaid-c4BoundaryColor,var(--_nb))'
      );
    }
  });

  it('lets themeVariables set the three colours', async () => {
    const { svg } = await renderC4ForTest(SRC, {
      config: {
        themeVariables: {
          c4RelationColor: '#ff0000',
          c4BoundaryColor: '#00ff00',
          c4TitleColor: '#0000ff',
        },
      },
    });
    const style = elements(svg, 'svg')[0]!.style!;
    expect(style).toContain('#ff0000');
    expect(style).toContain('#00ff00');
    expect(style).toContain('#0000ff');
  });

  it('declares only what it draws: no relation, boundary or title colour where there is none', async () => {
    const { svg } = await renderC4ForTest('C4Context\nPerson(a, "A")');
    expect(svg).not.toMatch(/--_c4[rbt]:/);
  });

  it('draws no gradient or shadow in any family (D227)', async () => {
    for (const theme of [
      'default',
      'dark',
      'classic',
      'redux',
      'redux-dark-color',
      'neo',
      'neo-dark',
    ]) {
      const { svg } = await renderC4ForTest(SRC, { config: { theme } });
      expect(svg, theme).not.toMatch(/filter=|url\(#|<linearGradient/);
    }
  });
});

describe('fonts (pitfall 16)', () => {
  it('draws each text in the font it was measured in: config families and sizes by kind', async () => {
    const src = `C4Context\nPerson(a, "A")\nSystem(s, "S")\nRel(a, s, "uses")`;
    const { svg, layout } = await renderC4ForTest(src, {
      config: { c4: { personFontFamily: 'Georgia', personFontSize: 20, messageFontSize: 9 } },
    });
    const name = byClass(group(svg, 'data-id="a" data-ast'), 'text', 'c4-name')[0]!;
    expect(name).toMatchObject({ 'font-family': 'Georgia', 'font-size': '20' });
    expect(layout.elements[0]!.name!.font).toMatchObject({ family: 'Georgia', size: 20 });
    // The theme's family is the root's: a text measured in it names none.
    const system = byClass(group(svg, 'data-id="s" data-ast'), 'text', 'c4-name')[0]!;
    expect(system['font-family']).toBeUndefined();
    expect(elements(group(svg, 'class="edgeLabel"'), 'text')[0]!['font-size']).toBe('9');
  });
});

describe('the plugin', () => {
  it('detects the five headers, anchored and word-bounded (D451)', () => {
    for (const h of ['C4Context', 'C4Container', 'C4Component', 'C4Dynamic', 'C4Deployment'])
      expect(c4.detector(`  ${h}\nPerson(a, "A")`), h).toBe(true);
    for (const t of [
      'flowchart LR\n A[C4Container] --> B',
      'C4Contextual',
      'sequenceDiagram\nA->>C4Dynamic: hi',
    ])
      expect(c4.detector(t), t).toBe(false);
  });

  it('lists every text the layout measures (D176)', () => {
    const { model } = c4.parse(
      `C4Dynamic\ntitle T\nBoundary(b, "B", "kind", $descr="bd") {\nContainer(a, "A", "Java", "ad")\n}\nRel(a, b, "uses", "HTTP")`,
      { config: {} as never, preprocessed: undefined as never }
    );
    expect(c4.labels(model)).toEqual([
      'A',
      '[Container: Java]',
      'ad',
      'B',
      '[kind]',
      'bd',
      '1: uses',
      '[HTTP]',
      'T',
    ]);
  });
});
