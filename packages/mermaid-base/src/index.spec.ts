/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DiagramPlugin } from '@mermaid-js/core';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { createMermaid, MermaidError } from './index.ts';
import * as baseExports from './index.ts';
import { VERSION } from './version.ts';

const FLOW = 'flowchart LR\n  A[Start] --> B(End)\n';
const PIE = 'pie\n  "a": 1\n  "b": 2\n';

/** Minimal synthetic diagram plugin for testing `mermaid-base` without any `diagram-*` dependency. */
function fakeDiagram(
  id: string,
  {
    formats = ['svg'],
    ascii = false,
  }: { formats?: readonly ('svg' | 'ascii')[]; ascii?: boolean } = {}
): DiagramPlugin<{ text: string }, undefined> {
  return {
    id,
    layoutKind: 'custom',
    formats: ascii ? ['svg', 'ascii'] : formats,
    detector: () => true,
    parse: (text) => ({
      model: { text },
      ast: { id, type: 'Fake', range: { start: 0, end: text.length } },
      diagnostics: [],
      symbols: [],
      statements: [],
    }),
    render: (model, _layout, ctx, writer: SvgWriter) => {
      writer.open('svg', {
        xmlns: 'http://www.w3.org/2000/svg',
        viewBox: [0, 0, 100, 20],
        'data-mermaid-version': ctx.version,
      });
      writer.open('g', { class: `fake-${id}` });
      writer.open('text');
      writer.text(model.text.split('\n')[0] ?? '');
      writer.close();
      writer.close();
      writer.close();
    },
    ...(ascii
      ? {
          ascii: (model: { text: string }) => `ascii:${id}:${model.text.split('\n')[0] ?? ''}`,
        }
      : {}),
  };
}

async function rejection(p: Promise<unknown>): Promise<MermaidError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(MermaidError);
    return e as MermaidError;
  }
  throw new Error('expected a rejection');
}

