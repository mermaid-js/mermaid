import type { DiagramPlugin } from '@mermaid-js/core';
import type { ResolvedConfig } from '@mermaid-js/core/config';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { loadTheme } from '@mermaid-js/core/theme';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMermaid } from './index.ts';
import { loadWebFonts } from './web-fonts.ts';

interface FakeFace {
  family: string;
  style?: string;
  status: 'unloaded' | 'loading' | 'loaded' | 'error';
}

function stubDocumentFonts(
  faces: FakeFace[],
  options: {
    check?: (font: string, text?: string) => boolean;
    load?: (font: string, text?: string) => Promise<unknown>;
  } = {}
) {
  const loadedCalls: { font: string; text?: string }[] = [];
  const check = vi.fn(options.check ?? (() => false));
  const load = vi.fn(async (font: string, text?: string) => {
    loadedCalls.push({ font, text });
    if (options.load) return options.load(font, text);
    return [];
  });
  const fonts = {
    get size() {
      return faces.length;
    },
    check,
    load,
    [Symbol.iterator]: () => faces[Symbol.iterator](),
  };
  vi.stubGlobal('document', { fonts });
  return { check, load, loadedCalls };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('loadWebFonts (#9379)', () => {
  it('is a no-op in Node when document is absent', async () => {
    await expect(loadWebFonts({ theme: 'redux-color' } as ResolvedConfig, 'actor A')).resolves.toBe(
      undefined
    );
  });

  it('is a no-op when document.fonts has no declared faces or lacks load()', async () => {
    const config = { theme: 'redux-color' } as ResolvedConfig;
    const empty = stubDocumentFonts([]);
    await loadWebFonts(config, 'actor Customer');
    expect(empty.load).not.toHaveBeenCalled();

    vi.stubGlobal('document', { fonts: { size: 1, check: () => false } });
    await expect(loadWebFonts(config, 'actor Customer')).resolves.toBe(undefined);
  });

  it('loads unloaded web fonts declared for redux-color, normalising quoted face names', async () => {
    await loadTheme('redux-color');
    const { load, loadedCalls } = stubDocumentFonts([
      // Firefox and WebKit may wrap multi-word face.family values in quotes.
      { family: '"Recursive Variable"', status: 'unloaded' },
      { family: 'Unrelated Font', status: 'unloaded' },
    ]);

    const config = { theme: 'redux-color' } as ResolvedConfig;
    await loadWebFonts(config, 'actor Customer\nBrowse');

    // redux-color sets token fontWeight: 600, so 400, 600 and 700 are checked and loaded.
    expect(loadedCalls.map((c) => c.font)).toEqual([
      '400 16px "Recursive Variable"',
      '700 16px "Recursive Variable"',
      '600 16px "Recursive Variable"',
    ]);
    // Sample deduplicates characters and strips whitespace for unicode-range matching.
    expect(loadedCalls[0]!.text).toContain('C');
    expect(loadedCalls[0]!.text).not.toContain('\n');
    expect(loadedCalls[0]!.text).not.toContain(' ');
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('skips fonts.load when fonts.check already reports the needed subsets as loaded', async () => {
    await loadTheme('redux-color');
    const { check, load } = stubDocumentFonts(
      [
        // Simulates @fontsource-variable/recursive after latin has loaded while cyrillic stays unloaded.
        { family: 'Recursive Variable', status: 'unloaded' },
        { family: 'Recursive Variable', status: 'loaded' },
      ],
      { check: () => true }
    );

    const config = { theme: 'redux-color' } as ResolvedConfig;
    await loadWebFonts(config, 'actor Customer');

    expect(check).toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
  });

  it('skips faces already in loaded or error status', async () => {
    await loadTheme('redux-color');
    const { load } = stubDocumentFonts([
      { family: 'Recursive Variable', status: 'loaded' },
      { family: 'Recursive', status: 'error' },
    ]);

    const config = { theme: 'redux-color' } as ResolvedConfig;
    await loadWebFonts(config, 'actor Customer');

    expect(load).not.toHaveBeenCalled();
  });

  it('reads custom themeVariables.fontFamily and diagram section font keys', async () => {
    const { loadedCalls } = stubDocumentFonts([
      { family: 'Brand Sans', status: 'unloaded' },
      { family: 'Actor Font', status: 'loading' },
    ]);

    const config = {
      theme: 'default',
      themeVariables: { fontFamily: '"Brand Sans", sans-serif' },
      usecase: { actorFontFamily: 'Actor Font', actorFontWeight: 500 },
    } as unknown as ResolvedConfig;
    await loadWebFonts(config, 'actor Customer', { section: 'usecase' });

    // `default` inherits `redux-color`'s token fontWeight: 600 (D909), plus 400, 700, and 500.
    expect(loadedCalls.map((c) => c.font)).toEqual([
      '400 16px "Brand Sans"',
      '700 16px "Brand Sans"',
      '600 16px "Brand Sans"',
      '500 16px "Brand Sans"',
      '400 16px "Actor Font"',
      '700 16px "Actor Font"',
      '600 16px "Actor Font"',
      '500 16px "Actor Font"',
    ]);
  });

  it('swallows failed font loads so broken @font-face URLs do not fail rendering', async () => {
    await loadTheme('redux-color');
    const { load } = stubDocumentFonts([{ family: 'Recursive Variable', status: 'unloaded' }], {
      load: () => Promise.reject(new Error('404 Not Found')),
    });

    const config = { theme: 'redux-color' } as ResolvedConfig;
    await expect(loadWebFonts(config, 'actor Customer')).resolves.toBe(undefined);
    expect(load).toHaveBeenCalled();
  });

  it('loads declared italic faces alongside normal faces when pending', async () => {
    await loadTheme('classic');
    const { loadedCalls } = stubDocumentFonts([
      { family: 'Brand Italic', style: 'normal', status: 'loaded' },
      { family: 'Brand Italic', style: 'italic', status: 'unloaded' },
    ]);

    await loadWebFonts(
      {
        theme: 'classic',
        themeVariables: { fontFamily: '"Brand Italic", sans-serif' },
      } as unknown as ResolvedConfig,
      'A --> B'
    );

    expect(loadedCalls.map((c) => c.font)).toEqual([
      'italic 400 16px "Brand Italic"',
      'italic 700 16px "Brand Italic"',
    ]);
  });

  it('handles CSS Fonts Level 4 angled oblique and angle-range descriptors', async () => {
    await loadTheme('classic');
    const { loadedCalls } = stubDocumentFonts([
      { family: 'Obl14', style: 'oblique 14deg', status: 'unloaded' },
      { family: 'OblRangeZero', style: 'oblique -10deg 20deg', status: 'unloaded' },
      { family: 'OblRangeSlanted', style: 'oblique 10deg 20deg', status: 'unloaded' },
      { family: 'OblZero', style: 'oblique 0deg', status: 'unloaded' },
    ]);

    await loadWebFonts(
      {
        theme: 'classic',
        themeVariables: { fontFamily: 'Obl14, OblRangeZero, OblRangeSlanted, OblZero, sans-serif' },
      } as unknown as ResolvedConfig,
      'A --> B'
    );

    expect(loadedCalls.map((c) => c.font)).toEqual([
      'italic 400 16px "Obl14"',
      'italic 700 16px "Obl14"',
      '400 16px "OblRangeZero"',
      '700 16px "OblRangeZero"',
      'italic 400 16px "OblRangeZero"',
      'italic 700 16px "OblRangeZero"',
      'italic 400 16px "OblRangeSlanted"',
      'italic 700 16px "OblRangeSlanted"',
      '400 16px "OblZero"',
      '700 16px "OblZero"',
    ]);
  });

  it('accepts CSS Fonts 4 integer weights 1..1000 (including 1..99) and rejects out-of-range values', async () => {
    await loadTheme('classic');
    const { loadedCalls } = stubDocumentFonts([{ family: 'Brand Sans', status: 'unloaded' }]);

    await loadWebFonts(
      {
        theme: 'classic',
        themeVariables: { fontFamily: 'Brand Sans', fontWeight: '50' },
        usecase: {
          actorFontWeight: 1,
          useCaseFontWeight: '1000',
          boundaryFontWeight: 0,
          noteFontWeight: 1001,
          titleFontWeight: -10,
          edgeFontWeight: 1.5,
          emptyFontWeight: '',
          badFontWeight: 'bold',
        },
      } as unknown as ResolvedConfig,
      'actor Customer',
      { section: 'usecase' }
    );

    expect(loadedCalls.map((c) => c.font)).toEqual([
      '400 16px "Brand Sans"',
      '700 16px "Brand Sans"',
      '50 16px "Brand Sans"',
      '1 16px "Brand Sans"',
      '1000 16px "Brand Sans"',
    ]);
  });

  it('loads allowlisted themeVariables.zenumlFontFamily and ignores arbitrary unknown *FontFamily keys', async () => {
    await loadTheme('redux-color');
    const { loadedCalls } = stubDocumentFonts([
      { family: 'Zen Font', status: 'unloaded' },
      { family: 'Evil Font', status: 'unloaded' },
      { family: 'Recursive Variable', status: 'unloaded' },
    ]);

    await loadWebFonts(
      {
        theme: 'redux-color',
        themeVariables: {
          zenumlFontFamily: '"Zen Font", sans-serif',
          evilFontFamily: '"Evil Font", sans-serif',
        },
      } as unknown as ResolvedConfig,
      'A->B: hi'
    );

    expect(loadedCalls.map((c) => c.font)).toEqual([
      '400 16px "Zen Font"',
      '700 16px "Zen Font"',
      '600 16px "Zen Font"',
      '400 16px "Recursive Variable"',
      '700 16px "Recursive Variable"',
      '600 16px "Recursive Variable"',
    ]);
  });

  it('includes plugin-generated label characters (such as «») so split unicode-range subsets load', async () => {
    await loadTheme('classic');
    const loadedTexts: string[] = [];
    const { load } = stubDocumentFonts(
      [
        // ASCII subset is already loaded, while the latin-ext/punctuation subset holding «» is still unloaded.
        { family: 'Split Font', status: 'loaded' },
        { family: 'Split Font', status: 'unloaded' },
      ],
      {
        check: (_font, text = '') => !text.includes('«') && !text.includes('»'),
        load: async (_font, text = '') => {
          loadedTexts.push(text);
          return [];
        },
      }
    );

    await loadWebFonts(
      {
        theme: 'classic',
        themeVariables: { fontFamily: '"Split Font", sans-serif' },
      } as unknown as ResolvedConfig,
      'Checkout ..> : include Browse',
      { labels: ['Checkout', 'Browse', '«include»'] }
    );

    expect(load).toHaveBeenCalledTimes(2);
    expect(loadedTexts[0]).toContain('«');
    expect(loadedTexts[0]).toContain('»');
  });

  it('decodes label character references (such as &#9829;) so decoded glyph subsets load', async () => {
    await loadTheme('classic');
    const loadedTexts: string[] = [];
    const { load } = stubDocumentFonts(
      [
        // ASCII subset is already loaded, while the symbol subset holding ♥ is still unloaded.
        { family: 'Split Font', status: 'loaded' },
        { family: 'Split Font', status: 'unloaded' },
      ],
      {
        check: (_font, text = '') => !text.includes('♥'),
        load: async (_font, text = '') => {
          loadedTexts.push(text);
          return [];
        },
      }
    );

    await loadWebFonts(
      {
        theme: 'classic',
        themeVariables: { fontFamily: '"Split Font", sans-serif' },
      } as unknown as ResolvedConfig,
      'flowchart LR\n  A["#9829;"]',
      { labels: ['&#9829;'] }
    );

    expect(load).toHaveBeenCalledTimes(2);
    expect(loadedTexts[0]).toContain('♥');
    expect(loadedTexts[0]).toContain('&');
    expect(loadedTexts[0]).toContain('#');
  });

  it('bounds the wait when a font download stalls so rendering falls back instead of hanging', async () => {
    await loadTheme('redux-color');
    vi.useFakeTimers();
    try {
      const never = new Promise<never>(() => undefined);
      stubDocumentFonts([{ family: 'Recursive Variable', status: 'unloaded' }], {
        load: () => never,
      });
      let done = false;
      const waiting = loadWebFonts({ theme: 'redux-color' } as ResolvedConfig, 'actor Customer', {
        timeoutMs: 50,
      }).then(() => {
        done = true;
      });
      await vi.advanceTimersByTimeAsync(49);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await waiting;
      expect(done).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

function stubDiagram(
  id = 'fake',
  embedTexts?: string | readonly string[],
  generatedLabels?: readonly string[]
): DiagramPlugin<{ text: string }, undefined> {
  const embeds =
    embedTexts === undefined
      ? undefined
      : (typeof embedTexts === 'string' ? [embedTexts] : embedTexts).map((text, index) => ({
          id: index === 0 ? 'child' : `child${index + 1}`,
          text,
          offset: 0,
        }));
  return {
    id,
    layoutKind: 'custom',
    formats: ['svg', 'ascii'],
    detector: (text) => text.trimStart().startsWith(id),
    parse: (text) => ({
      model: { text },
      ast: { id, type: 'Fake', range: { start: 0, end: text.length } },
      diagnostics: [],
      symbols: [],
      statements: [],
      ...(embeds ? { embeds } : {}),
    }),
    ...(generatedLabels ? { labels: () => generatedLabels } : {}),
    render: (model, _layout, ctx, writer: SvgWriter) => {
      if (embeds) {
        for (const embed of embeds) ctx.embed?.(embed.id);
      }
      writer.open('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [0, 0, 100, 20] });
      writer.open('text');
      writer.text(model.text);
      writer.close();
      writer.close();
    },
    ascii: (model) => model.text,
  };
}

describe('createMermaid web-font loading integration (#9379)', () => {
  const SOURCE = '---\nconfig:\n  theme: redux-color\n---\nfake Customer';

  it('waits for declared web fonts during render() and skips them under deterministic or ascii', async () => {
    const m = createMermaid();
    await m.registerPlugins([stubDiagram()]);
    let settled = false;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { load } = stubDocumentFonts([{ family: 'Recursive Variable', status: 'unloaded' }], {
      load: async () => {
        await gate;
        settled = true;
      },
    });

    const rendering = m.render('r1', SOURCE);
    await vi.waitFor(() => expect(load).toHaveBeenCalled());
    expect(settled).toBe(false);
    release();
    await rendering;
    expect(settled).toBe(true);

    // deterministic: true and format: 'ascii' never touch browser web fonts.
    load.mockClear();
    m.initialize({ deterministic: true });
    await m.render('r2', SOURCE);
    expect(load).not.toHaveBeenCalled();

    m.initialize({ deterministic: false });
    await m.render('r3', SOURCE, { format: 'ascii' });
    expect(load).not.toHaveBeenCalled();
  });

  it('does not block mount().ready on pending web fonts (R-TEXT-5, D33)', async () => {
    const m = createMermaid();
    await m.registerPlugins([stubDiagram()]);
    const never = new Promise<never>(() => undefined);
    const { load } = stubDocumentFonts([{ family: 'Recursive Variable', status: 'unloaded' }], {
      load: () => never,
    });
    const el = { innerHTML: '' } as unknown as HTMLElement;
    const mounted = m.mount(el, SOURCE);
    await mounted.ready;
    mounted.destroy();
    expect(load).not.toHaveBeenCalled();
    expect(el.innerHTML).toContain('<svg');
  });

  it('loads section *FontFamily for embedded child diagrams and preserves deterministic/ascii/mount exclusions', async () => {
    const m = createMermaid();
    const childSource = 'sequenceDiagram\n  Alice->>Bob: hi';
    const hostSource =
      '---\nconfig:\n  sequence:\n    actorFontFamily: Actor Brand\n---\nflowchart Host';
    await m.registerPlugins([stubDiagram('flowchart', childSource), stubDiagram('sequence')], {
      replace: true,
    });
    const { loadedCalls, load } = stubDocumentFonts([
      { family: 'Actor Brand', status: 'unloaded' },
    ]);

    await m.render('emb1', hostSource);
    expect(loadedCalls.map((c) => c.font)).toEqual([
      '400 16px "Actor Brand"',
      '700 16px "Actor Brand"',
      '600 16px "Actor Brand"',
    ]);

    load.mockClear();
    m.initialize({ deterministic: true });
    await m.render('emb2', hostSource);
    expect(load).not.toHaveBeenCalled();

    m.initialize({ deterministic: false });
    await m.render('emb3', hostSource, { format: 'ascii' });
    expect(load).not.toHaveBeenCalled();

    const el = { innerHTML: '' } as unknown as HTMLElement;
    const mounted = m.mount(el, hostSource);
    await mounted.ready;
    mounted.destroy();
    expect(load).not.toHaveBeenCalled();
  });

  it('passes plugin.labels() into web-font sampling during render()', async () => {
    const m = createMermaid();
    await m.registerPlugins([stubDiagram('fake', undefined, ['«include»', '«extend»'])], {
      replace: true,
    });
    const { loadedCalls } = stubDocumentFonts(
      [
        { family: 'Recursive Variable', status: 'loaded' },
        { family: 'Recursive Variable', status: 'unloaded' },
      ],
      { check: (_font, text = '') => !text.includes('«') }
    );

    await m.render('lbl1', SOURCE);
    expect(loadedCalls.length).toBeGreaterThan(0);
    expect(loadedCalls[0]!.text).toContain('«');
    expect(loadedCalls[0]!.text).toContain('»');
  });

  it('shares one font-wait deadline across multiple embedded blocks and root, and retries on the next render', async () => {
    const m = createMermaid();
    const children = [
      'sequenceDiagram\n  Alice->>Bob: 1',
      'sequenceDiagram\n  Alice->>Bob: 2',
      'sequenceDiagram\n  Alice->>Bob: 3',
    ];
    const hostSource =
      '---\nconfig:\n  theme: redux-color\n  sequence:\n    actorFontFamily: Stalled Font\n---\nflowchart Host';
    await m.registerPlugins([stubDiagram('flowchart', children), stubDiagram('sequence')], {
      replace: true,
    });

    vi.useFakeTimers();
    try {
      const never = new Promise<never>(() => undefined);
      let stall = true;
      const { load } = stubDocumentFonts(
        [
          { family: 'Stalled Font', status: 'unloaded' },
          { family: 'Recursive Variable', status: 'unloaded' },
        ],
        {
          load: () => (stall ? never : Promise.resolve([])),
        }
      );

      let firstDone = false;
      const first = m.render('deadline1', hostSource).then(() => {
        firstDone = true;
      });
      // Advance just short of the single 3000ms operation deadline: still waiting.
      await vi.advanceTimersByTimeAsync(2999);
      expect(firstDone).toBe(false);
      // Crossing 3000ms once finishes ALL 3 embedded blocks + root without multiplying the timeout.
      await vi.advanceTimersByTimeAsync(1);
      await first;
      expect(firstDone).toBe(true);
      // Only the first block triggered loads before the shared deadline expired.
      const callsOnFirst = load.mock.calls.length;
      expect(callsOnFirst).toBeGreaterThan(0);

      // A subsequent independent render() gets a fresh deadline and retries successfully.
      stall = false;
      load.mockClear();
      await m.render('deadline2', hostSource);
      expect(load.mock.calls.length).toBeGreaterThan(callsOnFirst);
    } finally {
      vi.useRealTimers();
    }
  });
});
