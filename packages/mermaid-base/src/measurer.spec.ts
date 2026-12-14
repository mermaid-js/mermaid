import { createTableMeasurer } from '@mermaid-js/core/text/font-tables';
import { Style, type FontKey, type Measurer } from '@mermaid-js/core/text';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A stand-in browser: an OffscreenCanvas whose measureText gives 10 px per character per
// 16 px when the web font "Brand" is loaded and 8 px with its fallback, and a document.fonts
// whose check() and size follow the font's loading state.
class FakeBrowser {
  loaded = false;
  size = 1;
  measured = 0;

  install(): void {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- D33: the stubbed globals' callbacks need the fake browser
    const browser = this;
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext() {
          return {
            font: '',
            measureText(this: { font: string }, text: string) {
              browser.measured++;
              const px = Number(/([\d.]+)px/.exec(this.font)?.[1]);
              const brand = this.font.includes('Brand') && browser.loaded;
              const bold = /\bbold\b|\b[6-9]00\b/.test(this.font) ? 1.1 : 1;
              const perChar = this.font.includes('monospace') ? 6 : brand ? 10 : 8;
              return {
                width: (text.length * perChar * bold * px) / 16,
                fontBoundingBoxAscent: px * 0.75,
                fontBoundingBoxDescent: px * 0.25,
              };
            },
          };
        }
      }
    );
    vi.stubGlobal('document', {
      fonts: {
        get size() {
          return browser.size;
        },
        check: (font: string) => !font.includes('Brand') || browser.loaded,
      },
    });
  }

  /** The web font finishes loading and is added to document.fonts. */
  finishLoading(): void {
    this.loaded = true;
    this.size++;
  }
}

const brand: FontKey = { family: 'Brand, sans-serif', size: 16, weight: 400 };

async function freshModule() {
  vi.resetModules();
  return import('./measurer.ts');
}

