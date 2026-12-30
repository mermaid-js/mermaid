import { beforeAll, describe, expect, it } from 'vitest';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { assertInert } from '@mermaid-js/core/svg';
import { THEME_NAMES } from '@mermaid-js/core/theme';
import { kanbanIconName, renderKanbanForTest } from '@mermaid-js/diagram-kanban/testing';
import type { RenderedKanban } from '@mermaid-js/diagram-kanban/testing';
import { createMermaid, type ExtensionPlugin } from 'mermaid';
import { astIndex, wellFormed } from '../svg-props.ts';
import { parseSvg, type SvgElement, type SvgView } from '../svg-tree.ts';
import type { CorpusItem } from '../types.ts';
import { kanbanCases, kanbanCorpus } from './corpus.ts';

/**
 * Render properties and the AST round-trip of the kanban (spec #424 T4, DESIGN §13.2, §13.4,
 * R-PARSE-8, D224) over the parsed corpus: the e2e fixtures, the v12 spec and syntax-page
 * strings and the parser and lexer cases, each in every theme and `theme: 'auto'` set as
 * `initialize()` would (a source's own front matter and directives still win). The manifest is
 * T5's (#459), so sources go through the plugin's own seam, parse → layout → render, with
 * core's render context (`renderKanbanForTest`); sources the parser rejects stay out.
 *
 * Properties: well-formed XML, `assertInert`, deterministic, no NaN/Infinity/undefined, no
 * `foreignObject`, no element id at all, every drawn coordinate inside the viewBox, every alias
 * declared, ticket links checked (D377) and one `KANBAN_PRIORITY` where a card's priority is
 * none of v12's five (D375). Round-trip: each `Item` of the AST has exactly one `data-ast`
 * element, a `g.cluster` or `g.node` whose `data-id` is the same id, and its range holds its text.
 */
const THEMES = [...THEME_NAMES, 'auto'] as const;
const TOL = 0.01;
const KNOWN_PRIORITIES = new Set(['Very High', 'High', 'Medium', 'Low', 'Very Low']);

interface Case {
  readonly id: string;
  readonly theme: string;
  readonly source: string;
  readonly r: RenderedKanban;
  readonly tree: SvgView;
}

const cases: Case[] = [];
let corpus: CorpusItem[];
const rejected = new Set<string>();

beforeAll(async () => {
  corpus = [...(await kanbanCorpus()), ...kanbanCases()];
  for (const theme of THEMES)
    for (const item of corpus) {
      if (rejected.has(item.id)) continue;
      let r: RenderedKanban;
      try {
        r = await renderKanbanForTest(item.source, { config: { theme } });
      } catch (e) {
        if (!(e as Error).message.startsWith('kanban parse error')) throw e;
        rejected.add(item.id);
        continue;
      }
      cases.push({
        id: `${item.id} ${theme}`,
        theme,
        source: item.source,
        r,
        tree: parseSvg(r.svg),
      });
    }
}, 300_000);

/** Every drawn point in root user units, applying both `translate()` and `scale()` transforms. */
function extents(tree: SvgView): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const nums = (s: string | undefined): number[] =>
    s === undefined ? [] : (s.match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/g) ?? []).map(Number);
  const walk = (node: SvgElement, dx0: number, dy0: number, k0: number): void => {
    const tag = tree.tag(node);
    if (tag === undefined && node !== tree.root) return;
    let [dx, dy, k] = [dx0, dy0, k0];
    for (const [, op, args] of (tree.getAttr(node, 'transform') ?? '').matchAll(
      /(translate|scale)\(([^)]*)\)/g
    )) {
      const [a = 0, b = 0] = args!.split(/[\s,]+/).map(Number);
      if (op === 'translate') [dx, dy] = [dx + k * a, dy + k * b];
      else k *= a;
    }
    const at = (name: string): number => Number(tree.getAttr(node, name) ?? 0);
    const put = (x: number, y: number): void => void out.push({ x: dx + k * x, y: dy + k * y });
    if (tag === 'rect') {
      put(at('x'), at('y'));
      put(at('x') + at('width'), at('y') + at('height'));
    } else if (tag === 'circle') {
      put(at('cx') - at('r'), at('cy') - at('r'));
      put(at('cx') + at('r'), at('cy') + at('r'));
    } else if (tag === 'path') {
      const d = tree.getAttr(node, 'd') ?? '';
      for (const seg of d.match(/[MLCQAZ][^MLCQAZ]*/g) ?? []) {
        const p = nums(seg.slice(1));
        if (seg.startsWith('A')) put(p[5]!, p[6]!);
        else for (let i = 0; i + 1 < p.length; i += 2) put(p[i]!, p[i + 1]!);
      }
    } else if ((tag === 'text' || tag === 'tspan') && tree.getAttr(node, 'x') !== undefined)
      put(at('x'), at('y'));
    for (const c of tree.children(node)) walk(c, dx, dy, k);
  };
  walk(tree.root, 0, 0, 1);
  return out;
}

