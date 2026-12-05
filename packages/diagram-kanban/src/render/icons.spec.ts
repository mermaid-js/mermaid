// Card and column icons (`::icon(…)` and `@{ icon }`, D816 amending D376, D292, D293, D297,
// D299) through the kanban renderer's seam: a render context whose `icon` stands in for an
// icons extension's glyphs (`RenderContext.icon`).
import type { IconPacks, IconPackState, RenderContext } from '@mermaid-js/core';
import { assertInert, type OutlinePaint } from '@mermaid-js/core/svg';
import type { SvgFragment } from '@mermaid-js/core/text';
import { describe, expect, it } from 'vitest';
import { renderKanbanForTest } from './harness.ts';

interface Options {
  readonly paint?: OutlinePaint;
  readonly pending?: true;
}

interface Asked {
  name: string;
  size: number;
  paint?: OutlinePaint;
}

/**
 * Stand-in `RenderContext.icon`: draws every name except `<pack>:nope` (`null`: unresolved,
 * extension warns) and packs `later`/`other` (`undefined`: no extension handles it, or `'pending'`
 * while its pack is in `loading`).
 */
function resolver(
  asked: Asked[] = [],
  loading: readonly string[] = []
): NonNullable<RenderContext['icon']> {
  return ((name: string, size: number, options?: Options) => {
    asked.push({ name, size, paint: options?.paint });
    if (name.endsWith(':nope')) return null;
    if (options?.pending && loading.includes(name.slice(0, name.indexOf(':')))) return 'pending';
    if (/^(later|other):/.test(name)) return undefined;
    const glyph: SvgFragment = {
      tag: 'rect',
      attrs: { class: 'fixture-glyph', width: size, height: size },
    };
    return glyph;
  }) as NonNullable<RenderContext['icon']>;
}

function packs(states: Record<string, IconPackState>): IconPacks {
  return {
    names: () => Object.keys(states),
    state: (name) => states[name],
    get: () => undefined,
    error: () => undefined,
  };
}

const SOURCE = [
  'kanban',
  '  todo[Todo]',
  '  ::icon(fa fa-list)',
  '    a[Card one]',
  '    ::icon(fa fa-book)',
  '    b[Card two]@{ icon: "mdi:fire" }',
  '  done[Done]',
  '    c[Plain card]',
].join('\n');

const THEMED = {
  theme: 'default',
  themeVariables: { textColor: '#123456' },
};

const RE_GLYPH =
  /<g class="kanban-icon" transform="translate\((-?[\d.]+),(-?[\d.]+)\)"><rect class="fixture-glyph" width="([\d.]+)" height="([\d.]+)"\/>/g;

