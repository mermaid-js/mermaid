/**
 * Lazy loader for `@mermaid-js/plugin-html-labels` (mermaid-js/mermaid-v13#1712, D910).
 */
import { describe, expect, it, vi } from 'vitest';
import { createMermaid, NotLoadedError } from 'mermaid';
import type { LoadedImage, Measured } from './dom.ts';
import { extensionWith, type Env } from './extension.ts';
import { htmlLabels } from './index.ts';
import { createHtmlLabelsLoader, htmlLabelsLoader } from './loader.ts';

const PLAIN = 'flowchart LR\n  A["Alpha <b>one</b>"] -->|goes| B("`**Beta**`")\n';
const WITH_IMG = 'flowchart LR\n  A["<img src=https://example.test/logo.png> logo"] --> B\n';

function standInEnv(): { env: Env; loadedImages: string[] } {
  const doc = {} as Document;
  const loadedImages: string[] = [];
  const env: Env = {
    document: () => doc,
    sanitizer: () => (() => undefined) as never,
    measure(_doc, _sanitize, label, images): Measured {
      const img = images?.get('https://example.test/logo.png');
      const w = img?.loaded ? img.naturalWidth : 120;
      return { width: w, height: 40, html: `<div class="${label.className}">${label.html}</div>` };
    },
    mount: () => 1,
    loadImage: async (_doc, url): Promise<LoadedImage> => {
      loadedImages.push(url);
      return { loaded: true, naturalWidth: 320, naturalHeight: 80 };
    },
  };
  return { env, loadedImages };
}

describe('@mermaid-js/plugin-html-labels/loader (D910)', () => {
  it('stays unloaded when html.labels is off and loads when enabled by integrator', async () => {
    const plain = await createMermaid().render('x', PLAIN);
    const eager = createMermaid();
    await eager.registerExternalDiagrams([htmlLabels]);
    const eagerHtml = await eager.render('x', PLAIN);

    const base = createHtmlLabelsLoader({ defaultEnabled: false, secure: true });
    const spy = vi.fn(() => base.load());
    const m = createMermaid();
    await m.registerExternalDiagrams([{ ...base, load: spy }]);
    expect(spy).not.toHaveBeenCalled();

    // Plain flowchart with default off: body not loaded, byte-identical to plain mermaid.
    const rPlain = await m.render('x', PLAIN);
    expect(spy).not.toHaveBeenCalled();
    expect(rPlain.svg).toBe(plain.svg);

    // Front matter cannot enable htmlLabels when secure: true; body stays unloaded.
    const fromText = await m.render('x', `---\nconfig:\n  htmlLabels: true\n---\n${PLAIN}`);
    expect(spy).not.toHaveBeenCalled();
    expect(fromText.warnings.map((w) => w.code)).toContain('CONFIG_SECURE_KEY');

    // Integrator enables htmlLabels: loads body and matches eager htmlLabels byte-for-byte.
    m.initialize({ htmlLabels: true } as never);
    const rEnabled = await m.render('x', PLAIN);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(rEnabled.svg).toBe(eagerHtml.svg);
    expect(rEnabled.warnings).toEqual(eagerHtml.warnings);

    // Subsequent initialize without htmlLabels reverts to loader default (false) and stays inert.
    m.initialize({ theme: 'dark' });
    const darkPlain = createMermaid();
    darkPlain.initialize({ theme: 'dark' });
    const rDark = await m.render('x', PLAIN);
    expect(rDark.svg).toBe((await darkPlain.render('x', PLAIN)).svg);
  });

  it('respects htmlLabels: false, deterministic, and ascii with the default loader', async () => {
    const spy = vi.fn(() => htmlLabelsLoader.load());
    const m = createMermaid();
    await m.registerExternalDiagrams([{ ...htmlLabelsLoader, load: spy }]);

    m.initialize({ htmlLabels: false } as never);
    await m.render('x', PLAIN);
    expect(spy).not.toHaveBeenCalled();

    m.initialize({ deterministic: true });
    await m.render('x', PLAIN);
    expect(spy).not.toHaveBeenCalled();

    m.initialize();
    await m.render('x', PLAIN, { format: 'ascii' });
    expect(spy).not.toHaveBeenCalled();

    // SVG with default html.labels = true loads the body.
    await m.render('x', PLAIN);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('throws NOT_LOADED on renderSync until prepare() or preload() loads it', async () => {
    const base = createHtmlLabelsLoader({ defaultEnabled: false, secure: true });
    const spy = vi.fn(() => base.load());
    const m = createMermaid();
    await m.registerExternalDiagrams([{ ...base, load: spy }]);
    await m.preload({ types: ['flowchart'] });

    // Off by default -> renderSync succeeds without loading.
    expect(() => m.renderSync(PLAIN, { id: 'x' })).not.toThrow();
    expect(spy).not.toHaveBeenCalled();

    // Enable htmlLabels -> renderSync throws NOT_LOADED naming extension "html-labels".
    m.initialize({ htmlLabels: true } as never);
    let thrown: unknown;
    try {
      m.renderSync(PLAIN, { id: 'x' });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(NotLoadedError);
    expect((thrown as NotLoadedError).code).toBe('NOT_LOADED');
    expect((thrown as NotLoadedError).missing).toEqual([
      { kind: 'extension', name: 'html-labels' },
    ]);

    await m.prepare(PLAIN);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(() => m.renderSync(PLAIN, { id: 'x' })).not.toThrow();

    // preload({ extensions: ['html-labels'] }) also satisfies renderSync().
    const spy2 = vi.fn(() => base.load());
    const m2 = createMermaid();
    await m2.registerExternalDiagrams([{ ...base, load: spy2 }]);
    m2.initialize({ htmlLabels: true } as never);
    await m2.preload({ types: ['flowchart'], extensions: ['html-labels'] });
    expect(spy2).toHaveBeenCalledTimes(1);
    expect(() => m2.renderSync(PLAIN, { id: 'x' })).not.toThrow();
  });

  it('chains D858 image preloading inside prepare() and matches eager DOM output byte-for-byte', async () => {
    const eagerStandIn = standInEnv();
    const eager = createMermaid();
    await eager.registerExternalDiagrams([extensionWith(eagerStandIn.env)]);
    const eagerOut = await eager.render('x', WITH_IMG);

    const lazyStandIn = standInEnv();
    const lazyBody = extensionWith(lazyStandIn.env);
    const spy = vi.fn(async () => lazyBody);
    const m = createMermaid();
    await m.registerExternalDiagrams([{ ...htmlLabelsLoader, load: spy }]);

    // One prepare() loads both the plugin body and the D858 image URL.
    await m.prepare(WITH_IMG);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(lazyStandIn.loadedImages).toEqual(['https://example.test/logo.png']);

    const r = m.renderSync(WITH_IMG, { id: 'x' });
    expect(r.svg).toBe(eagerOut.svg);
    expect(r.svg).toContain('width="320"');
  });
});
