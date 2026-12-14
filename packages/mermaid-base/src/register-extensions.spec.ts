import { describe, expect, it, vi } from 'vitest';
import type { DiagramPlugin, ExtensionPlugin, LazyExtension } from '@mermaid-js/core';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { createMermaid, NotLoadedError } from './index.ts';
import { registerExtensionsSync } from './internal.ts';

function fakeFlowchart(): DiagramPlugin<{ text: string }, undefined> {
  return {
    id: 'flowchart',
    layoutKind: 'custom',
    formats: ['svg'],
    detector: () => true,
    parse: (text) => ({
      model: { text },
      ast: { id: 'flowchart', type: 'Fake', range: { start: 0, end: text.length } },
      diagnostics: [],
      symbols: [],
      statements: [],
    }),
    render: (model, _layout, _ctx, writer: SvgWriter) => {
      writer.open('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [0, 0, 100, 20] });
      writer.open('text');
      writer.text(model.text.split('\n')[0] ?? '');
      writer.close();
      writer.close();
    },
  };
}

describe('registerExtensionsSync (D911)', () => {
  it('registers lazy extensions and config fragments synchronously with zero microtask race', async () => {
    const m = createMermaid();
    await m.registerPlugins([fakeFlowchart()]);
    let loaded = 0;
    const loader: LazyExtension = {
      id: 'sync-lazy-ext',
      config: {
        id: 'sync-lazy-ext',
        defaults: { syncLazyFlag: false },
        keys: { syncLazyFlag: 0 },
      },
      claims: ['icons'],
      needs: (_parse, req) => (req.config as { syncLazyFlag?: boolean }).syncLazyFlag === true,
      load: () => {
        loaded++;
        const body: ExtensionPlugin = {
          id: 'sync-lazy-ext',
          postRender: (tree) => {
            const [el] = tree.find({ tag: 'text' });
            if (el !== undefined) tree.setAttr(el, 'class', 'sync-lazy');
          },
        };
        return Promise.resolve(body);
      },
    };

    await m.preload({ types: ['flowchart'] });
    registerExtensionsSync(m, [loader]);

    // Immediately usable synchronously (no await after registerExtensionsSync):
    // config fragment and lazy hooks are live before any microtask runs.
    m.initialize({ syncLazyFlag: true } as never);
    // Plain render with flag overridden off renders synchronously without loading the body.
    const plain = m.renderSync('flowchart LR\nA-->B', {
      config: { syncLazyFlag: false } as never,
    });
    expect(plain.warnings.map((w) => w.code)).not.toContain('CONFIG_UNKNOWN_KEY');
    expect(plain.svg).not.toContain('sync-lazy');
    expect(loaded).toBe(0);

    // Synchronous render needing the lazy extension immediately throws NOT_LOADED.
    expect(() => m.renderSync('flowchart LR\nA-->B')).toThrowError(NotLoadedError);
    expect(loaded).toBe(0);

    // Async render loads the body once and applies its hook.
    const rendered = await m.render('d1', 'flowchart LR\nA-->B');
    expect(loaded).toBe(1);
    expect(rendered.svg).toContain('class="sync-lazy"');
  });

  it('registers eager extensions synchronously and rejects non-mermaid objects', async () => {
    const m = createMermaid();
    await m.registerPlugins([fakeFlowchart()]);
    await m.preload({ types: ['flowchart'] });
    const postRender = vi.fn((tree: Parameters<NonNullable<ExtensionPlugin['postRender']>>[0]) => {
      const [el] = tree.find({ tag: 'text' });
      if (el !== undefined) tree.setAttr(el, 'class', 'sync-eager');
    });
    registerExtensionsSync(m, [{ id: 'sync-eager-ext', postRender }]);

    const out = m.renderSync('flowchart LR\nA-->B');
    expect(postRender).toHaveBeenCalledTimes(1);
    expect(out.svg).toContain('class="sync-eager"');

    expect(() => registerExtensionsSync({} as never, [])).toThrow(TypeError);
  });
});
