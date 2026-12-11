/**
 * Lazily loaded extension plugins (DESIGN §12.2, D911): `LazyExtension` registers config and
 * parse claims eagerly, loads its body on first use (`needs()` returns true) or via
 * `preload({ extensions })`, throws `NotLoadedError` on `renderSync` until loaded, and runs
 * hooks only on renders that need it so plain diagrams keep the plain pipeline.
 */
import { describe, expect, it } from 'vitest';
import type { DiagramPlugin, LazyExtension, RenderContext } from '@mermaid-js/core';
import type { ConfigFragment } from '@mermaid-js/core/config';
import { NO_AST_ID, type AstNode } from '@mermaid-js/core/parser-kit';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { createMermaid, MermaidError, NotLoadedError, type ExtensionPlugin } from './index.ts';

const FLOW = 'flowchart LR\n  A[Start] --> B(End)\n';
const FLOW_MARKED = 'flowchart LR\n  A[magic] --> B(End)\n';

/** A lean-parse stub diagram with an optional `hit` marker on the model. */
function leanStub(id = 'leanstub'): DiagramPlugin<{ ast: string; hit: boolean }, undefined> {
  return {
    id,
    layoutKind: 'custom',
    leanParse: true,
    detector: (text) => text.startsWith(id),
    parse: (text, ctx) => {
      const hit = text.includes('hit');
      if (ctx.lean) {
        return {
          lean: true,
          model: { ast: ctx.astIds ? 'n:A' : NO_AST_ID, hit },
          diagnostics: [],
        };
      }
      const ast: AstNode = { id: 'doc', type: 'Document', range: { start: 0, end: text.length } };
      return {
        model: { ast: 'n:A', hit },
        ast,
        diagnostics: [],
        symbols: [],
        statements: [],
      };
    },
    render: (model, _l, ctx: RenderContext, w: SvgWriter) => {
      w.open('svg', {
        xmlns: 'http://www.w3.org/2000/svg',
        id: ctx.idPrefix,
        viewBox: [0, 0, 10, 10],
      });
      w.leaf('g', {
        class: 'node',
        'data-id': 'A',
        ...(ctx.dataAst ? { 'data-ast': model.ast } : {}),
      });
      w.close();
    },
  };
}

