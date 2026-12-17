/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiagramPlugin } from '@mermaid-js/core';
import { cellLayout } from '@mermaid-js/core/internal/cell-layout';
import { hasAuthoredDiagramOption } from '@mermaid-js/core/ascii';
import type { SvgWriter } from '@mermaid-js/core/svg';
import mermaid, { createMermaid, MermaidError } from './index.ts';
import * as baseExports from './index.ts';
import { addDiscovered } from './discovery.ts';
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

it.each(['layered', 'dagre'])('can register a graph offline after preloading %s', async (name) => {
  const m = createMermaid();
  await m.preload({ layouts: [name] });
  vi.doMock('./layered.ts', () => {
    throw new Error('offline');
  });
  try {
    await m.registerPlugins([{ ...fakeDiagram('external'), layoutKind: 'graph' }]);
    expect(m.renderSync('external').svg).toContain('class="fake-external"');
  } finally {
    vi.doUnmock('./layered.ts');
  }
});

it('can retry the same eager first-party graph after its engine failed to load', async () => {
  const m = createMermaid();
  const graph = { ...fakeDiagram('flowchart'), layoutKind: 'graph' as const };
  vi.doMock('./layered.ts', () => {
    throw new Error('offline');
  });
  try {
    await expect(m.registerPlugins([graph])).rejects.toThrow();
  } finally {
    vi.doUnmock('./layered.ts');
  }
  await m.registerPlugins([graph]);
  expect(m.renderSync(FLOW).svg).toContain('class="fake-flowchart"');
  await expect(m.registerPlugins([graph])).rejects.toThrow(/replace: true/);
});

it('can retry a first-party loader requested during registration', async () => {
  const m = createMermaid();
  let offline = true;
  const loader = async () => {
    if (offline) throw new Error('offline');
    return fakeDiagram('flowchart');
  };
  const register = () => m.registerPlugins([{ id: 'flowchart', loader }], { lazyLoad: false });
  await expect(register()).rejects.toThrow('offline');
  offline = false;
  await register();
  expect(m.renderSync(FLOW).svg).toContain('class="fake-flowchart"');
});

it('keeps a replacement when the earlier first-party load fails later', async () => {
  const m = createMermaid();
  let fail!: (e: Error) => void;
  const pending = new Promise<never>((_, reject) => (fail = reject));
  const first = m.registerPlugins([{ id: 'flowchart', loader: () => pending }], {
    lazyLoad: false,
  });
  const replacement = fakeDiagram('flowchart');
  await m.registerPlugins([replacement], { replace: true });
  fail(new Error('offline'));
  await expect(first).rejects.toThrow('offline');
  expect(m.renderSync(FLOW).svg).toContain('class="fake-flowchart"');
  await expect(m.registerPlugins([replacement])).rejects.toThrow(/replace: true/);
});

it.each(['external', 'registerPlugins', 'registerExternalDiagrams'] as const)(
  'preserves explicit detector order while a graph loads through %s',
  async (path) => {
    const m = createMermaid();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.doMock('./layered.ts', async (original) => {
      await gate;
      return original();
    });
    try {
      const first =
        path === 'external'
          ? m.registerPlugins([{ ...fakeDiagram('first'), layoutKind: 'graph' }])
          : m[path]([{ ...fakeDiagram('flowchart'), layoutKind: 'graph' }, fakeDiagram('first')]);
      await m.registerPlugins([fakeDiagram('second')]);
      expect(m.detectType('shared input')).toBe('second');
      release();
      await first;
      expect(m.detectType('shared input')).toBe('first');
    } finally {
      release();
      vi.doUnmock('./layered.ts');
    }
  }
);

it.each(['external', 'flowchart'])(
  'keeps the newer registration of %s when a graph finishes late',
  async (id) => {
    const m = createMermaid();
    const options = { replace: true };
    const old = { ...fakeDiagram('old'), id, layoutKind: 'graph' as const };
    const latest = { ...fakeDiagram('latest'), id };
    await Promise.all([
      m.registerPlugins([old], options),
      m.registerPlugins([fakeDiagram('middle'), latest], options),
    ]);
    expect(m.renderSync(id === 'flowchart' ? FLOW : 'shared input').svg).toContain(
      'class="fake-latest"'
    );
  }
);

