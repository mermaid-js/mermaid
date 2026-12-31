/**
 * `registerPlugins` (D920): one entry point for diagrams, extensions and layouts, classified by
 * their `kind` tag or, untagged, strictly by shape. `registerExternalDiagrams` takes diagrams only.
 */
import { describe, expect, it } from 'vitest';
import { defineDiagram, defineExtension, type LazyDescriptor } from '@mermaid-js/core';
import { layered, type LayoutEngine } from '@mermaid-js/core/layout';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { createMermaid, type DiagramPlugin, type LazyDiagram } from './index.ts';

const FLOW = 'flowchart LR\n  A --> B\n';

function boxPlugin(id = 'box'): DiagramPlugin<string, undefined> {
  return {
    id,
    layoutKind: 'custom',
    detector: (text: string) => text.trimStart().startsWith(id),
    parse: (text: string) => ({
      model: text.trim(),
      ast: { id, type: 'Text', range: { start: 0, end: text.length } },
      diagnostics: [],
      symbols: [],
      statements: [],
    }),
    render: (model: string, _l: undefined, _ctx: unknown, w: SvgWriter) => {
      w.open('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [0, 0, 10, 20] });
      w.open('text');
      w.text(model);
      w.close();
      w.close();
    },
  };
}

const lazyBox = (id = 'box'): LazyDiagram => ({
  id,
  detector: (text: string) => text.trimStart().startsWith(id),
  loader: () => Promise.resolve(boxPlugin(id)),
});

const warner = (id: string) => ({
  id,
  postRender(_tree: unknown, ctx: { warn(w: { code: string; message: string }): void }) {
    ctx.warn({ code: 'FIXTURE', message: `${id} ran` });
  },
});

function countingLayout(name: string, calls: string[]) {
  return {
    name,
    loader: (): Promise<LayoutEngine> => {
      calls.push(name);
      return Promise.resolve(layered);
    },
  };
}

const withLayout = (layout: string) => `---\nconfig:\n  layout: ${layout}\n---\n${FLOW}`;

describe('registerPlugins (D920)', () => {
  it('registers diagrams, extensions and layouts in one call', async () => {
    const m = createMermaid();
    const calls: string[] = [];
    await m.registerPlugins([
      lazyBox(),
      defineExtension(warner('w')),
      [countingLayout('mine', calls), countingLayout('mine.too', calls)],
    ]);

    expect(m.detectType('box hi')).toBe('box');
    expect((await m.render('b', 'box hi')).svg).toContain('box hi');

    const r = await m.render('f', withLayout('mine.too'));
    expect(r.warnings.map((w) => w.code)).toContain('FIXTURE');
    expect(calls).toEqual(['mine.too']);
  });

  it('takes a layout package as a plain array (layout-elk default export shape)', async () => {
    const m = createMermaid();
    const calls: string[] = [];
    await m.registerPlugins([countingLayout('mine', calls)]);
    await m.render('f', withLayout('mine'));
    expect(calls).toEqual(['mine']);
  });

  it('keeps lazyLoad and replace for diagrams', async () => {
    const m = createMermaid();
    let loaded = 0;
    await m.registerPlugins(
      [{ ...lazyBox('pie'), loader: () => (loaded++, Promise.resolve(boxPlugin('pie'))) }],
      { lazyLoad: false, replace: true }
    );
    expect(loaded).toBe(1);
    expect((await m.render('p', 'pie taken over')).svg).toContain('pie taken over');
  });
});

describe('classification', () => {
  it('rejects an untagged diagram that lacks its detector instead of making it an extension', async () => {
    const m = createMermaid();
    const { detector: _, ...noDetector } = lazyBox();
    await expect(m.registerPlugins([noDetector as never])).rejects.toThrow(
      /Diagram "box": detector must be a function/
    );
  });

  it('checks a tagged plugin against its kind', async () => {
    const m = createMermaid();
    await expect(m.registerPlugins([{ kind: 'diagram', id: 'x' } as never])).rejects.toThrow(
      /Diagram "x"/
    );
    await expect(m.registerPlugins([{ kind: 'extension', ...lazyBox() } as never])).rejects.toThrow(
      /must not have a detector/
    );
    await expect(m.registerPlugins([{ kind: 'layout', name: 'l' } as never])).rejects.toThrow(
      /Layout "l": loader must be a function/
    );
    await expect(
      m.registerPlugins([{ kind: 'layout', loader: async () => ({}) } as never])
    ).rejects.toThrow(/layout loader needs a non-empty string name/);
    await expect(m.registerPlugins([{ kind: 'theme', id: 't' } as never])).rejects.toThrow(
      /Unknown plugin kind "theme"/
    );
  });

  it('define helpers tag their plugin and keep its members', () => {
    const ext = defineExtension(warner('w'));
    expect(ext.kind).toBe('extension');
    expect(ext.id).toBe('w');
    expect(defineDiagram(boxPlugin()).kind).toBe('diagram');
    const lazy = defineDiagram(lazyBox());
    expect(lazy.kind).toBe('diagram');
    expect(lazy.id).toBe('box');
  });

  it('registers a descriptor typed as LazyDescriptor', async () => {
    const m = createMermaid();
    const descriptor: LazyDescriptor = lazyBox();
    await m.registerPlugins([defineDiagram(descriptor)]);
    expect(m.detectType('box hi')).toBe('box');
  });

  it('accepts a lazy diagram module that exports the plugin as default', async () => {
    const m = createMermaid();
    const lazy: LazyDiagram = {
      id: 'defbox',
      detector: (text: string) => text.trimStart().startsWith('defbox'),
      loader: () => Promise.resolve({ default: boxPlugin('defbox') }),
    };
    const descriptor: LazyDescriptor = lazy;
    await m.registerPlugins([defineDiagram(descriptor)]);
    expect((await m.render('d', 'defbox hi')).svg).toContain('defbox hi');
  });
});

describe('registerExternalDiagrams takes diagrams only (D920)', () => {
  it('still registers v12-style lazy diagrams', async () => {
    const m = createMermaid();
    await m.registerExternalDiagrams([lazyBox()]);
    expect(m.detectType('box hi')).toBe('box');
  });

  it('refuses an extension, naming registerPlugins, and registers nothing from the call', async () => {
    const m = createMermaid();
    await expect(
      m.registerExternalDiagrams([lazyBox(), defineExtension(warner('w'))] as never)
    ).rejects.toThrow(/"w" is not a diagram: register it with registerPlugins/);
    expect(() => m.detectType('box hi')).toThrow();
  });

  it('refuses an unnamed extension before registering anything', async () => {
    const m = createMermaid();
    const unnamed = { kind: 'extension', postParse: (ast: unknown) => ast };
    await expect(m.registerExternalDiagrams([lazyBox(), unnamed] as never)).rejects.toThrow(
      /is not a diagram: register it with registerPlugins/
    );
    expect(() => m.detectType('box hi')).toThrow();
  });

  it('refuses an extension or layout given by manifest', async () => {
    const m = createMermaid();
    await expect(
      m.registerExternalDiagrams([
        {
          manifest: { plugin: 'extension', id: 'e', entry: './index.js' },
          load: () => Promise.resolve(warner('e')),
        },
      ])
    ).rejects.toThrow(/registerPlugins/);
    await expect(
      m.registerExternalDiagrams([
        {
          manifest: { plugin: 'layout', names: ['l'], entry: './index.js' },
          load: () => Promise.resolve(layered),
        },
      ])
    ).rejects.toThrow(/registerPlugins/);
  });
});