/** Line ends, which `extents` leaves out. */
function lineEnds(tree: SvgView): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (const el of tree.find({ tag: 'line' })) {
    const a = (k: string): number => Number(tree.getAttr(el, k));
    out.push({ x: a('x1'), y: a('y1') }, { x: a('x2'), y: a('y2') });
  }
  return out;
}

describe('kanban render properties over the parsed corpus', () => {
  it('renders the corpus in every theme, with cards, bars, links and 14+ columns', () => {
    // The 30 restored fixtures and the 23 baselines (#459), #837's attribute quotes,
    // D647's ticket-row pair, D742's acc statements, D765's long words, #1407's label-syntax pair,
    // D909's `themes/dark.mmd` and D907's link fixture.
    expect(corpus.filter((i) => i.id.startsWith('e2e/')).length).toBe(63);
    expect(cases.length).toBeGreaterThan(100 * THEMES.length);
    // Every e2e fixture renders; the cases file holds the rejections.
    expect([...rejected].filter((id) => id.startsWith('e2e/'))).toEqual([]);
    expect(rejected.size).toBeLessThan(corpus.length / 2);
    const all = cases.map((c) => c.r.svg).join('');
    for (const part of ['class="node', 'class="kanban-priority"', 'class="kanban-ticket-link"'])
      expect(all, part).toContain(part);
    // columns-only-full-example.mmd merges its two `docs` column lines to 14 columns under D855.
    expect(cases.some((c) => c.r.layout.columns.length >= 14)).toBe(true);
  });

  it('writes well-formed, inert XML with no NaN, Infinity, undefined or foreignObject', () => {
    for (const c of cases) {
      expect(wellFormed(c.r.svg), c.id).toBeUndefined();
      expect(
        () => assertInert(c.r.svg, { gradient: c.r.gradient, themeStyle: c.r.themeStyle }),
        c.id
      ).not.toThrow();
      expect(c.r.svg, c.id).not.toMatch(/NaN|Infinity|undefined|foreignObject|<marker/);
    }
  });

  it('is deterministic: a second render gives the same bytes (R-ARCH-6)', async () => {
    for (const c of cases.filter((_, i) => i % 3 === 0))
      expect((await renderKanbanForTest(c.source, { config: { theme: c.theme } })).svg, c.id).toBe(
        c.r.svg
      );
  });

  it('writes no element id but the <title> and <desc> of accTitle and accDescr (D742)', () => {
    for (const c of cases) {
      const { accTitle, accDescr } = c.r.model;
      const expected = [
        ...(accTitle.trim() ? ['title'] : []),
        ...(accDescr.trim() ? ['desc'] : []),
      ];
      expect(
        c.tree.find((n, t) => t.getAttr(n, 'id') !== undefined).map((n) => c.tree.tag(n)),
        c.id
      ).toEqual(expected);
    }
  });

  it('keeps everything drawn inside the viewBox (D224)', () => {
    for (const c of cases) {
      const root = c.tree.find({ tag: 'svg' })[0]!;
      const [x, y, w, h] = c.tree.getAttr(root, 'viewBox')!.split(' ').map(Number);
      const off = (p: { x: number; y: number }): boolean =>
        p.x < x! - TOL || p.y < y! - TOL || p.x > x! + w! + TOL || p.y > y! + h! + TOL;
      expect([...extents(c.tree), ...lineEnds(c.tree)].filter(off).slice(0, 3), c.id).toEqual([]);
      const boxes = [...c.r.layout.columns, ...c.r.layout.cards].flatMap((b) => [
        { x: b.x, y: b.y },
        { x: b.x + b.width, y: b.y + b.height },
      ]);
      expect(boxes.filter(off).slice(0, 2), c.id).toEqual([]);
    }
  });

  it('declares every alias it refers to on the root', () => {
    for (const c of cases) {
      const declared = new Set([...c.r.svg.matchAll(/(--_[\w-]+)\s*:/g)].map((m) => m[1]));
      const used = [...c.r.svg.matchAll(/var\((--_[\w-]+)\)/g)].map((m) => m[1]);
      expect(
        used.filter((a) => !declared.has(a)),
        c.id
      ).toEqual([]);
    }
  });

  it('opens every ticket link in a new tab with rel, and only to a checked URL (D377)', () => {
    for (const c of cases)
      for (const a of c.tree.find({ tag: 'a' })) {
        expect(c.tree.getAttr(a, 'target'), c.id).toBe('_blank');
        expect(c.tree.getAttr(a, 'rel'), c.id).toBe('noopener noreferrer');
        expect(c.tree.getAttr(a, 'href'), c.id).toMatch(/^(?:https?:|mailto:|[^:]*$)/i);
      }
  });

  it('warns KANBAN_PRIORITY once where a card has a priority none of the five, and never otherwise (D375)', () => {
    for (const c of cases) {
      const odd = c.r.model.items.some(
        (i) =>
          !i.isColumn &&
          i.priority !== undefined &&
          (i.priorityKind === 'other' || !KNOWN_PRIORITIES.has(i.priority))
      );
      expect(c.r.warnings.filter((w) => w.code === 'KANBAN_PRIORITY').length, c.id).toBe(
        odd ? 1 : 0
      );
    }
  });
});