it('keeps the previous diagram and skips discovery if the graph engine fails to load', async () => {
  const m = createMermaid();
  await m.registerPlugins([fakeDiagram('flowchart')]);
  const graph = (id: string) => ({ ...fakeDiagram(id), layoutKind: 'graph' as const });
  vi.doMock('./layered.ts', () => {
    throw new Error('unavailable engine');
  });
  try {
    await expect(m.registerPlugins([graph('flowchart')], { replace: true })).rejects.toThrow();
    expect(m.renderSync(FLOW).svg).toContain('class="fake-flowchart"');
    const warnings = await addDiscovered(m, [
      { kind: 'plugin', package: 'external', plugin: graph('external') },
    ]);
    expect(warnings).toMatchObject([{ code: 'PLUGIN_SKIPPED', package: 'external' }]);
    expect(() => m.detectType('unknown text')).toThrow();
  } finally {
    vi.doUnmock('./layered.ts');
  }
});

it('handles every eager import failure and reports the first one in registration order', async () => {
  const m = createMermaid();
  const failed = (id: string) => ({
    ...fakeDiagram(id, { ascii: true }),
    [cellLayout]: async () => {
      throw new Error(`unavailable ${id}`);
    },
  });
  await expect(m.registerPlugins([failed('flowchart'), failed('er')])).rejects.toThrow(
    'unavailable flowchart'
  );
  await m.registerPlugins([fakeDiagram('flowchart'), fakeDiagram('er')]);
});

async function rejection(p: Promise<unknown>): Promise<MermaidError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(MermaidError);
    return e as MermaidError;
  }
  throw new Error('expected a rejection');
}

