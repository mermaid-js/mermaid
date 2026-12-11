// cspell:words bdklrs
import type { Warning } from '@mermaid-js/core';
import { describe, expect, it } from 'vitest';
import { normalizeIconName, warnIconsNotRendered } from './icons.ts';

describe('normalizeIconName (D297)', () => {
  it('accepts pack:name as written, trimmed', () => {
    expect(normalizeIconName('mdi:fire')).toBe('mdi:fire');
    expect(normalizeIconName('  fa:book  ')).toBe('fa:book');
    expect(normalizeIconName('custom-pack:arrow-right')).toBe('custom-pack:arrow-right');
  });

  it('normalises "<pack> <prefix>-<name>" for matching packs and Font Awesome packs', () => {
    expect(normalizeIconName('mdi mdi-fire')).toBe('mdi:fire');
    expect(normalizeIconName('fa fa-book')).toBe('fa:book');
    expect(normalizeIconName('fab fa-github')).toBe('fab:github');
    expect(normalizeIconName('fas\tfa-check-circle')).toBe('fas:check-circle');
    expect(normalizeIconName('far fa-star')).toBe('far:star');
    expect(normalizeIconName('fad fa-bolt')).toBe('fad:bolt');
  });

  it('returns undefined for bare names, mismatched prefixes, extra colons, multiline or blank text', () => {
    for (const raw of [
      '',
      '   ',
      'star',
      'fa-book',
      'mdi-fire',
      'mdi fa-book',
      'fa mdi-fire',
      'a:b:c',
      'mdi:',
      ':fire',
      'mdi:fire extra',
      'fa\nfa-book',
      'fa fa-',
    ]) {
      expect(normalizeIconName(raw), JSON.stringify(raw)).toBeUndefined();
    }
  });
});

describe('warnIconsNotRendered', () => {
  it('quotes trimmed names, caps length and list count, and routes through diag.warn', () => {
    const warnings: Warning[] = [];
    const many = [
      '  mdi:one  ',
      'x'.repeat(80),
      'mdi:3',
      'mdi:4',
      'mdi:5',
      'mdi:6',
      'mdi:7',
      'mdi:8',
      'mdi:9',
      'mdi:10',
    ];
    warnIconsNotRendered(
      many,
      'ICON_NOT_RENDERED',
      {
        warn: (w) => {
          warnings.push(w);
        },
      },
      (l) => l
    );
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.code).toBe('ICON_NOT_RENDERED');
    expect(warnings[0]!.message).toContain('"mdi:one"');
    expect(warnings[0]!.message).toContain(`"${'x'.repeat(60)}"`);
    expect(warnings[0]!.message).not.toContain('x'.repeat(61));
    expect(warnings[0]!.message).toContain('and 2 more');
    expect(warnings[0]!.message).not.toContain('mdi:9');
  });

  it('prefers diag.inline.warn when present', () => {
    const direct: Warning[] = [];
    const inline: Warning[] = [];
    warnIconsNotRendered(
      ['mdi:fire'],
      'ICON_NOT_RENDERED',
      {
        warn: (w) => {
          direct.push(w);
        },
        inline: {
          warn: (w) => {
            inline.push(w);
          },
        },
      },
      (list) => `Missing: ${list}`
    );
    expect(direct).toEqual([]);
    expect(inline).toEqual([{ code: 'ICON_NOT_RENDERED', message: 'Missing: "mdi:fire"' }]);
  });
});