describe('kanban AST round-trip over the parsed corpus (R-PARSE-8)', () => {
  it('maps each Item to exactly one g.cluster or g.node, and nothing else has data-ast', () => {
    for (const c of cases) {
      const ast = c.r.ast!;
      const index = astIndex(ast as AstNode);
      const seen = new Map<string, number>();
      for (const el of c.tree.find((n, t) => t.getAttr(n, 'data-ast') !== undefined)) {
        const id = c.tree.getAttr(el, 'data-ast')!;
        seen.set(id, (seen.get(id) ?? 0) + 1);
        expect(c.tree.getAttr(el, 'data-id'), `${c.id}: ${id}`).toBe(id);
        const cls = c.tree.getAttr(el, 'class')!.split(' ');
        expect(cls.includes('cluster') || cls.includes('node'), `${c.id}: ${id}`).toBe(true);
        const node = index.get(id);
        expect(node?.type, `${c.id}: data-ast ${id}`).toBe('Item');
        const { start, end } = node!.range;
        expect(start >= 0 && end >= start && end <= c.source.length, `${c.id}: ${id}`).toBe(true);
        // The text, compared without punctuation and as a subsequence: entities are decoded.
        const bare = (t: string): string => t.replace(/\W+/g, '');
        const text = bare((node as AstNode & { text: string }).text);
        const written = bare(c.source.slice(start, end));
        let k = 0;
        for (const ch of written) if (ch === text[k]) k++;
        expect(k, `${c.id}: ${id} holds ${JSON.stringify(text)}`).toBe(text.length);
      }
      const drawn = new Set(c.r.model.items.map((i) => i.ast));
      for (const n of ast.children)
        if (n.type === 'Item') {
          if (drawn.has(n.id)) expect(seen.get(n.id), `${c.id}: ${n.id}`).toBe(1);
          else {
            // A later redefinition of an existing column merges into its first Item (D855).
            expect(seen.get(n.id), `${c.id}: ${n.id}`).toBeUndefined();
            expect(n.id.includes('@'), `${c.id}: ${n.id}`).toBe(true);
          }
        }
    }
  });
});