describe('@mermaid-js/mermaid-base', () => {
  const flowPlugin = fakeDiagram('flowchart', { formats: ['svg', 'ascii'] });
  const piePlugin = fakeDiagram('pie');

  it('renders a diagram passed as a plugin object', async () => {
    const m = createMermaid({ diagrams: [flowPlugin] });
    const res = await m.render('s', FLOW);
    expect(res.svg).toContain('<svg');
    expect(res.svg).toContain('class="fake-flowchart"');
    expect(res.svg).toContain(`data-mermaid-version="${VERSION}"`);
  });

  it('rejects a first-party type that was not passed with UNSUPPORTED_DIAGRAM', async () => {
    const e = await rejection(createMermaid().render('s', FLOW));
    expect(e.code).toBe('UNSUPPORTED_DIAGRAM');
    expect(e.message).toContain('"flowchart-v2"');
  });

  it('still detects every v12 type, in v12 order', () => {
    const m = createMermaid();
    expect(m.detectType('flowchart-elk TD\n  A')).toBe('flowchart-elk');
    expect(m.detectType('sequenceDiagram\n  A->>B: hi')).toBe('sequence');
    expect(m.detectType(FLOW)).toBe('flowchart-v2');
    expect(m.detectType(PIE)).toBe('pie');
  });

  it('draws text only when the ascii hook is passed with the plugin', async () => {
    const svgOnly = createMermaid({ diagrams: [flowPlugin] });
    expect(svgOnly.supportsFormat('flowchart-v2', 'ascii')).toBe(false);
    const withText = createMermaid({ diagrams: [fakeDiagram('flowchart', { ascii: true })] });
    expect(withText.supportsFormat('flowchart-v2', 'ascii')).toBe(true);
    const r = await withText.render('t', FLOW, { format: 'ascii' });
    expect(r.text).toBe('ascii:flowchart:flowchart LR');
  });

  it('refuses a diagram that is not first-party', () => {
    const other = fakeDiagram('other');
    expect(() => createMermaid({ diagrams: [other] })).toThrow(/registerExternalDiagrams/);
  });

  it('renders third-party diagrams registered via registerExternalDiagrams', async () => {
    const m = createMermaid();
    const custom: DiagramPlugin<{ text: string }, undefined> = {
      ...fakeDiagram('custom-ext'),
      detector: (text) => text.trimStart().startsWith('customExt'),
    };
    await m.registerExternalDiagrams([custom]);
    expect(m.detectType('customExt\n  hello')).toBe('custom-ext');
    const res = await m.render('c', 'customExt\n  hello');
    expect(res.svg).toContain('class="fake-custom-ext"');
  });

  describe('lazy loaders (D587)', () => {
    const calls: string[] = [];
    const recorded = (id: string, load: () => Promise<unknown>) => () => {
      calls.push(id);
      return load();
    };
    const flowLoader = recorded('flowchart', () => Promise.resolve({ flowchart: flowPlugin }));
    const pieLoader = recorded('pie', () => Promise.resolve({ pie: piePlugin }));
    beforeEach(() => void (calls.length = 0));

    it('loads nothing at createMermaid, nor for a type that is detected but not rendered', () => {
      const m = createMermaid({ diagrams: { flowchart: flowLoader, pie: pieLoader } });
      expect(calls).toEqual([]);
      expect(m.detectType(PIE)).toBe('pie');
      expect(m.detectType(FLOW)).toBe('flowchart-v2');
      expect(calls).toEqual([]);
    });

    it('loads only the module of the type rendered, once', async () => {
      const m = createMermaid({ diagrams: { flowchart: flowLoader, pie: pieLoader } });
      expect((await m.render('s', FLOW)).svg).toContain('class="fake-flowchart"');
      expect((await m.render('s2', FLOW)).svg).toContain('class="fake-flowchart"');
      expect(calls).toEqual(['flowchart']);
      expect((await m.render('p', PIE)).svg).toContain('class="fake-pie"');
      expect(calls).toEqual(['flowchart', 'pie']);
    });

    it('rejects a type left out with UNSUPPORTED_DIAGRAM and loads nothing for it', async () => {
      const m = createMermaid({ diagrams: { pie: pieLoader } });
      const e = await rejection(m.render('s', FLOW));
      expect(e.code).toBe('UNSUPPORTED_DIAGRAM');
      expect(calls).toEqual([]);
    });

    it('mixes plugin objects and loaders', async () => {
      const m = createMermaid({ diagrams: { flowchart: flowPlugin, pie: pieLoader } });
      expect((await m.render('a', FLOW)).svg).toContain('class="fake-flowchart"');
      expect((await m.render('b', PIE)).svg).toContain('class="fake-pie"');
      expect(calls).toEqual(['pie']);
    });

    it('draws text when the loaded module has an ascii hook, and rejects without one', async () => {
      const flowWithAscii = fakeDiagram('flowchart', { ascii: true });
      const withHook = recorded('flowchart', () =>
        Promise.resolve({ flowchart: flowPlugin, ascii: flowWithAscii.ascii })
      );
      const m = createMermaid({ diagrams: { flowchart: withHook } });
      expect(m.supportsFormat('flowchart-v2', 'ascii')).toBe(true);
      expect(calls).toEqual([]);
      const r = await m.render('t', FLOW, { format: 'ascii' });
      expect(r.text).toBe('ascii:flowchart:flowchart LR');

      const noHook = createMermaid({ diagrams: { flowchart: flowLoader } });
      const e = await rejection(noHook.render('t', FLOW, { format: 'ascii' }));
      expect(e.code).toBe('UNSUPPORTED_FORMAT');
      expect(noHook.supportsFormat('flowchart-v2', 'ascii')).toBe(false);
    });

    it('reports a rejecting loader on render and retries it', async () => {
      let fail = true;
      const m = createMermaid({
        diagrams: {
          flowchart: () =>
            fail
              ? Promise.reject(new Error('chunk 404'))
              : Promise.resolve({ flowchart: flowPlugin }),
        },
      });
      const e = await rejection(m.render('s', FLOW));
      expect(e.message).toContain('chunk 404');
      fail = false;
      expect((await m.render('s', FLOW)).svg).toContain('class="fake-flowchart"');
    });

    it('reports a module that is not the plugin for its id on render', async () => {
      const wrong = createMermaid({
        diagrams: { flowchart: () => Promise.resolve({ pie: piePlugin }) },
      });
      const e = await rejection(wrong.render('s', FLOW));
      expect(e.message).toContain('did not resolve to the "flowchart" diagram plugin');
    });

    it('supports prepare() + renderSync()', async () => {
      const m = createMermaid({ diagrams: { flowchart: flowLoader } });
      await m.prepare(FLOW);
      expect(m.renderSync(FLOW).svg).toContain('class="fake-flowchart"');
      expect(calls).toEqual(['flowchart']);
    });
  });

  it('defaults startOnLoad to false and registers no load listener until initialize({ startOnLoad: true }) (D912)', () => {
    const g = globalThis as { window?: unknown; document?: unknown };
    const added: unknown[] = [];
    g.document = { readyState: 'loading', querySelectorAll: () => [] };
    g.window = {
      addEventListener: (_t: string, fn: unknown) => void added.push(fn),
      removeEventListener: () => undefined,
    };
    try {
      const m = createMermaid({ diagrams: [flowPlugin] });
      expect(m.startOnLoad).toBe(false);
      expect(added).toEqual([]);
      m.initialize({ startOnLoad: true });
      expect(m.startOnLoad).toBe(true);
      expect(added).toHaveLength(1);
    } finally {
      delete g.window;
      delete g.document;
    }
  });

  it('exports only the public D587 API without internal helpers such as createSlim', () => {
    expect(Object.keys(baseExports).sort()).toEqual([
      'MermaidError',
      'NotLoadedError',
      'UnsupportedFormatError',
      'createMermaid',
      'readManifest',
      'renderErrorSvg',
    ]);
  });

  it('keeps VERSION in step with package.json', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      version: string;
    };
    expect(VERSION).toBe(pkg.version);
  });
});
