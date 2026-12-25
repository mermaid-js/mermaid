import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Warning } from '@mermaid-js/core';
import {
  contrastRatio,
  createTheme,
  loadTheme,
  parseColor,
  type Rgba,
} from '@mermaid-js/core/theme';
import { createMermaid } from 'mermaid';
import { REPO_ROOT } from '../index.ts';
import { parseSvg, type SvgElement, type SvgView } from '../svg-tree.ts';

/**
 * The gantt renderer's behaviour (spec #293 T4) through `createMermaid().render()` at a fixed
 * `now`: v12's classes, the milestone diamond, links (R-SVG-4, R-SEC-4), the today marker
 * (R-SEC-2) and the theme variables it paints with (D152, D278). Gantt loads through the
 * generated registry (#385).
 */
const NOW = new Date(2014, 0, 3, 12).getTime();
const HEAD = 'gantt\ndateFormat YYYY-MM-DD\n';

async function render(
  source: string,
  config: Record<string, unknown> = {}
): Promise<{ svg: string; tree: SvgView; warnings: readonly Warning[] }> {
  const m = createMermaid();
  m.initialize({ deterministic: true, theme: 'classic', ...config });
  const r = await m.render('g', HEAD + source, { now: NOW });
  return { svg: r.svg, tree: parseSvg(r.svg), warnings: r.warnings };
}

const byClass = (tree: SvgView, tag: string, cls: string): SvgElement[] =>
  tree.find((n, t) => t.tag(n) === tag && (t.getAttr(n, 'class') ?? '').split(' ').includes(cls));
const attr = (tree: SvgView, el: SvgElement | undefined, name: string): string | undefined =>
  el === undefined ? undefined : tree.getAttr(el, name);

