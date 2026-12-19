import { describe, expect, it } from 'vitest';
import siteData from '../../public/v13-demo/site-data.json' with { type: 'json' };
import { coreSizeLabel, firstError, playgroundTheme, supportsAscii } from './homePlayground.js';

describe('firstError', () => {
  it('does not report a note or a warning as an error', () => {
    expect(
      firstError([
        { severity: 'info', code: 'LANGUAGE_NOT_LOADED' },
        { severity: 'warning', code: 'LANGUAGE_LOAD_FAILED' },
      ])
    ).toBeUndefined();
  });

  it('returns the first error, also when a note comes before it', () => {
    expect(
      firstError([
        { severity: 'info', code: 'A' },
        { severity: 'error', code: 'B' },
        { severity: 'error', code: 'C' },
      ])
    ).toEqual({ severity: 'error', code: 'B' });
  });
});

describe('supportsAscii', () => {
  const api = {
    detectType: (text: string) => {
      if (text.startsWith('pie')) return 'pie';
      if (text.startsWith('flowchart')) return 'flowchart-v2';
      throw new Error('No diagram type detected');
    },
    supportsFormat: (type: string) => type === 'flowchart-v2',
  };

  it('asks the type of the text in the editor', () => {
    expect(supportsAscii(api, 'flowchart LR\n  a --> b')).toBe(true);
    expect(supportsAscii(api, 'pie\n  "Ready" : 1')).toBe(false);
  });

  it('does not decide while no type is detected', () => {
    expect(supportsAscii(api, 'flo')).toBeUndefined();
  });
});

describe('coreSizeLabel', () => {
  it('sums the files the entry loads before any diagram', () => {
    expect(coreSizeLabel({ fileBytes: [100_000, 11_297, 50_000], core: [0, 1], diagrams: {} })).toBe(
      '111 kB'
    );
  });

  it('is nowhere near 1 kB for the measured v13 build', () => {
    const kilobytes = Number.parseInt(coreSizeLabel(siteData.size.v13), 10);
    expect(kilobytes).toBeGreaterThan(50);
  });
});

describe('playgroundTheme', () => {
  it('switches between default and dark themes with the site colour scheme', () => {
    expect(playgroundTheme(false)).toBe('default');
    expect(playgroundTheme(true)).toBe('dark');
  });
});