describe('lazy extension plugins (DESIGN §12.2, D911)', () => {
  it('does not load the body on registration or plain renders, and loads on first needed render', async () => {
    let loads = 0;
    const hookLog: string[] = [];
    const body: ExtensionPlugin = {
      id: 'magic',
      postRender(tree) {
        hookLog.push('postRender');
        const [node] = tree.find({ 'data-id': 'A' });
        if (node !== undefined) tree.setAttr(node, 'class', `${tree.getAttr(node, 'class')} magic`);
      },
      afterMount() {
        hookLog.push('afterMount');
      },
    };
    const lazy: LazyExtension = {
      id: 'magic',
      needs: (_parse, req) =>
        req.format === 'svg' && (req.labels?.().some((l) => l.includes('magic')) ?? false),
      load: async () => {
        loads++;
        return { default: body };
      },
    };

    const m = createMermaid();
    const plain = await m.render('x', FLOW);
    await m.registerExternalDiagrams([lazy]);
    expect(loads).toBe(0);

    // Plain flowchart: not needed -> body stays unloaded, output byte-identical, no bindFunctions.
    const rPlain = await m.render('x', FLOW);
    expect(loads).toBe(0);
    expect(rPlain.svg).toBe(plain.svg);
    expect(rPlain.bindFunctions).toBeUndefined();
    expect(hookLog).toEqual([]);

    // Diagram that needs it: loads once, runs hooks, equals eager output byte-for-byte.
    const rMagic = await m.render('x', FLOW_MARKED);
    expect(loads).toBe(1);
    expect(rMagic.svg).toContain(' magic"');
    expect(rMagic.bindFunctions).toBeTypeOf('function');
    expect(hookLog).toEqual(['postRender']);

    const eager = createMermaid();
    await eager.registerExternalDiagrams([body]);
    expect(rMagic.svg).toBe((await eager.render('x', FLOW_MARKED)).svg);

    // Plain flowchart rendered AFTER the extension loaded: hooks still do not run.
    hookLog.length = 0;
    const rPlainAfter = await m.render('x', FLOW);
    expect(loads).toBe(1);
    expect(rPlainAfter.svg).toBe(plain.svg);
    expect(rPlainAfter.bindFunctions).toBeUndefined();
    expect(hookLog).toEqual([]);
  });

  it('throws NOT_LOADED on renderSync until prepare() or preload({ extensions }) loads it', async () => {
    let loads = 0;
    const lazy: LazyExtension = {
      id: 'magic',
      needs: (_parse, req) => req.labels?.().some((l) => l.includes('magic')) ?? false,
      load: async () => {
        loads++;
        return {
          id: 'magic',
          postLayout: (l) =>
            l.kind === 'graph' ? { ...l, layout: { ...l.layout, width: l.layout.width + 50 } } : l,
        };
      },
    };

    const m = createMermaid();
    await m.registerExternalDiagrams([lazy]);
    await m.preload({ types: ['flowchart'] });

    // Plain flowchart succeeds synchronously without loading the extension.
    expect(() => m.renderSync(FLOW)).not.toThrow();
    expect(loads).toBe(0);

    // Needed diagram throws NotLoadedError naming the extension.
    let err: unknown;
    try {
      m.renderSync(FLOW_MARKED);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(NotLoadedError);
    expect((err as NotLoadedError).code).toBe('NOT_LOADED');
    expect((err as NotLoadedError).missing).toEqual([{ kind: 'extension', name: 'magic' }]);
    expect((err as NotLoadedError).message).toContain('extension "magic"');

    // Placeholders mode warns instead of throwing.
    const ph = m.renderSync(FLOW_MARKED, { placeholders: true });
    expect(ph.warnings.map((w) => w.code)).toEqual(['PLACEHOLDER']);
    expect(loads).toBe(0);

    // prepare() loads it so renderSync() succeeds.
    await m.prepare(FLOW_MARKED);
    expect(loads).toBe(1);
    const plainWidth = m.renderSync(FLOW).width;
    expect(m.renderSync(FLOW_MARKED).width).toBeGreaterThan(plainWidth);

    // preload({ extensions }) also loads a lazy extension on a fresh instance.
    let preloadLoads = 0;
    const m2 = createMermaid();
    await m2.registerExternalDiagrams([
      {
        ...lazy,
        load: async () => {
          preloadLoads++;
          return lazy.load();
        },
      },
    ]);
    await m2.preload({ types: ['flowchart'], extensions: ['magic'] });
    expect(preloadLoads).toBe(1);
    expect(() => m2.renderSync(FLOW_MARKED)).not.toThrow();
  });

  it('keeps leanParse diagrams free of data-ast before and after a postParse lazy extension loads', async () => {
    const astSeen: string[] = [];
    let loads = 0;
    const lazy: LazyExtension = {
      id: 'ast-reader',
      needs: (parse) => Boolean((parse.model as { hit?: boolean }).hit),
      load: async () => {
        loads++;
        return {
          id: 'ast-reader',
          postParse(ast) {
            astSeen.push(ast.id);
            return ast;
          },
          afterMount() {},
        };
      },
    };

    const m = createMermaid();
    await m.registerExternalDiagrams([leanStub(), lazy]);

    // Before loading: plain lean diagram has no data-ast and does not load body.
    const before = await m.render('x', 'leanstub plain');
    expect(before.svg).not.toContain('data-ast');
    expect(before.bindFunctions).toBeUndefined();
    expect(loads).toBe(0);

    // Needed diagram: loads body, gets full AST, emits data-ast, sets bindFunctions.
    const hit = await m.render('x', 'leanstub hit');
    expect(loads).toBe(1);
    expect(astSeen).toEqual(['doc']);
    expect(hit.svg).toContain('data-ast="n:A"');
    expect(hit.bindFunctions).toBeTypeOf('function');

    // After loading: plain lean diagram STILL has no data-ast and no bindFunctions.
    const after = await m.render('x', 'leanstub plain');
    expect(after.svg).toBe(before.svg);
    expect(after.svg).not.toContain('data-ast');
    expect(after.bindFunctions).toBeUndefined();
    expect(astSeen).toEqual(['doc']);
  });

  it('loads resources declared by a newly loaded lazy extension within the same prepare()', async () => {
    const loadedImages = new Set<string>();
    const lazy: LazyExtension = {
      id: 'with-resources',
      needs: (_parse, req) => req.format === 'svg' && (req.labels?.().length ?? 0) > 0,
      load: async () => ({
        id: 'with-resources',
        resources: {
          provides: [{ kind: 'image', name: '*' }],
          missing: () =>
            loadedImages.has('https://example.test/a.png')
              ? []
              : [{ kind: 'image', name: 'https://example.test/a.png' }],
          load: async (r) => void loadedImages.add(r.name),
        },
      }),
    };

    const m = createMermaid();
    await m.registerExternalDiagrams([lazy]);
    await m.prepare(FLOW);
    expect([...loadedImages]).toEqual(['https://example.test/a.png']);
    expect(() => m.renderSync(FLOW)).not.toThrow();
  });

  it('registers config fragment and claims eagerly and keeps loader fragment overrides after load', async () => {
    const loaderFragment: ConfigFragment = {
      id: 'custom-cfg',
      keys: { customCfg: { on: 0 } },
      defaults: { customCfg: { on: false } },
      secure: ['customCfg'],
    };
    const bodyFragment: ConfigFragment = {
      id: 'custom-cfg',
      keys: { customCfg: { on: 0 } },
      defaults: { customCfg: { on: true } },
    };
    let loads = 0;
    const lazy: LazyExtension = {
      id: 'custom-cfg',
      config: loaderFragment,
      claims: ['callbacks'],
      needs: (_parse, req) =>
        (req.config as { customCfg?: { on?: unknown } }).customCfg?.on === true,
      load: async () => {
        loads++;
        return { id: 'custom-cfg', config: bodyFragment };
      },
    };

    const m = createMermaid();
    await m.registerExternalDiagrams([lazy]);

    // Front matter cannot override secure key; body stays unloaded.
    const fromText = await m.render('x', '---\nconfig:\n  customCfg:\n    on: true\n---\n' + FLOW);
    expect(fromText.warnings.map((w) => w.code)).toContain('CONFIG_SECURE_KEY');
    expect(loads).toBe(0);

    // Claims suppress CALLBACK_IGNORED even while unloaded.
    const withClick = await m.render('x', `${FLOW}  click A callback\n`);
    expect(withClick.warnings.map((w) => w.code)).not.toContain('CALLBACK_IGNORED');
    expect(loads).toBe(0);

    // Integrator enables it -> loads body.
    m.initialize({ customCfg: { on: true } } as never);
    await m.render('x', FLOW);
    expect(loads).toBe(1);

    // Subsequent initialize({ theme: 'dark' }) keeps loaderFragment's default (on: false), not bodyFragment's (on: true)!
    m.initialize({ theme: 'dark' });
    const prepared = await m.prepare(FLOW);
    expect((prepared.config as { customCfg?: { on?: unknown } }).customCfg?.on).toBe(false);
  });

  it('isolates loaded state per createMermaid() instance and retries after a failed load', async () => {
    let attempts = 0;
    const make = (): LazyExtension => ({
      id: 'flaky',
      needs: () => true,
      load: async () => {
        attempts++;
        if (attempts === 1) throw new Error('network down');
        return { id: 'flaky' };
      },
    });

    const a = createMermaid();
    const b = createMermaid();
    await a.registerExternalDiagrams([make()]);
    await b.registerExternalDiagrams([make()]);
    await b.preload({ types: ['flowchart'] });

    // First attempt on `a` fails with INTERNAL naming the extension.
    const err = await a.render('x', FLOW).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MermaidError);
    expect((err as MermaidError).code).toBe('INTERNAL');
    expect((err as MermaidError).message).toContain('Extension "flaky"');

    // Retry on `a` succeeds.
    await a.render('x', FLOW);
    expect(attempts).toBe(2);

    // Instance `b` is still unloaded.
    expect(() => b.renderSync(FLOW)).toThrow('Not loaded: extension "flaky"');
  });

  it('rejects a lazy extension whose loaded body has a mismatched id', async () => {
    const m = createMermaid();
    await m.registerExternalDiagrams([
      {
        id: 'expected-id',
        needs: () => true,
        load: async () => ({ id: 'other-id' }),
      },
    ]);
    await expect(m.render('x', FLOW)).rejects.toThrow(/expected-id.*other-id/);
  });

  it('rejects malformed lazy extensions before storing so the registry is not poisoned', async () => {
    const m = createMermaid();
    await expect(
      m.registerExternalDiagrams([
        { id: 'no-needs', load: async () => ({ id: 'no-needs' }) } as never,
      ])
    ).rejects.toThrow(/needs must be a function/);
    await expect(
      m.registerExternalDiagrams([{ id: 'no-load', needs: () => true } as never])
    ).rejects.toThrow(/load must be a function/);
    // Subsequent valid registration and render succeed cleanly.
    const res = await m.render('x', FLOW);
    expect(res.svg).toContain('<svg');
  });

  it('does not leave an unhandled rejection when needs() throws while a layout loader rejects', async () => {
    const m = createMermaid();
    m.registerLayoutLoaders([
      {
        name: 'broken-layout',
        loader: () => Promise.reject(new Error('layout load failed')),
      },
    ]);
    await m.registerExternalDiagrams([
      {
        id: 'bad-needs',
        needs: () => {
          throw new Error('predicate boom');
        },
        load: async () => ({ id: 'bad-needs' }),
      },
    ]);
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => void unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    try {
      await expect(
        m.prepare(`---\nconfig:\n  layout: broken-layout\n---\n${FLOW}`)
      ).rejects.toThrow(/bad-needs.*predicate boom/);
      await new Promise((r) => setTimeout(r, 10));
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  it('preloads math resources provided by a lazy extension without activating its hooks on plain renders', async () => {
    let engineLoaded = false;
    let hookCalls = 0;
    const makeLazyMath = (): LazyExtension => ({
      id: 'lazy-math',
      needs: (_parse, req) => req.labels?.().some((l) => l.includes('$$')) ?? false,
      load: async () => ({
        id: 'lazy-math',
        postRender(tree) {
          hookCalls++;
          return tree;
        },
        inline: [
          {
            open: '$$',
            close: '$$',
            box: () =>
              engineLoaded
                ? {
                    width: 20,
                    height: 16,
                    baseline: 12,
                    node: { tag: 'rect', attrs: { width: 20, height: 16 } },
                  }
                : undefined,
          },
        ],
        resources: {
          provides: [{ kind: 'math', name: 'tex' }],
          missing: (_parse, req) =>
            !engineLoaded && (req.labels?.().some((l) => l.includes('$$')) ?? false)
              ? [{ kind: 'math', name: 'tex' }]
              : [],
          load: async () => {
            engineLoaded = true;
          },
        },
      }),
    });

    const mathSrc = 'flowchart LR\n  A["$$x^2$$"] --> B\n';
    const m = createMermaid();
    await m.registerExternalDiagrams([makeLazyMath()]);
    await m.preload({ types: ['flowchart'], extensions: ['lazy-math'], math: true });
    expect(engineLoaded).toBe(true);
    // Plain render does not activate the lazy extension's hooks.
    expect(() => m.renderSync(FLOW)).not.toThrow();
    expect(hookCalls).toBe(0);
    // Math render succeeds synchronously with the preloaded engine.
    expect(m.renderSync(mathSrc).warnings).toEqual([]);
    expect(hookCalls).toBe(1);

    // Subsequent preload({ math: true }) also finds an already-loaded lazy math extension.
    engineLoaded = false;
    const m2 = createMermaid();
    await m2.registerExternalDiagrams([makeLazyMath()]);
    await m2.preload({ types: ['flowchart'], extensions: ['lazy-math'] });
    expect(engineLoaded).toBe(false);
    await m2.preload({ math: true });
    expect(engineLoaded).toBe(true);
    expect(m2.renderSync(mathSrc).warnings).toEqual([]);
  });
});