describe('kanban card and column icons (D816, D297, D299)', () => {
  const glyph = (_: string, size: number) =>
    ({ tag: 'rect', attrs: { class: 'fixture-glyph', width: size, height: size } }) as const;

  it('draws a fallback g.kanban-icon and warns ICON_NOT_RENDERED once for every corpus board with icons', () => {
    for (const c of cases) {
      const icons = c.r.model.items.filter(
        (i) => i.icon !== undefined && i.icon.trim() !== ''
      ).length;
      expect(c.tree.find({ class: 'kanban-icon' }).length, c.id).toBe(icons);
      expect(c.r.warnings.filter((w) => w.code === 'ICON_NOT_RENDERED').length, c.id).toBe(
        icons > 0 ? 1 : 0
      );
    }
  });

  it('draws D297 icons as glyphs across the four theme families and falls back for non-D297 refs', async () => {
    const withIcons = cases.filter(
      (c) =>
        c.theme === 'default' &&
        c.r.model.items.some((i) => i.icon !== undefined && i.icon.trim() !== '')
    );
    expect(withIcons.length).toBeGreaterThan(0);
    for (const theme of ['default', 'redux', 'neo', 'neo-dark'])
      for (const item of withIcons) {
        const id = `${item.id.replace(/ default$/, '')} ${theme}`;
        const r = await renderKanbanForTest(item.source, { config: { theme }, icon: glyph });
        assertInert(r.svg, { gradient: r.gradient, themeStyle: r.themeStyle });
        const slots = [
          ...r.layout.columns.flatMap((col) => (col.icon ? [col.icon] : [])),
          ...r.layout.cards.flatMap((card) => (card.icon ? [card.icon] : [])),
        ];
        const named = slots.filter((s) => kanbanIconName(s.reference) !== undefined).length;
        const others = slots.length - named;
        expect(r.warnings.filter((w) => w.code === 'ICON_NOT_RENDERED').length, id).toBe(
          others > 0 ? 1 : 0
        );
        const tree = parseSvg(r.svg);
        expect(tree.find({ class: 'fixture-glyph' }).length, id).toBe(named);
        expect(tree.find({ class: 'kanban-icon' }).length, id).toBe(slots.length);
      }
  });

  it('wires DiagramPlugin.icons through createMermaid() prepare(), render(), renderSync() and ascii', async () => {
    const requested: string[] = [];
    const loadedPacks: string[] = [];
    const mockIcons: ExtensionPlugin = {
      id: 'mock-icons',
      claims: ['icons'],
      glyphs: {
        glyph(name, { size, iconPacks }) {
          const prefix = name.slice(0, name.indexOf(':'));
          const state = iconPacks?.state(prefix);
          if (state === 'pending') return 'pending';
          if (state !== 'ready') return null;
          return { tag: 'rect', attrs: { class: `mock-glyph ${name}`, width: size, height: size } };
        },
      },
      resources: {
        provides: [],
        missing(_parse, request) {
          const icons = (request.icons?.() ?? []).map((i) => (typeof i === 'string' ? i : i.name));
          requested.push(...icons);
          return [...new Set(icons.map((n) => n.slice(0, n.indexOf(':'))))]
            .filter((p) => request.iconPacks.state(p) === 'pending')
            .map((name) => ({ kind: 'iconPack', name }));
        },
        load: () => Promise.resolve(),
      },
    };

    const src = [
      'kanban',
      '  todo[Todo]',
      '  ::icon(fa fa-list)',
      '    a[Card one]',
      '    ::icon(fa fa-book)',
      '    b[Card two]@{ icon: "mdi:fire" }',
    ].join('\n');

    const m = createMermaid();
    m.initialize({ deterministic: true });
    await m.registerPlugins([mockIcons]);
    m.registerIconPacks([
      {
        name: 'fa',
        loader: () => {
          loadedPacks.push('fa');
          return Promise.resolve({ prefix: 'fa', icons: {} });
        },
      },
      {
        name: 'mdi',
        loader: () => {
          loadedPacks.push('mdi');
          return Promise.resolve({ prefix: 'mdi', icons: {} });
        },
      },
    ]);
    await m.preload({ types: ['kanban'] });

    // Placeholder sync render before packs load: empty icon slots, PLACEHOLDER warning.
    const placeholder = m.renderSync(src, { placeholders: true });
    expect(placeholder.warnings.map((w) => w.code)).toEqual(['PLACEHOLDER']);
    expect(placeholder.svg).not.toContain('kanban-icon');

    // prepare() discovers both packs through kanban's DiagramPlugin.icons and loads them.
    await m.prepare(src);
    expect(requested).toEqual(expect.arrayContaining(['fa:list', 'fa:book', 'mdi:fire']));
    expect(loadedPacks.sort()).toEqual(['fa', 'mdi']);

    // Rendered SVG draws all three glyphs with no warnings.
    const rendered = await m.render('k-icons', src);
    expect(rendered.warnings).toEqual([]);
    expect(rendered.svg).toContain('class="mock-glyph fa:list"');
    expect(rendered.svg).toContain('class="mock-glyph fa:book"');
    expect(rendered.svg).toContain('class="mock-glyph mdi:fire"');
    assertInert(rendered.svg);

    // ASCII output drops item icons cleanly with ASCII_DROPPED (feature: 'icon').
    const ascii = await m.render('k-ascii', src, { format: 'ascii' });
    expect(ascii.warnings.map((w) => [w.code, (w as { feature?: string }).feature])).toEqual([
      ['ASCII_DROPPED', 'icon'],
    ]);
    expect(ascii.warnings[0]!.astIds).toEqual(['n:todo', 'n:a', 'n:b']);
  });
});