describe('gantt bars and labels keep v12 classes', () => {
  it('writes the state, slot and side classes v12 wrote', async () => {
    const { tree } = await render(
      [
        'section A',
        'Plain :a, 2014-01-01, 2d',
        'Active :active, b, after a, 2d',
        'Done :done, c, after b, 2d',
        'Crit :crit, d, after c, 2d',
        'Active crit :active, crit, e, after d, 2d',
        'Done crit :done, crit, f, after e, 2d',
        'section B',
        'Other :g, 2014-01-02, 1d',
        'A long label that does not fit in one day :h, 2014-01-05, 1d',
      ].join('\n')
    );
    const classOf = (id: string, tag: string) =>
      attr(
        tree,
        tree.find((n, t) => t.tag(n) === tag && t.getAttr(n, 'data-id') === id)[0],
        'class'
      );
    expect(classOf('a', 'rect')).toBe('task task0');
    expect(classOf('b', 'rect')).toBe('task active0');
    expect(classOf('c', 'rect')).toBe('task done0');
    expect(classOf('d', 'rect')).toBe('task crit0');
    expect(classOf('e', 'rect')).toBe('task activeCrit0');
    expect(classOf('f', 'rect')).toBe('task doneCrit0');
    expect(classOf('g', 'rect')).toBe('task task1');
    expect(classOf('a', 'text')).toBe('taskText taskText0');
    // v12 adds `critText` to an active crit task that is not done.
    expect(classOf('e', 'text')).toBe('taskText taskText0 activeCritText0 critText0');
    expect(classOf('f', 'text')).toBe('taskText taskText0 doneCritText0');
    expect(classOf('d', 'text')).toBe('taskText taskText0 critText0');
    expect(classOf('h', 'text')).toMatch(/^taskTextOutside(Right|Left) taskTextOutside1$/);
    // Bands and section titles by slot; the label carries data-id only.
    expect(byClass(tree, 'rect', 'section').map((r) => attr(tree, r, 'class'))).toContain(
      'section section1'
    );
    expect(byClass(tree, 'text', 'sectionTitle').map((t) => attr(tree, t, 'class'))).toEqual([
      'sectionTitle sectionTitle0',
      'sectionTitle sectionTitle1',
    ]);
    for (const t of byClass(tree, 'text', 'taskText'))
      expect(attr(tree, t, 'data-ast')).toBe(undefined);
  });

  it('draws an outside label with v12 text-anchor start (right) or end (left)', async () => {
    const { tree } = await render(
      'Span :s, 2014-01-01, 60d\nEarly with a long label :a, 2014-01-01, 1d\nLate with a long label :b, 2014-03-01, 1d'
    );
    expect(attr(tree, byClass(tree, 'text', 'taskTextOutsideRight')[0], 'text-anchor')).toBe(
      'start'
    );
    expect(attr(tree, byClass(tree, 'text', 'taskTextOutsideLeft')[0], 'text-anchor')).toBe('end');
  });

  it('draws a minimum-width bar only when a positive interval rounds down to zero', async () => {
    const source = readFileSync(
      join(REPO_ROOT, 'packages/conformance/src/gantt/fixtures/short-task-visibility.mmd'),
      'utf8'
    );
    const m = createMermaid();
    m.initialize({ deterministic: true, theme: 'classic' });
    const { svg } = await m.render('g', source, { now: NOW });
    const tree = parseSvg(svg);
    const bar = (id: string) =>
      tree.find((n, t) => t.tag(n) === 'rect' && t.getAttr(n, 'data-id') === id)[0];
    const widthOf = (id: string) => attr(tree, bar(id), 'width');
    expect(widthOf('short')).toBe('1');
    expect(widthOf('plain')).toBe('1');
    expect(widthOf('zero')).toBe('0');
    expect(widthOf('reversed')).toBe('0');
    expect(Number(widthOf('week'))).toBeGreaterThan(1);
    expect(Number(widthOf('start'))).toBeGreaterThan(1);
    expect(Number(widthOf('earlier'))).toBeGreaterThan(1);
    expect(widthOf('edge')).toBe('1');
    expect(Number(attr(tree, bar('edge'), 'x')) + 1).toBe(Number(attr(tree, bar('end'), 'x')));
  });

  it('draws a milestone as its square rotated 45° and scaled 0.8 about its centre', async () => {
    const { tree } = await render('M :milestone, m, 2014-01-02, 0d\nT :t, 2014-01-01, 4d');
    const [m] = byClass(tree, 'rect', 'milestone');
    expect(attr(tree, m, 'class')).toBe('task milestone task0');
    const x = Number(attr(tree, m, 'x'));
    const y = Number(attr(tree, m, 'y'));
    const w = Number(attr(tree, m, 'width'));
    const cx = x + w / 2;
    const cy = y + w / 2;
    const n = (v: number) => String(Math.round(v * 100) / 100);
    expect(attr(tree, m, 'transform')).toBe(
      `rotate(45,${n(cx)},${n(cy)}) translate(${n(cx)},${n(cy)}) scale(0.8,0.8) translate(${n(-cx)},${n(-cy)})`
    );
    expect(attr(tree, byClass(tree, 'text', 'milestoneText')[0], 'font-style')).toBe('italic');
  });

  it('draws a vert marker with the vert classes and its label at 15px', async () => {
    const { tree } = await render('T :t, 2014-01-01, 4d\nDeadline :vert, v, 2014-01-03, 0d');
    expect(attr(tree, byClass(tree, 'rect', 'vert')[0], 'class')).toBe('task vert task0');
    const label = byClass(tree, 'text', 'vertText')[0];
    expect(attr(tree, label, 'font-size')).toBe('15');
    expect(attr(tree, label, 'fill')).toBe('var(--_gvl)');
  });

  it('sizes a vert marker and canvas to compacted rows with displayMode compact (#9284)', async () => {
    const sections = ['Design', 'Build', 'Test', 'Ship'].map((name, s) => {
      const tasks = Array.from({ length: 8 }, (_, i) => {
        const day = s * 21 + i * 9;
        const d = new Date(Date.UTC(2026, 0, 5 + day)).toISOString().slice(0, 10);
        return `    ${name} ${i + 1} :t${s}_${i}, ${d}, 7d`;
      });
      return `  section ${name}\n${tasks.join('\n')}`;
    });
    const source = [
      '---',
      'displayMode: compact',
      '---',
      'gantt',
      '  title Release plan',
      '  dateFormat YYYY-MM-DD',
      '  axisFormat %b %d',
      '  section Milestones',
      '    Code freeze :vert, v1, 2026-03-01, 0d',
      ...sections,
    ].join('\n');
    const m = createMermaid();
    m.initialize({ deterministic: true, theme: 'classic' });
    const { svg } = await m.render('g', source, { now: NOW });
    const tree = parseSvg(svg);
    const root = tree.find({ tag: 'svg' })[0]!;
    const [, , , vh] = attr(tree, root, 'viewBox')!.split(' ').map(Number);
    expect(vh).toBe(196);
    const vert = byClass(tree, 'rect', 'vert')[0];
    expect(attr(tree, vert, 'y')).toBe('35');
    expect(attr(tree, vert, 'height')).toBe('136');
    const label = byClass(tree, 'text', 'vertText')[0];
    expect(attr(tree, label, 'y')).toBe('191');
  });

  it('keeps both vert and milestone on one task, as v12 did', async () => {
    const { tree } = await render('T :t, 2014-01-01, 4d\nW :milestone, vert, w, 2014-01-03, 0d');
    const [bar] = byClass(tree, 'rect', 'vert');
    expect(attr(tree, bar, 'class')).toBe('task vert milestone task0');
    // The milestone's square, barHeight wide, rotated and scaled about v12's transform-origin.
    expect(attr(tree, bar, 'width')).toBe('20');
    expect(attr(tree, bar, 'transform')).toMatch(
      /^rotate\(45,[\d.]+,[\d.]+\) .*scale\(0\.8,0\.8\)/
    );
    const label = byClass(tree, 'text', 'vertText')[0];
    expect(attr(tree, label, 'class')).toMatch(/ milestoneText vertText$/);
    expect(attr(tree, label, 'font-style')).toBe('italic');
  });
});