describe('@mermaid-js/mermaid-base (D925)', () => {
  const flowPlugin = fakeDiagram('flowchart', { formats: ['svg', 'ascii'] });
  const piePlugin = fakeDiagram('pie');

  it('exports the same unified API surface as mermaid and mermaid-max (default + named + createMermaid)', () => {
    expect(Object.keys(baseExports).sort()).toEqual([
      'MermaidError',
      'NotLoadedError',
      'UnsupportedFormatError',
      'contentLoaded',
      'createMermaid',
      'default',
      'detectType',
      'getRegisteredDiagramsMetadata',
      'init',
      'initialize',
      'mount',
      'parse',
      'preload',
      'prepare',
      'readManifest',
      'registerExternalDiagrams',
      'registerIconPacks',
      'registerLayoutLoaders',
      'registerPlugins',
      'render',
      'renderErrorSvg',
      'renderSync',
      'run',
      'setParseErrorHandler',
      'supportsFormat',
    ]);
    expect(typeof mermaid.render).toBe('function');
    expect(typeof mermaid.registerPlugins).toBe('function');
    expect(mermaid.detectType(FLOW)).toBe('flowchart-v2');
  });

  it('renders a first-party diagram registered eagerly via registerPlugins', async () => {
    const m = createMermaid();
    await m.registerPlugins([flowPlugin]);
    const res = await m.render('s', FLOW);
    expect(res.svg).toContain('<svg');
    expect(res.svg).toContain('class="fake-flowchart"');
    expect(res.svg).toContain(`data-mermaid-version="${VERSION}"`);
    // Eager registration is immediately ready for renderSync without prepare().
    expect(m.renderSync(FLOW).svg).toContain('class="fake-flowchart"');
  });

  it('rejects a first-party type that was not registered with UNSUPPORTED_DIAGRAM', async () => {
    const m = createMermaid();
    const e = await rejection(m.render('s', FLOW));
    expect(e.code).toBe('UNSUPPORTED_DIAGRAM');
    expect(e.message).toContain('"flowchart-v2"');
    expect(e.shortMessage).toBe(e.message);
    expect(e.shortMessage).not.toMatch(/[\r\n]/);
    expect(() => m.renderSync(FLOW)).toThrowError(MermaidError);
    expect(m.supportsFormat('flowchart-v2', 'svg')).toBe(false);
  });

  it('still detects every v12 type, in v12 order', () => {
    const m = createMermaid();
    expect(m.detectType('flowchart-elk TD\n  A')).toBe('flowchart-elk');
    expect(m.detectType('sequenceDiagram\n  A->>B: hi')).toBe('sequence');
    expect(m.detectType(FLOW)).toBe('flowchart-v2');
    expect(m.detectType(PIE)).toBe('pie');
  });

  it('draws text only when the ascii hook is passed with the plugin', async () => {
    const svgOnly = createMermaid();
    await svgOnly.registerPlugins([flowPlugin]);
    expect(svgOnly.supportsFormat('flowchart-v2', 'ascii')).toBe(false);

    const withText = createMermaid();
    await withText.registerPlugins([fakeDiagram('flowchart', { ascii: true })]);
    expect(withText.supportsFormat('flowchart-v2', 'ascii')).toBe(true);
    const r = await withText.render('t', FLOW, { format: 'ascii' });
    expect(r.text).toBe('ascii:flowchart:flowchart LR');
  });

  it('counts only permitted sources for diagram options secured by a plugin', async () => {
    const m = createMermaid();
    const diagram: DiagramPlugin<{ text: string }, undefined> = {
      ...fakeDiagram('customText', { ascii: true }),
      ascii: (_model, _layout, ctx) => String(hasAuthoredDiagramOption(ctx.config, 'mode')),
    };
    await m.registerPlugins([
      diagram,
      {
        kind: 'extension',
        id: 'secure-text',
        config: {
          id: 'secure-text',
          keys: { customText: { mode: 0 } },
          defaults: { customText: { mode: 'compact' } },
          secure: ['customText'],
        },
      },
    ]);
    const src = '---\nconfig:\n  customText:\n    mode: compact\n---\ncustomText';
    const result = await m.render('secure', src, { format: 'ascii' });
    expect(result.warnings).toContainEqual(expect.objectContaining({ code: 'CONFIG_SECURE_KEY' }));
    expect(result.text).toBe('false');
  });

  it('renders third-party diagrams, extensions and first-party diagrams in one registerPlugins call', async () => {
    const m = createMermaid();
    const custom: DiagramPlugin<{ text: string }, undefined> = {
      ...fakeDiagram('custom-ext'),
      detector: (text) => text.trimStart().startsWith('customExt'),
    };
    const warner = {
      id: 'warn-ext',
      postRender(_tree: unknown, ctx: { warn(w: { code: string; message: string }): void }) {
        ctx.warn({ code: 'MIXED', message: 'mixed hook ran' });
      },
    };
    await m.registerPlugins([flowPlugin, custom, warner]);
    expect(m.detectType('customExt\n  hello')).toBe('custom-ext');
    const customRes = await m.render('c', 'customExt\n  hello');
    expect(customRes.svg).toContain('class="fake-custom-ext"');
    expect(customRes.warnings.map((w) => w.code)).toContain('MIXED');
    const flowRes = await m.render('f', FLOW);
    expect(flowRes.svg).toContain('class="fake-flowchart"');
    expect(flowRes.warnings.map((w) => w.code)).toContain('MIXED');
  });

  it('enforces D166 once a first-party slot is filled, supports { replace: true } on unloaded slots, and refuses non-diagrams in registerExternalDiagrams', async () => {
    const m = createMermaid();
    await m.registerPlugins([flowPlugin]);
    await expect(m.registerPlugins([flowPlugin])).rejects.toThrow(/replace: true/);

    // { replace: true } works even when the first-party slot was never filled first,
    // and marks the slot filled so a later call without replace throws D166's TypeError.
    const replaced = createMermaid();
    const customFlow: DiagramPlugin<{ text: string }, undefined> = {
      ...fakeDiagram('flowchart'),
      detector: (text) => /^\s*flowchart\b/.test(text),
    };
    await replaced.registerPlugins([customFlow], { replace: true });
    expect((await replaced.render('r', FLOW)).svg).toContain('class="fake-flowchart"');
    await expect(replaced.registerPlugins([flowPlugin])).rejects.toThrow(/replace: true/);

    // { replace: true } with a ManifestPlugin on an unloaded slot attaches the slot properly.
    const replacedManifest = createMermaid();
    await replacedManifest.registerPlugins(
      [
        {
          manifest: { plugin: 'diagram', id: 'flowchart', entry: './index.js' },
          detector: (text) => /^\s*flowchart\b/.test(text),
          load: () => Promise.resolve(customFlow),
        },
      ],
      { replace: true }
    );
    expect((await replacedManifest.render('rm', FLOW)).svg).toContain('class="fake-flowchart"');
    await expect(replacedManifest.registerPlugins([flowPlugin])).rejects.toThrow(/replace: true/);

    // { replace: true, lazyLoad: false } keeps the eagerly preloaded plugin ready for renderSync.
    let lazyLoads = 0;
    const replacedPreloaded = createMermaid();
    await replacedPreloaded.registerPlugins(
      [
        {
          id: 'flowchart',
          detector: (text) => /^\s*flowchart\b/.test(text),
          loader: () => {
            lazyLoads++;
            return Promise.resolve(customFlow);
          },
        },
      ],
      { replace: true, lazyLoad: false }
    );
    expect(lazyLoads).toBe(1);
    expect(replacedPreloaded.renderSync(FLOW).svg).toContain('class="fake-flowchart"');
    expect(lazyLoads).toBe(1);

    // If { replace: true, lazyLoad: false } fails while loading after committing the replacement,
    // bookkeeping stays consistent so a later non-replace registration throws D166's TypeError.
    const replacedFailLoad = createMermaid();
    await expect(
      replacedFailLoad.registerPlugins(
        [
          {
            id: 'flowchart',
            detector: (text) => /^\s*flowchart\b/.test(text),
            loader: () => Promise.reject(new Error('load boom')),
          },
        ],
        { replace: true, lazyLoad: false }
      )
    ).rejects.toThrow(/load boom/);
    await expect(replacedFailLoad.registerPlugins([flowPlugin])).rejects.toThrow(/replace: true/);

    // If { replace: true } fails validation before committing, the unloaded slot stays available
    // and the original validation error is never masked.
    const replacedBad = createMermaid();
    await expect(
      replacedBad.registerPlugins([{ kind: 'diagram', id: 'flowchart' } as never], {
        replace: true,
      })
    ).rejects.toThrow(/Diagram "flowchart"/);
    await replacedBad.registerPlugins([flowPlugin]);
    expect((await replacedBad.render('ok', FLOW)).svg).toContain('class="fake-flowchart"');

    const m2 = createMermaid();
    await expect(
      m2.registerExternalDiagrams([flowPlugin, { id: 'ext', postRender: () => undefined } as never])
    ).rejects.toThrow(/registerPlugins/);
    // Atomicity (D920): nothing from the rejected call was registered.
    expect((await rejection(m2.render('s', FLOW))).code).toBe('UNSUPPORTED_DIAGRAM');
  });

  describe('lazy first-party loaders (D925)', () => {
    const calls: string[] = [];
    const recorded = (id: string, load: () => Promise<unknown>) => () => {
      calls.push(id);
      return load();
    };
    const flowLoader = recorded('flowchart', () => Promise.resolve({ flowchart: flowPlugin }));
    const pieLoader = recorded('pie', () => Promise.resolve({ pie: piePlugin }));
    beforeEach(() => void (calls.length = 0));

    it('loads nothing at registerPlugins, nor for a type that is detected but not rendered', async () => {
      const m = createMermaid();
      await m.registerPlugins([
        { id: 'flowchart', loader: flowLoader },
        { id: 'pie', loader: pieLoader },
      ]);
      expect(calls).toEqual([]);
      expect(m.detectType(PIE)).toBe('pie');
      expect(m.detectType(FLOW)).toBe('flowchart-v2');
      expect(calls).toEqual([]);
    });

    it('loads only the module of the type rendered, once across its aliases', async () => {
      const m = createMermaid();
      await m.registerPlugins([
        { id: 'flowchart', loader: flowLoader },
        { id: 'pie', loader: pieLoader },
      ]);
      expect((await m.render('s', FLOW)).svg).toContain('class="fake-flowchart"');
      expect((await m.render('s2', 'graph TD\n  A --> B\n')).svg).toContain(
        'class="fake-flowchart"'
      );
      expect(calls).toEqual(['flowchart']);
      expect((await m.render('p', PIE)).svg).toContain('class="fake-pie"');
      expect(calls).toEqual(['flowchart', 'pie']);
    });

    it('supports lazyLoad: false to load first-party loaders during registerPlugins', async () => {
      const m = createMermaid();
      await m.registerPlugins([{ id: 'flowchart', loader: flowLoader }], { lazyLoad: false });
      expect(calls).toEqual(['flowchart']);
      expect(m.renderSync(FLOW).svg).toContain('class="fake-flowchart"');
    });

    it('commits all batch slots before awaiting lazyLoad: false loaders to prevent concurrent overwrites', async () => {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const m = createMermaid();
      const first = m.registerPlugins(
        [
          {
            id: 'flowchart',
            loader: async () => {
              await gate;
              return { flowchart: flowPlugin };
            },
          },
          { id: 'pie', loader: pieLoader },
        ],
        { lazyLoad: false }
      );
      // While the first loader is suspended, the second slot in the batch is already claimed.
      await expect(m.registerPlugins([piePlugin])).rejects.toThrow(/replace: true/);
      release();
      await first;
      expect(m.renderSync(FLOW).svg).toContain('class="fake-flowchart"');
      expect(m.renderSync(PIE).svg).toContain('class="fake-pie"');
    });

    it('rejects concurrent ordinary registrations while a { replace: true, lazyLoad: false } loader is pending', async () => {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const customFlow: DiagramPlugin<{ text: string }, undefined> = {
        ...fakeDiagram('flowchart'),
        detector: (text) => /^\s*flowchart\b/.test(text),
      };
      const m = createMermaid();
      const pending = m.registerPlugins(
        [
          {
            id: 'flowchart',
            detector: (text) => /^\s*flowchart\b/.test(text),
            loader: async () => {
              await gate;
              return customFlow;
            },
          },
        ],
        { replace: true, lazyLoad: false }
      );
      // Both eager and FirstPartyDiagramLoader registrations via either API must collide immediately.
      await expect(m.registerPlugins([flowPlugin])).rejects.toThrow(/replace: true/);
      await expect(m.registerExternalDiagrams([flowPlugin])).rejects.toThrow(/replace: true/);
      await expect(m.registerPlugins([{ id: 'flowchart', loader: flowLoader }])).rejects.toThrow(
        /replace: true/
      );
      await expect(
        m.registerExternalDiagrams([{ id: 'flowchart', loader: flowLoader }])
      ).rejects.toThrow(/replace: true/);

      release();
      await pending;
      expect(m.renderSync(FLOW).svg).toContain('class="fake-flowchart"');
    });

    it('rejects ordinary plugin registration when replaced by a v12 diagram type name, preserving per-type replacement semantics', async () => {
      const CLASS_TEXT = 'classDiagram\n  class A\n';
      const classPlugin = fakeDiagram('class');
      const classLoader = () => Promise.resolve({ class: classPlugin });
      const customClass: DiagramPlugin<{ text: string }, undefined> = {
        ...fakeDiagram('classDiagram'),
        detector: (text) => /^\s*classDiagram\b/.test(text),
      };

      // Eager type-name replacement blocks subsequent ordinary registration of the owning plugin id.
      const eager = createMermaid();
      await eager.registerPlugins([customClass], { replace: true });
      await expect(eager.registerPlugins([classPlugin])).rejects.toThrow(/replace: true/);
      await expect(eager.registerExternalDiagrams([classPlugin])).rejects.toThrow(/replace: true/);
      await expect(eager.registerPlugins([{ id: 'class', loader: classLoader }])).rejects.toThrow(
        /replace: true/
      );
      await expect(
        eager.registerExternalDiagrams([{ id: 'class', loader: classLoader }])
      ).rejects.toThrow(/replace: true/);
      expect((await eager.render('c', CLASS_TEXT)).svg).toContain('class="fake-classDiagram"');

      // Pending lazy type-name replacement blocks concurrent ordinary registrations while pending and after settling.
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const lazy = createMermaid();
      const pending = lazy.registerPlugins(
        [
          {
            id: 'classDiagram',
            detector: (text) => /^\s*classDiagram\b/.test(text),
            loader: async () => {
              await gate;
              return customClass;
            },
          },
        ],
        { replace: true, lazyLoad: false }
      );
      await expect(lazy.registerPlugins([classPlugin])).rejects.toThrow(/replace: true/);
      await expect(lazy.registerExternalDiagrams([classPlugin])).rejects.toThrow(/replace: true/);
      await expect(lazy.registerPlugins([{ id: 'class', loader: classLoader }])).rejects.toThrow(
        /replace: true/
      );
      await expect(
        lazy.registerExternalDiagrams([{ id: 'class', loader: classLoader }])
      ).rejects.toThrow(/replace: true/);
      release();
      await pending;
      expect(lazy.renderSync(CLASS_TEXT).svg).toContain('class="fake-classDiagram"');
      await expect(lazy.registerPlugins([classPlugin])).rejects.toThrow(/replace: true/);

      // Replacing only `flowchart-v2` preserves per-type semantics: sibling `swimlane` stays unsupported.
      const perType = createMermaid();
      const customFlowV2: DiagramPlugin<{ text: string }, undefined> = {
        ...fakeDiagram('flowchart-v2'),
        detector: (text) => /^\s*(graph|flowchart)\b/.test(text),
      };
      await perType.registerPlugins([customFlowV2], { replace: true });
      expect((await perType.render('f', FLOW)).svg).toContain('class="fake-flowchart-v2"');
      expect((await rejection(perType.render('sw', 'swimlane-beta\n  lane A\n'))).code).toBe(
        'UNSUPPORTED_DIAGRAM'
      );
      await expect(perType.registerPlugins([flowPlugin])).rejects.toThrow(/replace: true/);
    });

    it('rejects a type left out with UNSUPPORTED_DIAGRAM and loads nothing for it', async () => {
      const m = createMermaid();
      await m.registerPlugins([{ id: 'pie', loader: pieLoader }]);
      const e = await rejection(m.render('s', FLOW));
      expect(e.code).toBe('UNSUPPORTED_DIAGRAM');
      expect(calls).toEqual([]);
    });

    it('mixes eager plugin objects and lazy loaders in one call', async () => {
      const m = createMermaid();
      await m.registerPlugins([flowPlugin, { id: 'pie', loader: pieLoader }]);
      expect((await m.render('a', FLOW)).svg).toContain('class="fake-flowchart"');
      expect((await m.render('b', PIE)).svg).toContain('class="fake-pie"');
      expect(calls).toEqual(['pie']);
    });

    it('loads a separate lazy ascii loader only on text renders', async () => {
      const flowWithAscii = fakeDiagram('flowchart', { ascii: true });
      const asciiLoader = recorded('flowchart/ascii', () =>
        Promise.resolve({ ascii: flowWithAscii.ascii })
      );
      const m = createMermaid();
      await m.registerPlugins([{ id: 'flowchart', loader: flowLoader, ascii: asciiLoader }]);
      expect(m.supportsFormat('flowchart-v2', 'ascii')).toBe(true);
      expect(calls).toEqual([]);

      // SVG render loads only the diagram module, never the ascii module.
      expect((await m.render('s', FLOW)).svg).toContain('class="fake-flowchart"');
      expect(calls).toEqual(['flowchart']);
      expect(m.supportsFormat('flowchart-v2', 'ascii')).toBe(true);

      // ASCII render loads the ascii module once.
      const r = await m.render('t', FLOW, { format: 'ascii' });
      expect(r.text).toBe('ascii:flowchart:flowchart LR');
      expect(calls).toEqual(['flowchart', 'flowchart/ascii']);
    });

    it('draws text when the loaded module carries an ascii hook, and rejects without one', async () => {
      const flowWithAscii = fakeDiagram('flowchart', { ascii: true });
      const withHook = recorded('flowchart', () =>
        Promise.resolve({ flowchart: flowPlugin, ascii: flowWithAscii.ascii })
      );
      const m = createMermaid();
      await m.registerPlugins([{ id: 'flowchart', loader: withHook }]);
      expect(m.supportsFormat('flowchart-v2', 'ascii')).toBe(true);
      expect(calls).toEqual([]);
      const r = await m.render('t', FLOW, { format: 'ascii' });
      expect(r.text).toBe('ascii:flowchart:flowchart LR');

      const noHook = createMermaid();
      await noHook.registerPlugins([{ id: 'flowchart', loader: flowLoader }]);
      const e = await rejection(noHook.render('t', FLOW, { format: 'ascii' }));
      expect(e.code).toBe('UNSUPPORTED_FORMAT');
      expect(noHook.supportsFormat('flowchart-v2', 'ascii')).toBe(false);
    });

    it('reports a rejecting loader on render and retries it', async () => {
      let fail = true;
      const m = createMermaid();
      await m.registerPlugins([
        {
          id: 'flowchart',
          loader: () =>
            fail
              ? Promise.reject(new Error('chunk 404'))
              : Promise.resolve({ flowchart: flowPlugin }),
        },
      ]);
      const e = await rejection(m.render('s', FLOW));
      expect(e.message).toContain('chunk 404');
      fail = false;
      expect((await m.render('s', FLOW)).svg).toContain('class="fake-flowchart"');
    });

    it('reports a module that is not the plugin for its id on render', async () => {
      const wrong = createMermaid();
      await wrong.registerPlugins([
        { id: 'flowchart', loader: () => Promise.resolve({ pie: piePlugin }) },
      ]);
      const e = await rejection(wrong.render('s', FLOW));
      expect(e.message).toContain('did not resolve to the "flowchart" diagram plugin');
    });

    it('rejects a duplicate FirstPartyDiagramLoader on an already-filled slot with D166 collision error', async () => {
      const m = createMermaid();
      await m.registerPlugins([{ id: 'flowchart', loader: flowLoader }]);
      await expect(m.registerPlugins([{ id: 'flowchart', loader: flowLoader }])).rejects.toThrow(
        /first-party diagram id or type; pass \{ replace: true \}/
      );

      // Duplicate in the same call also fails with D166 collision error before mutating.
      const m2 = createMermaid();
      await expect(
        m2.registerPlugins([
          { id: 'flowchart', loader: flowLoader },
          { id: 'flowchart', loader: flowLoader },
        ])
      ).rejects.toThrow(/first-party diagram id or type; pass \{ replace: true \}/);
      expect((await rejection(m2.render('s', FLOW))).code).toBe('UNSUPPORTED_DIAGRAM');
    });

    it('rejects a detector-less loader for a non-first-party id, or a non-function ascii property', async () => {
      const m = createMermaid();
      await expect(
        m.registerPlugins([{ id: 'other', loader: flowLoader } as never])
      ).rejects.toThrow(/detector must be a function/);
      await expect(
        m.registerPlugins([{ id: 'flowchart', loader: flowLoader, ascii: 'nope' } as never])
      ).rejects.toThrow(/ascii must be a function/);
    });

    it('supports prepare() + renderSync()', async () => {
      const m = createMermaid();
      await m.registerPlugins([{ id: 'flowchart', loader: flowLoader }]);
      await m.prepare(FLOW);
      expect(m.renderSync(FLOW).svg).toContain('class="fake-flowchart"');
      expect(calls).toEqual(['flowchart']);
    });
  });

  it('defaults startOnLoad to false and registers no load listener until initialize({ startOnLoad: true }) (D913)', async () => {
    const g = globalThis as { window?: unknown; document?: unknown };
    const added: unknown[] = [];
    g.document = { readyState: 'loading', querySelectorAll: () => [] };
    g.window = {
      addEventListener: (_t: string, fn: unknown) => void added.push(fn),
      removeEventListener: () => undefined,
    };
    try {
      const m = createMermaid();
      await m.registerPlugins([flowPlugin]);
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

  it('keeps VERSION in step with package.json', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      version: string;
    };
    expect(VERSION).toBe(pkg.version);
  });
});
