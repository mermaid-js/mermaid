/**
 * The ASCII tab's settings (#9310): read from the URL, else localStorage; saved to both (the
 * ruler to localStorage only); and passed to `render` as explicit `ascii` options with only the
 * keys that are set, so the diagram's own `ascii` config decides the rest.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  asciiRenderOptions,
  loadAsciiSettings,
  parseMaxWidth,
  saveAsciiSettings,
} from './ascii-settings.ts';

let href: string;
let store: Map<string, string>;

beforeEach(() => {
  href = 'http://explorer.test/dev/?file=a/one.mmd&theme=classic';
  store = new Map();
  vi.stubGlobal('window', {
    get location() {
      return { href };
    },
  });
  vi.stubGlobal('history', {
    state: null,
    replaceState: (_state: unknown, _title: string, url: URL) => {
      href = String(url);
    },
  });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const params = (): URLSearchParams => new URL(href).searchParams;

describe('ASCII settings', () => {
  it('are all unset, ruler off, by default', () => {
    expect(loadAsciiSettings()).toEqual({ charset: undefined, padding: undefined, ruler: false });
  });

  it('round-trip through the URL and localStorage, keeping other params', () => {
    saveAsciiSettings({ charset: 'ascii', padding: 'roomy', maxWidth: 60, ruler: true });
    expect(params().get('asciiCharset')).toBe('ascii');
    expect(params().get('asciiPadding')).toBe('roomy');
    expect(params().get('asciiWidth')).toBe('60');
    expect(params().get('asciiRuler')).toBeNull();
    expect(params().get('theme')).toBe('classic');
    expect(store.get('devExplorer.ascii.ruler')).toBe('1');
    expect(loadAsciiSettings()).toEqual({
      charset: 'ascii',
      padding: 'roomy',
      maxWidth: 60,
      ruler: true,
    });
  });

  it('fall back to localStorage when the URL has none', () => {
    saveAsciiSettings({ charset: 'ascii', maxWidth: 40, ruler: false });
    href = 'http://explorer.test/dev/?file=a/one.mmd';
    expect(loadAsciiSettings()).toMatchObject({ charset: 'ascii', maxWidth: 40 });
  });

  it('let the URL win over localStorage', () => {
    saveAsciiSettings({ charset: 'ascii', ruler: false });
    href = 'http://explorer.test/dev/?asciiCharset=unicode';
    expect(loadAsciiSettings().charset).toBe('unicode');
  });

  it('ignore values the API does not take', () => {
    href = 'http://explorer.test/dev/?asciiCharset=ebcdic&asciiPadding=huge&asciiWidth=0';
    expect(loadAsciiSettings()).toEqual({ charset: undefined, padding: undefined, ruler: false });
  });

  it('remove what is unset', () => {
    saveAsciiSettings({ charset: 'ascii', padding: 'roomy', maxWidth: 60, ruler: true });
    saveAsciiSettings({ ruler: false });
    expect([...params().keys()]).toEqual(['file', 'theme']);
    expect(store.size).toBe(0);
  });
});

describe('parseMaxWidth', () => {
  it('takes a whole number of at least 1', () => {
    expect(parseMaxWidth('80')).toBe(80);
    expect(parseMaxWidth(' 12 ')).toBe(12);
    for (const bad of ['', '0', '-3', '2.5', 'wide', null, undefined]) {
      expect(parseMaxWidth(bad)).toBeUndefined();
    }
  });
});

describe('asciiRenderOptions', () => {
  it('passes only the keys that are set', () => {
    expect(asciiRenderOptions({ ruler: true })).toEqual({});
    expect(asciiRenderOptions({ charset: 'ascii', maxWidth: 30, ruler: false })).toEqual({
      charset: 'ascii',
      maxWidth: 30,
    });
    expect(asciiRenderOptions({ padding: 'roomy', ruler: false })).toEqual({ padding: 'roomy' });
  });
});