let browser: FakeBrowser;
beforeEach(() => {
  browser = new FakeBrowser();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('selectMeasurer', () => {
  it('uses the table measurer in Node, where there is no canvas', async () => {
    const { selectMeasurer } = await freshModule();
    expect(selectMeasurer().id).toBe('table');
    expect(selectMeasurer({ deterministic: false }).id).toBe('table');
  });

  it('uses the canvas measurer in a browser', async () => {
    browser.install();
    const { selectMeasurer } = await freshModule();
    const m = selectMeasurer();
    expect(m.id).toBe('canvas');
    expect(m.width('abcd', { ...brand, family: 'Arial' }, 0)).toBe(32);
    expect(selectMeasurer()).toBe(m); // one shared cache across renders
  });

  it('forces the table measurer with deterministic: true, giving Node widths in a browser', async () => {
    const font: FontKey = { family: 'Arial', size: 16, weight: 400 };
    const node = (await freshModule()).selectMeasurer({ deterministic: true });
    const nodeWidth = node.width('Hello wörld', font, Style.Bold);
    browser.install();
    const inBrowser = (await freshModule()).selectMeasurer({ deterministic: true });
    expect(inBrowser.id).toBe('table');
    expect(inBrowser.width('Hello wörld', font, Style.Bold)).toBe(nodeWidth);
    expect(inBrowser.metrics(font)).toEqual(node.metrics(font));
  });

  it('uses a measurer passed by the integrator', async () => {
    browser.install();
    const { selectMeasurer } = await freshModule();
    const custom: Measurer = {
      id: 'custom',
      width: (text) => text.length,
      metrics: () => ({ ascent: 1, descent: 0, lineHeight: 1 }),
    };
    expect(selectMeasurer({ measurer: custom })).toBe(custom);
  });

  it('ignores an integrator measurer under deterministic: true (R-TEXT-7)', async () => {
    browser.install();
    const { selectMeasurer } = await freshModule();
    const custom: Measurer = {
      id: 'custom',
      width: (text) => text.length,
      metrics: () => ({ ascent: 1, descent: 0, lineHeight: 1 }),
    };
    expect(selectMeasurer({ measurer: custom, deterministic: true }).id).toBe('table');
  });
});

describe('selectMeasurer with font tables (D645)', () => {
  // Every advance 1000/1000 em, so Brand measures 16 px per character at 16 px.
  const table = createTableMeasurer({
    faces: [
      {
        format: 1,
        family: 'Brand',
        ascent: 900,
        descent: 100,
        lineGap: 0,
        regular: 'rs'.repeat(191),
      },
    ],
  });
  const custom: Measurer = {
    id: 'custom',
    width: (text) => text.length,
    metrics: () => ({ ascent: 1, descent: 0, lineHeight: 1 }),
  };

  it('uses the tables wherever it uses the table measurer', async () => {
    const node = (await freshModule()).selectMeasurer;
    expect(node({ table })).toBe(table);
    expect(node({ table, deterministic: true })).toBe(table);
    expect(node({ table }).width('abcd', brand, 0)).toBe(64);
    browser.install();
    const inBrowser = (await freshModule()).selectMeasurer;
    expect(inBrowser({ table, deterministic: true })).toBe(table);
    expect(inBrowser({ table, measurer: custom, deterministic: true })).toBe(table);
  });

  it('keeps the canvas in a browser and the integrator measurer without deterministic', async () => {
    browser.install();
    const { selectMeasurer } = await freshModule();
    expect(selectMeasurer({ table }).id).toBe('canvas');
    expect(selectMeasurer({ table, measurer: custom })).toBe(custom);
  });

  it('gives Node widths in a browser under deterministic: true', async () => {
    const font: FontKey = { family: 'Brand, Arial', size: 13, weight: 700 };
    const node = (await freshModule()).selectMeasurer({ table, deterministic: true });
    const nodeWidth = node.width('Hello wörld', font, Style.Bold);
    browser.install();
    const inBrowser = (await freshModule()).selectMeasurer({ table, deterministic: true });
    expect(inBrowser.width('Hello wörld', font, Style.Bold)).toBe(nodeWidth);
    expect(inBrowser.metrics(font)).toEqual(node.metrics(font));
  });
});

describe('canvasMeasurer', () => {
  it('is unavailable without a canvas', async () => {
    const { canvasMeasurer } = await freshModule();
    expect(canvasMeasurer()).toBeNull();
  });

  it('measures with the resolved font, weight, monospace family and smaller sub/sup size', async () => {
    browser.install();
    browser.finishLoading();
    const m = (await freshModule()).canvasMeasurer() as Measurer;
    expect(m.width('abcd', brand, 0)).toBe(40);
    expect(m.width('abcd', brand, Style.Bold)).toBeCloseTo(44, 9);
    expect(m.width('abcd', { ...brand, weight: 700 }, 0)).toBeCloseTo(44, 9);
    expect(m.width('abcd', brand, Style.Mono)).toBe(24);
    expect(m.width('abcd', brand, Style.Sub)).toBeCloseTo(40 / 1.2, 9);
  });

  it('takes vertical metrics from the canvas font box', async () => {
    browser.install();
    const m = (await freshModule()).canvasMeasurer() as Measurer;
    expect(m.metrics({ ...brand, size: 20 })).toEqual({ ascent: 15, descent: 5, lineHeight: 20 });
  });

  it('caches widths of a loaded font', async () => {
    browser.install();
    browser.finishLoading();
    const m = (await freshModule()).canvasMeasurer() as Measurer;
    m.width('cached', brand, 0);
    m.width('cached', brand, 0);
    expect(browser.measured).toBe(1);
  });

  it('answers a hit without measuring, even with the font cache nearly full', async () => {
    browser.install();
    browser.finishLoading();
    const m = (await freshModule()).canvasMeasurer() as Measurer;
    for (let i = 0; i < 19_999; i++) m.width(`label ${i}`, brand, 0);
    const before = browser.measured;
    expect(m.width('label 0', brand, 0)).toBe(70);
    expect(browser.measured).toBe(before);
  });

  it('clears a font cache whole at 20,000 entries rather than dropping one', async () => {
    browser.install();
    browser.finishLoading();
    const m = (await freshModule()).canvasMeasurer() as Measurer;
    for (let i = 0; i < 20_000; i++) m.width(`label ${i}`, brand, 0);
    m.width('label 20000', brand, 0); // one past the cap
    const before = browser.measured;
    m.width('label 1', brand, 0); // dropping only the oldest entry would have kept this one
    m.width('label 20000', brand, 0); // the entry that hit the cap is kept
    expect(browser.measured).toBe(before + 1);
  });

  it('re-measures once a late-loading web font arrives', async () => {
    browser.install();
    const m = (await freshModule()).canvasMeasurer() as Measurer;
    expect(m.width('abcd', brand, 0)).toBe(32); // fallback face while "Brand" loads
    browser.finishLoading();
    expect(m.width('abcd', brand, 0)).toBe(40);
  });

  it('does not keep widths measured while the font is still loading', async () => {
    browser.install();
    const m = (await freshModule()).canvasMeasurer() as Measurer;
    expect(m.width('abcd', brand, 0)).toBe(32);
    browser.loaded = true; // loaded, but document.fonts.size has not changed
    expect(m.width('abcd', brand, 0)).toBe(40);
  });

  it('drops cached widths when document.fonts changes size', async () => {
    browser.install();
    const arial: FontKey = { ...brand, family: 'Arial' };
    const m = (await freshModule()).canvasMeasurer() as Measurer;
    m.width('abcd', arial, 0);
    browser.size++;
    m.width('abcd', arial, 0);
    expect(browser.measured).toBe(2);
  });

  it('checks font readiness per measured string for unicode-range subsets (R-TEXT-5)', async () => {
    browser.install();
    const fonts = (
      document as unknown as { fonts: { size: number; check: (f: string, t: string) => boolean } }
    ).fonts;
    let digitsLoaded = false;
    fonts.check = (_font: string, text: string) => (/\d/.test(text) ? digitsLoaded : true);
    const m = (await freshModule()).canvasMeasurer() as Measurer;
    m.width('M', brand, 0); // uppercase subset is already loaded
    const before = browser.measured;
    m.width('123', brand, 0); // digit subset still loading: must not be cached
    digitsLoaded = true;
    m.width('123', brand, 0); // re-measured once digit subset finishes loading
    expect(browser.measured).toBe(before + 2);
  });
});

describe('SVG text measurement through the canvas measurer', () => {
  function stubSvg(getBBox?: () => { width: number }, hasBody = true) {
    const label = { style: { font: '', fontVariantCaps: '' }, textContent: '', getBBox };
    const svg = { style: { cssText: '' }, appendChild: vi.fn(), remove: vi.fn() };
    const body = { appendChild: vi.fn() };
    Object.assign(document, {
      createElementNS: vi.fn((_namespace: string, tag: string) => (tag === 'text' ? label : svg)),
      querySelector: vi.fn(() => (hasBody ? body : null)),
    });
    return { label, svg, body };
  }

  it('falls back when SVG measurement is unavailable', async () => {
    browser.install();
    const { canvasMeasurer } = await freshModule();
    const { svgWidth } = canvasMeasurer() as Measurer;
    const unsupported = stubSvg();
    expect(svgWidth?.('hello', brand)).toBeUndefined();
    expect(unsupported.body.appendChild).not.toHaveBeenCalled();
    const noBody = stubSvg(() => ({ width: 10 }), false);
    expect(svgWidth?.('hello', brand)).toBeUndefined();
    expect(noBody.body.appendChild).not.toHaveBeenCalled();
    vi.stubGlobal('document', undefined);
    expect(svgWidth?.('hello', brand)).toBeUndefined();
  });

  it('uses the exact SVG width and caches by caps only after the font loads', async () => {
    browser.install();
    const getBBox = vi.fn(() => ({ width: 9.625 }));
    const { label, svg, body } = stubSvg(getBBox);
    const { svgWidth } = (await freshModule()).canvasMeasurer() as Measurer;

    expect(svgWidth?.('你好🙂', brand)).toBe(9.625);
    expect(svgWidth?.('你好🙂', brand)).toBe(9.625);
    expect(getBBox).toHaveBeenCalledTimes(2);
    browser.finishLoading();
    expect(svgWidth?.('你好🙂', brand)).toBe(9.625);
    expect(svgWidth?.('你好🙂', brand)).toBe(9.625);
    expect(label.style.fontVariantCaps).toBe('normal');
    expect(getBBox).toHaveBeenCalledTimes(3);

    expect(svgWidth?.('你好🙂', brand, 'all-small-caps')).toBe(9.625);
    expect(svgWidth?.('你好🙂', brand, 'all-small-caps')).toBe(9.625);
    expect(label.style).toEqual({
      font: '400 16px Brand, sans-serif',
      fontVariantCaps: 'all-small-caps',
    });
    expect(label.textContent).toBe('你好🙂');
    expect(svg.appendChild).toHaveBeenCalledWith(label);
    expect(body.appendChild).toHaveBeenCalledWith(svg);
    expect(getBBox).toHaveBeenCalledTimes(4);
    expect(svg.remove).toHaveBeenCalledTimes(4);
  });

  it('rejects unusable widths, removes the measurement element, and retries', async () => {
    browser.install();
    browser.finishLoading();
    const getBBox = vi
      .fn<() => { width: number }>()
      .mockReturnValueOnce({ width: NaN })
      .mockReturnValueOnce({ width: 0 })
      .mockImplementationOnce(() => {
        throw new Error('getBBox unavailable');
      })
      .mockReturnValue({ width: 11 });
    const { svg } = stubSvg(getBBox);
    const { svgWidth } = (await freshModule()).canvasMeasurer() as Measurer;
    expect(svgWidth?.('word', brand)).toBeUndefined();
    expect(svgWidth?.('word', brand)).toBeUndefined();
    expect(svgWidth?.('word', brand)).toBeUndefined();
    expect(svgWidth?.('word', brand)).toBe(11);
    expect(svg.remove).toHaveBeenCalledTimes(4);
  });
});