describe('gantt links (R-SVG-4, R-SEC-4)', () => {
  it('puts a linked task bar and label in one <a href>, URL as written, no target', async () => {
    const { tree, svg } = await render(
      'a :a1, 2014-01-01, 1d\nb :b1, 2014-01-02, 1d\nclick a1 href "https://example.com/x?y=1&z=2"'
    );
    const links = tree.find({ tag: 'a' });
    expect(links).toHaveLength(1);
    const a = links[0]!;
    expect(attr(tree, a, 'href')).toBe('https://example.com/x?y=1&z=2');
    expect(attr(tree, a, 'target')).toBeUndefined();
    const kids = tree.children(a).map((k) => [tree.tag(k), attr(tree, k, 'data-id')]);
    expect(kids).toEqual([
      ['rect', 'a1'],
      ['text', 'a1'],
    ]);
    expect(attr(tree, tree.children(a)[0], 'class')).toBe('task task0 clickable');
    expect(attr(tree, tree.children(a)[1], 'font-weight')).toBe('bold');
    expect(svg.match(/<a /g)).toHaveLength(1);
  });

  it('draws a task with an unsafe URL unlinked, with one URL_REFUSED warning', async () => {
    const { tree, warnings } = await render(
      'a :a1, 2014-01-01, 1d\nb :b1, 2014-01-02, 1d\nclick a1,b1 href "javascript:alert(1)"'
    );
    expect(tree.find({ tag: 'a' })).toEqual([]);
    expect(warnings.filter((w) => w.code === 'URL_REFUSED')).toHaveLength(1);
    expect(byClass(tree, 'rect', 'clickable')).toHaveLength(2);
  });

  it('links nothing under securityLevel stricter but a relative URL', async () => {
    const stricter = { securityLevel: 'stricter' };
    const abs = await render(
      'a :a1, 2014-01-01, 1d\nclick a1 href "https://example.com"',
      stricter
    );
    expect(abs.tree.find({ tag: 'a' })).toEqual([]);
    const rel = await render('a :a1, 2014-01-01, 1d\nclick a1 href "#here"', stricter);
    expect(attr(rel.tree, rel.tree.find({ tag: 'a' })[0], 'href')).toBe('#here');
  });

  it('links only a task that exists when the click is read, as v12 setLink', async () => {
    const { tree, warnings } = await render(
      'click a1 href "https://example.com"\nA :a1, 2014-01-01, 1d\nclick a1 call f()'
    );
    expect(tree.find({ tag: 'a' })).toEqual([]);
    expect(byClass(tree, 'rect', 'clickable')).toHaveLength(1);
    expect(warnings.map((w) => w.code)).not.toContain('URL_REFUSED');
  });

  it('checks no URL of a click naming no task', async () => {
    const { warnings } = await render(
      'A :a1, 2014-01-01, 1d\nclick nobody href "javascript:alert(1)"'
    );
    expect(warnings.map((w) => w.code)).not.toContain('URL_REFUSED');
  });

  it('marks a call target clickable without a link', async () => {
    const { tree } = await render('a :a1, 2014-01-01, 1d\nclick a1 call cb()');
    expect(tree.find({ tag: 'a' })).toEqual([]);
    expect(attr(tree, byClass(tree, 'text', 'clickable')[0], 'class')).toBe(
      'clickable taskText taskText0'
    );
  });
});

