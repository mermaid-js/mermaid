import { describe, expect, it } from 'vitest';
import { inertProblem } from './inert.ts';
import { styleScope } from './style.ts';
import { checkImageUrl } from './url.ts';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const JPEG = 'data:image/jpeg;base64,/9j/4AAQ';
const GIF = 'data:image/gif;base64,R0lGODlh';
const WEBP = 'data:image/webp;base64,UklG';

describe('checkImageUrl (R-SEC-2, D849)', () => {
  it('accepts raster data URLs, http(s) and relative sources under strict and loose', () => {
    for (const securityLevel of [undefined, 'strict', 'loose'] as const) {
      for (const url of [
        PNG,
        JPEG,
        GIF,
        WEBP,
        'https://x.test/a.png',
        'http://x.test/a.png',
        'img/a.png',
      ])
        expect(checkImageUrl(url, { securityLevel })).toBe(url);
    }
  });

  it('refuses svg data URLs, mail and script schemes at every level, and http(s) under stricter', () => {
    for (const securityLevel of [undefined, 'loose', 'strict', 'stricter'] as const) {
      const warnings: string[] = [];
      const warn = (w: { code: string }) => void warnings.push(w.code);
      for (const url of [
        'data:image/svg+xml;base64,PHN2Zz4=',
        'data:text/html,<b>x</b>',
        'mailto:a@b.c',
        'javascript:alert(1)',
      ])
        expect(checkImageUrl(url, { securityLevel, warn })).toBeUndefined();
      expect(warnings).toEqual(['URL_REFUSED', 'URL_REFUSED', 'URL_REFUSED', 'URL_REFUSED']);
    }
    const stricterWarnings: string[] = [];
    const warn = (w: { code: string }) => void stricterWarnings.push(w.code);
    expect(
      checkImageUrl('https://x.test/a.png', { securityLevel: 'stricter', warn })
    ).toBeUndefined();
    expect(
      checkImageUrl('http://x.test/a.png', { securityLevel: 'stricter', warn })
    ).toBeUndefined();
    expect(stricterWarnings).toEqual(['URL_REFUSED', 'URL_REFUSED']);
    for (const url of [PNG, JPEG, GIF, WEBP, 'img/a.png'])
      expect(checkImageUrl(url, { securityLevel: 'stricter' })).toBe(url);
  });

  it('agrees with the inert check, which only takes raster data URLs on <image>', () => {
    const svg = (tag: string, href: string) =>
      `<svg xmlns="http://www.w3.org/2000/svg"><${tag} href="${href}"/></svg>`;
    expect(inertProblem(svg('image', PNG))).toBeUndefined();
    expect(inertProblem(svg('image', PNG), { securityLevel: 'stricter' })).toBeUndefined();
    expect(
      inertProblem(svg('image', 'https://x.test/a.png'), { securityLevel: 'strict' })
    ).toBeUndefined();
    expect(
      inertProblem(svg('image', 'https://x.test/a.png'), { securityLevel: 'stricter' })
    ).toBeDefined();
    expect(inertProblem(svg('a', PNG))).toBeDefined();
    expect(inertProblem(svg('image', 'mailto:a@b.c'))).toBeDefined();
  });
});

describe('styleScope', () => {
  it('keeps an id that is already a scope and hashes any other', () => {
    expect(styleScope('mermaid-1')).toBe('mermaid-1');
    expect(styleScope('mermaid-svg-:r1:')).toMatch(/^p-[0-9a-z]+$/);
    expect(styleScope('a b')).not.toBe(styleScope('a_b'));
  });
});