describe('kanban card and column icons (D816, D297, D299)', () => {
  it('asks the extension for column and card icons by D297 name, one line high, in textColor', async () => {
    const asked: Asked[] = [];
    const r = await renderKanbanForTest(SOURCE, {
      config: THEMED,
      cssVariables: false,
      icon: resolver(asked),
    });
    const colIcon = r.layout.columns[0]!.icon!;
    const cardAIcon = r.layout.cards[0]!.icon!;
    const cardBIcon = r.layout.cards[1]!.icon!;
    expect(asked).toEqual([
      { name: 'fa:list', size: colIcon.width, paint: '#123456' },
      { name: 'fa:book', size: cardAIcon.width, paint: '#123456' },
      { name: 'mdi:fire', size: cardBIcon.width, paint: '#123456' },
    ]);
    expect(r.warnings).toEqual([]);
    assertInert(r.svg, { gradient: r.gradient, themeStyle: r.themeStyle });
  });

  it('draws each resolved glyph at its layout slot without data-id or data-ast', async () => {
    const r = await renderKanbanForTest(SOURCE, { config: THEMED, icon: resolver() });
    expect(r.warnings).toEqual([]);
    expect(r.svg).not.toMatch(/<g class="kanban-icon"[^>]*data-(?:id|ast)=/);
    const drawn = [...r.svg.matchAll(RE_GLYPH)].map((m) => m.slice(1).map(Number));
    expect(drawn).toHaveLength(3);
    const slots = [r.layout.columns[0]!.icon!, r.layout.cards[0]!.icon!, r.layout.cards[1]!.icon!];
    slots.forEach((slot, i) => {
      const [x, y, w, h] = drawn[i]!;
      expect(x).toBeCloseTo(slot.x, 1);
      expect(y).toBeCloseTo(slot.y, 1);
      expect(w).toBeCloseTo(slot.width, 1);
      expect(h).toBeCloseTo(slot.height, 1);
    });
  });

  it('wraps long card and column titles beside the icon so they never overlap the glyph', async () => {
    const src = [
      'kanban',
      '  todo[A rather long column title that wraps beside its icon]',
      '  ::icon(fa fa-list)',
      '    a[A rather long card title that wraps cleanly beside its icon]',
      '    ::icon(mdi mdi-fire)',
    ].join('\n');
    const r = await renderKanbanForTest(src, { icon: resolver() });
    const col = r.layout.columns[0]!;
    const card = r.layout.cards[0]!;
    expect(col.title!.text.lines.length).toBeGreaterThan(1);
    expect(card.title!.text.lines.length).toBeGreaterThan(1);
    expect(col.icon!.x + col.icon!.width).toBeLessThan(col.title!.x);
    expect(card.icon!.x + card.icon!.width).toBeLessThan(card.title!.x);
    expect([...r.svg.matchAll(RE_GLYPH)]).toHaveLength(2);
    assertInert(r.svg, { gradient: r.gradient, themeStyle: r.themeStyle });
  });

  it('draws the "?" fallback for an unresolved icon (null) and leaves the warning to the extension (D291)', async () => {
    const src =
      'kanban\n  todo[Todo]\n    a[A]\n    ::icon(mdi:nope)\n    b[B]\n    ::icon(mdi:fire)\n';
    const r = await renderKanbanForTest(src, { icon: resolver() });
    expect(r.warnings).toEqual([]);
    expect([...r.svg.matchAll(RE_GLYPH)]).toHaveLength(1);
    expect(r.svg).toContain('#087ebf');
    expect(r.svg).toContain('>?</text>');
    assertInert(r.svg, { gradient: r.gradient, themeStyle: r.themeStyle });
  });

  it('draws the "?" fallback with one ICON_NOT_RENDERED when no extension draws the icon', async () => {
    const src = 'kanban\n  todo[Todo]\n  ::icon(other:a)\n    a[A]\n    ::icon(other:b)\n';
    const withoutExt = await renderKanbanForTest(src);
    expect(withoutExt.warnings.map((w) => w.code)).toEqual(['ICON_NOT_RENDERED']);
    expect(withoutExt.svg.match(/class="kanban-icon"/g)).toHaveLength(2);
    expect(withoutExt.svg.match(/>\?<\/text>/g)).toHaveLength(2);
    assertInert(withoutExt.svg, {
      gradient: withoutExt.gradient,
      themeStyle: withoutExt.themeStyle,
    });

    const unhandled = await renderKanbanForTest(src, { icon: resolver() });
    expect(unhandled.warnings.map((w) => w.code)).toEqual(['ICON_NOT_RENDERED']);
    expect(unhandled.warnings[0]!.message).toContain('"other:a", "other:b"');
  });

  it('leaves the slot empty quietly while the pack loads (D299 placeholder)', async () => {
    const src = 'kanban\n  todo[Todo]\n    a[A]\n    ::icon(later:fire)\n';
    const r = await renderKanbanForTest(src, {
      icon: resolver([], ['later']),
      iconPacks: packs({ later: 'pending' }),
    });
    expect(r.svg).not.toContain('kanban-icon');
    expect(r.svg).not.toContain('#087ebf');
    expect(r.warnings).toEqual([]);
  });

  it('never asks the extension for non-D297 references, draws the "?" fallback and warns once', async () => {
    const asked: Asked[] = [];
    const src = [
      'kanban',
      '  todo[Todo]@{ icon: star }',
      '    a[A]',
      '    ::icon(fa-book)',
      '    b[B]',
      '    ::icon(mdi:fire)',
    ].join('\n');
    const r = await renderKanbanForTest(src, { icon: resolver(asked) });
    expect(asked.map((a) => a.name)).toEqual(['mdi:fire']);
    expect([...r.svg.matchAll(RE_GLYPH)]).toHaveLength(1);
    expect(r.svg.match(/class="kanban-icon"/g)).toHaveLength(3);
    expect(r.warnings.map((w) => w.code)).toEqual(['ICON_NOT_RENDERED']);
    expect(r.warnings[0]!.message).toContain('"star", "fa-book"');
  });

  it('keeps icon-free boards and inline fa: label icons byte-identical', async () => {
    const plain = 'kanban\n  todo[Todo]\n    a[Card with fa:fa-book inline]\n';
    const a = await renderKanbanForTest(plain);
    const b = await renderKanbanForTest(plain, { icon: resolver() });
    expect(b.svg).toBe(a.svg);
    expect(a.svg).not.toContain('kanban-icon');
  });
});