describe('gantt today line (R-SEC-2)', () => {
  const T = 'a :a1, 2014-01-01, 5d\n';
  const line = (tree: SvgView) => byClass(tree, 'line', 'today')[0];

  it('draws the today line at now in todayLineColor, 2px', async () => {
    const { tree } = await render(T);
    expect(attr(tree, line(tree), 'stroke')).toBe('var(--_gtl)');
    expect(attr(tree, line(tree), 'stroke-width')).toBe('2');
  });

  it('applies todayMarker styles split on "," as v12 did', async () => {
    const { tree } = await render(T + 'todayMarker stroke-width:5px,stroke:#0000FF,opacity:0.5');
    const l = line(tree);
    expect([
      attr(tree, l, 'stroke-width'),
      attr(tree, l, 'stroke'),
      attr(tree, l, 'opacity'),
    ]).toEqual(['5px', '#0000FF', '0.5']);
  });

  it('drops an unsafe or unknown style with a warning', async () => {
    const { tree, warnings, svg } = await render(
      T + 'todayMarker stroke:url(javascript:alert(1)),onload:alert(1)'
    );
    expect(attr(tree, line(tree), 'stroke')).toBe('var(--_gtl)');
    expect(svg).not.toMatch(/javascript|onload/);
    expect(warnings.some((w) => w.code === 'STYLE_PROPERTY_DROPPED')).toBe(true);
  });

  it('draws none with todayMarker off', async () => {
    const { tree } = await render(T + 'todayMarker off');
    expect(byClass(tree, 'g', 'today')).toEqual([]);
  });
});

