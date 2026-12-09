// cspell:words bdklrs
// Kanban `::icon(…)` and `@{ icon }` name normalisation (D297, D816) and `DiagramPlugin.icons`
// extraction (`kanbanIcons`), matching mindmap's D297 convention.
import { describe, expect, it } from 'vitest';
import { kanbanIconName, kanbanIcons } from './icons.ts';
import { parseKanban } from './parser/index.ts';
import { kanban } from './plugin.ts';

describe('kanbanIconName (D297, D816)', () => {
  it('accepts pack:name as written, trimmed', () => {
    expect(kanbanIconName('mdi:fire')).toBe('mdi:fire');
    expect(kanbanIconName('  fa:book  ')).toBe('fa:book');
    expect(kanbanIconName('custom-pack:arrow-right')).toBe('custom-pack:arrow-right');
  });

  it('normalises "<pack> <prefix>-<name>" when the prefix matches the pack or Font Awesome', () => {
    expect(kanbanIconName('mdi mdi-fire')).toBe('mdi:fire');
    expect(kanbanIconName('fa fa-book')).toBe('fa:book');
    expect(kanbanIconName('fab fa-github')).toBe('fab:github');
    expect(kanbanIconName('fas\tfa-check-circle')).toBe('fas:check-circle');
    expect(kanbanIconName('far fa-star')).toBe('far:star');
    expect(kanbanIconName('fad fa-bolt')).toBe('fad:bolt');
  });

  it('returns undefined for bare names, mismatched prefixes, extra colons, multiline or blank text', () => {
    for (const raw of [
      '',
      '   ',
      'star',
      'fa-book',
      'mdi-fire',
      'mdi fa-book',
      'a:b:c',
      'mdi:fire extra',
      'fa\nfa-book',
      'fa fa-',
    ]) {
      expect(kanbanIconName(raw), JSON.stringify(raw)).toBeUndefined();
    }
  });
});

describe('kanbanIcons (DiagramPlugin.icons, D816)', () => {
  it('collects D297 icon names from columns and cards in board order, honouring later overrides', () => {
    const src = [
      'kanban',
      '  todo[Todo]@{ icon: "fa fa-list" }',
      '    a[Card one]',
      '    ::icon(fa fa-book)',
      '    b[Card two]@{ icon: star }',
      '    ::icon(mdi mdi-fire)',
      '    c[Bare only]@{ icon: star }',
      '    d[Empty icon]',
      '    ::icon()',
      '  done[Done]',
      '  ::icon(lucide:check)',
      '    e[No icon]',
    ].join('\n');
    const { model } = parseKanban(src);
    expect(kanbanIcons(model)).toEqual(['fa:list', 'fa:book', 'mdi:fire', 'lucide:check']);
    expect(kanban.icons(model)).toEqual(['fa:list', 'fa:book', 'mdi:fire', 'lucide:check']);
  });

  it('returns an empty list for a board without icons', () => {
    const { model } = parseKanban('kanban\n  todo[Todo]\n    a[Card]\n');
    expect(kanbanIcons(model)).toEqual([]);
  });
});