describe('gantt theme variables (D152, D278)', () => {
  it('paints with the v12 gantt variables, which themeVariables override', async () => {
    const { svg } = await render('section S\na :done, a1, 2014-01-01, 1d\nb :b1, after a1, 1d', {
      themeVariables: { taskBkgColor: '#123456', doneTaskBkgColor: '#654321' },
    });
    expect(svg).toContain('--_gtb:var(--mermaid-taskBkgColor,#123456)');
    expect(svg).toContain('--_gdb:var(--mermaid-doneTaskBkgColor,#654321)');
    expect(svg).toContain('--_gb0:var(--mermaid-sectionBkgColor,');
  });

  it("draws the tick lines in gridColor at 0.8, not in v12's currentColor (D666)", async () => {
    const { tree } = await render('a :a1, 2014-01-01, 5d', {
      themeVariables: { gridColor: '#123456' },
    });
    const ticks = byClass(tree, 'g', 'tick');
    expect(ticks.length).toBeGreaterThan(0);
    for (const tick of ticks) {
      const line = tree.children(tick).find((n) => tree.tag(n) === 'line');
      expect([attr(tree, tick, 'opacity'), attr(tree, line, 'stroke')]).toEqual([
        '0.8',
        'var(--_ggc)',
      ]);
    }
  });

  it('writes literal colours with cssVariables off', async () => {
    const m = createMermaid();
    m.initialize({
      deterministic: true,
      output: { cssVariables: false },
      themeVariables: { critBkgColor: '#ff0000' },
    });
    const { svg } = await m.render('g', HEAD + 'a :crit, a1, 2014-01-01, 1d', { now: NOW });
    expect(svg).toMatch(/class="task crit0"[^>]* fill="#ff0000"/);
    expect(svg).not.toContain('var(');
  });

  it('draws neo with no gradient and no shadow', async () => {
    for (const theme of ['neo', 'neo-dark', 'redux-color']) {
      const { svg } = await render('a :a1, 2014-01-01, 1d', { theme });
      expect(svg, theme).not.toMatch(/linearGradient|filter=|url\(/);
    }
  });

  it('paints a slot past v12 styles (numberSectionStyles > 4) as v12: root text colour, no stroke', async () => {
    const sections = Array.from(
      { length: 6 },
      (_, i) => `section S${i}\nt${i} :t${i}, 2014-01-0${i + 1}, 1d`
    );
    const { tree } = await render(sections.join('\n'), { gantt: { numberSectionStyles: 6 } });
    const bar = tree.find((n, t) => t.tag(n) === 'rect' && t.getAttr(n, 'data-id') === 't5')[0];
    expect(attr(tree, bar, 'class')).toBe('task task5');
    expect(attr(tree, bar, 'fill')).toBe('var(--_tx)');
    expect(attr(tree, bar, 'stroke')).toBeUndefined();
  });
});

describe('gantt contrast under default (#772, #801, R-THEME-9)', () => {
  const source = readFileSync(
    join(REPO_ROOT, 'e2e/diagrams/gantt/baseline/themes/default-active-crit-vert.mmd'),
    'utf8'
  );

  it('draws the active border and the vert label at 3:1 or better, the critical-bar text at AA', async () => {
    const m = createMermaid();
    m.initialize({ deterministic: true, output: { cssVariables: false } });
    const { svg } = await m.render('g', source, { now: NOW });
    const tree = parseSvg(svg);
    const theme = createTheme(await loadTheme('classic'), { cssVariables: false });
    const background = theme.rgba('background')!;
    const rgba = (el: SvgElement | undefined, name: string): Rgba => {
      const v = attr(tree, el, name);
      const c = v === undefined ? undefined : parseColor(v);
      if (!c) throw new Error(`${name}=${String(v)}`);
      return c;
    };
    const [active] = byClass(tree, 'rect', 'active0');
    const [crit] = byClass(tree, 'rect', 'crit0');
    const [critText] = byClass(tree, 'text', 'critText0');
    const [vertText] = byClass(tree, 'text', 'vertText');
    expect(contrastRatio(rgba(active, 'stroke'), rgba(active, 'fill'))).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(rgba(active, 'stroke'), background)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(rgba(vertText, 'fill'), background)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(rgba(critText, 'fill'), rgba(crit, 'fill'))).toBeGreaterThanOrEqual(4.5);
  });
});

describe('gantt sections (R-PARSE-8)', () => {
  const dataAst = (tree: SvgView): string[] =>
    tree
      .find((n, t) => t.getAttr(n, 'data-ast')?.startsWith('s:') === true)
      .map((n) => tree.getAttr(n, 'data-ast')!);

  it('gives a repeated section and a vert-only section one data-ast element each', async () => {
    const { tree } = await render(
      'section A\na :a1, 2014-01-01, 1d\nsection B\nV :vert, v1, 2014-01-02, 0d\nsection A\nb :b1, 2014-01-02, 1d'
    );
    expect(dataAst(tree).sort()).toEqual(['s:A', 's:A@2', 's:B']);
    // One drawn title per name, as v12.
    expect(byClass(tree, 'text', 'sectionTitle')).toHaveLength(1);
  });

  it('writes no empty group when the only section is unnamed', async () => {
    const { svg } = await render('a :a1, 2014-01-01, 1d');
    expect(svg).not.toMatch(/<g\/>|<g><\/g>/);
  });
});

// D803 (spec #1368 T11): gantt labels go through core's label handler.
describe('gantt labels draw tags and markdown strings (D803)', () => {
  const SOURCE = [
    'title Plan <b>bold</b>',
    'section Phase<br>one',
    'Task <b>bold</b> <i>ital</i> :a, 2014-01-01, 3d',
    '"`Md **strong** _em_`" :b, 2014-01-01, 3d',
    'Plain **stars** `code` List<T> :c, 2014-01-01, 3d',
    'Lines one\\ntwo :d, 2014-01-01, 3d',
  ].join('\n');

  it('draws tags and markdown strings, keeps plain markdown and List<T> as text', async () => {
    const { svg } = await render(SOURCE);
    expect(svg).toMatch(/<tspan[^>]*font-weight="bold"[^>]*>bold<\/tspan>/);
    expect(svg).toMatch(/<tspan[^>]*font-style="italic"[^>]*>ital<\/tspan>/);
    expect(svg).toMatch(/<tspan[^>]*font-weight="bold"[^>]*>strong<\/tspan>/);
    expect(svg).toMatch(/<tspan[^>]*font-style="italic"[^>]*>em<\/tspan>/);
    expect(svg).not.toContain('`Md');
    expect(svg).toContain('Plain **stars** `code` List&lt;T&gt;');
    expect(svg).not.toContain('one\\ntwo');
    expect(svg).toMatch(/>Lines one<\/tspan>/);
    expect(svg).toMatch(/>two<\/tspan>/);
    expect(svg).not.toContain('&lt;b&gt;');
  });

  const ALWAYS = [
    'title Title **tb** _ti_',
    'section Section **sb** _si_',
    'Task **kb** _ki_ :a, 2014-01-01, 3d',
    'Mile **mb** _mi_ :milestone, m, 2014-01-02, 0d',
    'Vert **vb** _vi_ :vert, v, 2014-01-03, 0d',
    'Code a `cc` b :c, 2014-01-01, 3d',
    'Tags <b>tg</b> one\\ntwo :d, 2014-01-01, 3d',
    '"`Md **qb**`" :e, 2014-01-01, 3d',
  ].join('\n');
  const tspan = (svg: string, attrs: string, text: string): boolean =>
    new RegExp(`<tspan[^>]*${attrs}[^>]*>\\s*${text}</tspan>`).test(svg);

  for (const [how, config] of [
    ['globally', { markdownAlwaysOn: true }],
    ['through the gantt section', { gantt: { markdownAlwaysOn: true } }],
  ] as const) {
    it(`draws every label kind as markdown with markdownAlwaysOn set ${how}`, async () => {
      const { svg } = await render(ALWAYS, config);
      // Title, section name, task, milestone and vert labels: plain markdown is read.
      for (const [b, i] of [
        ['tb', 'ti'],
        ['sb', 'si'],
        ['kb', 'ki'],
        ['mb', 'mi'],
        ['vb', 'vi'],
      ])
        expect([
          b,
          tspan(svg, 'font-weight="bold"', b!),
          tspan(svg, 'font-style="italic"', i!),
        ]).toEqual([b, true, true]);
      // A milestone label is italic as a whole (v12), so its `_mi_` shows only as read markers.
      // The drawn text, not the attributes (a section's `data-id` is its name as written).
      const drawn = svg.replace(/<[^>]*>/g, '');
      expect(drawn).not.toContain('**');
      expect(drawn).not.toMatch(/_[a-z]{2}_/);
      expect(drawn).not.toContain('`cc`');
      expect(tspan(svg, 'font-family="[^"]*mono', 'cc')).toBe(true);
      // Tags, a written \n and a quoted markdown string read as in the default mode.
      expect(tspan(svg, 'font-weight="bold"', 'tg')).toBe(true);
      expect(svg).toMatch(/>two<\/tspan>/);
      expect(tspan(svg, 'font-weight="bold"', 'qb')).toBe(true);
      expect(svg).not.toContain('`Md');
    });
  }

  it('draws plain markdown as written when markdownAlwaysOn is off', async () => {
    const { svg } = await render(ALWAYS);
    expect(svg).toContain('Task **kb** _ki_');
    expect(svg).toContain('Code a `cc` b');
  });

  // D800: markdown in a plain label is drawn as written, and the render says so once.
  const codes = (warnings: readonly Warning[]): string[] =>
    warnings.map((w) => w.code).filter((c) => c === 'MARKDOWN_NOT_READ');

  it('warns MARKDOWN_NOT_READ once for plain markdown in several label kinds', async () => {
    const { warnings } = await render(ALWAYS);
    expect(codes(warnings)).toEqual(['MARKDOWN_NOT_READ']);
  });

  it('gives no MARKDOWN_NOT_READ with markdownAlwaysOn, nor for markdown strings', async () => {
    expect(codes((await render(ALWAYS, { markdownAlwaysOn: true })).warnings)).toEqual([]);
    const quoted = [
      'title "`Title **tb**`"',
      'section "`Section **sb**`"',
      '"`Task **kb**`" :a, 2014-01-01, 3d',
      'Plain snake_case <b>tag</b> :b, 2014-01-01, 3d',
    ].join('\n');
    expect(codes((await render(quoted)).warnings)).toEqual([]);
  });
});
