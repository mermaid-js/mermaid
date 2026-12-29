/**
 * Lazy loader for `@mermaid-js/plugin-interactions` (mermaid-js/mermaid-v13#1712, D911).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DiagramPlugin, RenderContext } from '@mermaid-js/core';
import { NO_AST_ID, type AstNode } from '@mermaid-js/core/parser-kit';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { createMermaid, NotLoadedError } from 'mermaid';
import { interactions } from './index.ts';
import { interactionsLoader } from './loader.ts';
import { mounted as mountedDom } from './testing/fake-dom.ts';

const PLAIN = 'flowchart LR\n  A[Start] --> B(End)\n';
const LINK_ONLY = 'flowchart LR\n  A[Start] --> B(End)\n  click A "https://example.com"\n';
const CLICK = 'flowchart LR\n  A[Start] --> B(End)\n  click A callback\n';
const CLASS_CB = 'classDiagram\n  class A\n  callback A "callback"\n';
const GANTT_CB = 'gantt\n  section S\n  Task :a1, 2026-01-01, 1d\n  click a1 call callback()\n';
const SEQ_PLAIN = 'sequenceDiagram\n  Alice->>Bob: Hello\n';
const SEQ_LINK =
  'sequenceDiagram\n  Alice->>Bob: Hello\n  link Alice: Docs @ https://example.com\n';
const SEQ_DETAILS = 'sequenceDiagram\n  Alice->>Bob: Hello\n  details Alice: info-el\n';
const PIE_PLAIN = 'pie\n  "A" : 1\n  "B" : 2\n';
const PIE_HOVER = '---\nconfig:\n  pie:\n    highlightSlice: hover\n---\npie\n  "A" : 1\n';
const JSON_DIAG = 'json\n  {"a": {"b": 1}}\n';

const g = globalThis as Record<string, unknown>;
afterEach(() => {
  delete g.callback;
});

function spiedLoader() {
  const spy = vi.fn(() => interactionsLoader.load());
  return { loader: { ...interactionsLoader, load: spy }, spy };
}

describe('@mermaid-js/plugin-interactions/loader (D911)', () => {
  it('stays unloaded for plain diagrams and loads on click callback with eager-identical output', async () => {
    const plain = await createMermaid().render('x', PLAIN);
    const plainLink = await createMermaid().render('x', LINK_ONLY);
    const eager = createMermaid();
    eager.initialize({ securityLevel: 'loose' });
    await eager.registerPlugins([interactions]);
    const eagerClick = await eager.render('x', CLICK);

    const { loader, spy } = spiedLoader();
    const m = createMermaid();
    m.initialize({ securityLevel: 'loose' });
    await m.registerPlugins([loader]);
    expect(spy).not.toHaveBeenCalled();

    // Plain flowchart, URL-only click, plain sequence, plain pie: body stays unloaded.
    const rPlain = await m.render('x', PLAIN);
    expect(spy).not.toHaveBeenCalled();
    expect(rPlain.svg).toBe(plain.svg);
    expect(rPlain.bindFunctions).toBeUndefined();

    const rLink = await m.render('x', LINK_ONLY);
    expect(spy).not.toHaveBeenCalled();
    expect(rLink.svg).toBe(plainLink.svg);

    await m.render('x', SEQ_PLAIN);
    await m.render('x', PIE_PLAIN);
    expect(spy).not.toHaveBeenCalled();

    // Flowchart with click callback: loads body, equals eager output, and binds callback.
    const rClick = await m.render('x', CLICK);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(rClick.svg).toBe(eagerClick.svg);
    expect(rClick.warnings).toEqual(eagerClick.warnings);
    expect(rClick.bindFunctions).toBeTypeOf('function');

    const calls: unknown[][] = [];
    g.callback = (...args: unknown[]) => calls.push(args);
    const dom = mountedDom(rClick.svg);
    rClick.bindFunctions!(dom.el);
    dom
      .groups('A')
      .find((e) => (e.getAttribute('class') ?? '').split(' ').includes('node'))!
      .click();
    expect(calls).toEqual([['A']]);

    // Plain flowchart AFTER interactive diagram: still byte-identical and no bindFunctions.
    const rPlainAfter = await m.render('x', PLAIN);
    expect(rPlainAfter.svg).toBe(plain.svg);
    expect(rPlainAfter.bindFunctions).toBeUndefined();
  });

  it('loads flowchart gestures only on host opt-in and does not change the serialized SVG', async () => {
    const { loader, spy } = spiedLoader();
    const mermaid = createMermaid();
    await mermaid.registerPlugins([loader]);
    const plain = await mermaid.render('x', PLAIN);
    await mermaid.render(
      'x',
      `---\nconfig:\n  interactions:\n    flowchartGestures: true\n---\n${PLAIN}`
    );
    expect(spy).not.toHaveBeenCalled();

    mermaid.initialize({ interactions: { flowchartGestures: true } } as never);
    await mermaid.render('x', SEQ_PLAIN);
    expect(spy).not.toHaveBeenCalled();
    const enabled = await mermaid.render('x', PLAIN);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(enabled.bindFunctions).toBeTypeOf('function');
    expect(enabled.svg).toBe(plain.svg);
  });

  it('matches eager strict-mode CALLBACK_IGNORED warning', async () => {
    const eager = createMermaid();
    await eager.registerPlugins([interactions]);
    const eagerStrict = await eager.render('x', CLICK);

    const { loader, spy } = spiedLoader();
    const m = createMermaid();
    await m.registerPlugins([loader]);
    const rStrict = await m.render('x', CLICK);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(rStrict.svg).toBe(eagerStrict.svg);
    expect(rStrict.warnings).toEqual(eagerStrict.warnings);
  });

  it('loads on class callbacks, gantt callbacks, sequence menus/details, pie hover, and json fold', async () => {
    const cases: [string, string, Record<string, unknown>?][] = [
      ['class callback', CLASS_CB, { securityLevel: 'loose' }],
      ['gantt callback', GANTT_CB, { securityLevel: 'loose' }],
      ['sequence link', SEQ_LINK, { securityLevel: 'loose' }],
      ['sequence details', SEQ_DETAILS, { securityLevel: 'loose' }],
      ['pie hover', PIE_HOVER],
      ['json fold', JSON_DIAG],
    ];
    for (const [label, src, cfg] of cases) {
      const eager = createMermaid();
      if (cfg) eager.initialize(cfg);
      await eager.registerPlugins([interactions]);
      const eagerRes = await eager.render('x', src);

      const { loader, spy } = spiedLoader();
      const m = createMermaid();
      if (cfg) m.initialize(cfg);
      await m.registerPlugins([loader]);

      const r = await m.render('x', src);
      expect(spy, label).toHaveBeenCalledTimes(1);
      expect(r.svg, label).toBe(eagerRes.svg);
      expect(r.warnings, label).toEqual(eagerRes.warnings);
      expect(r.bindFunctions, label).toBeTypeOf('function');
    }

    // JSON with interactions.foldToggle: false does not load interactions.
    const { loader, spy } = spiedLoader();
    const mOff = createMermaid();
    await mOff.registerPlugins([loader]);
    mOff.initialize({ interactions: { foldToggle: false } } as never);
    await mOff.render('x', JSON_DIAG);
    expect(spy).not.toHaveBeenCalled();
  });

  it('loads on sequence details preceded by form feed and on external diagram AST callbacks', async () => {
    // Form feed before `details` matches the sequence lexer's whitespace handling.
    const ffSeq = 'sequenceDiagram\n  Alice->>Bob: Hello\n\fdetails Alice: info-el\n';
    const { loader: seqLoader, spy: seqSpy } = spiedLoader();
    const mSeq = createMermaid();
    mSeq.initialize({ securityLevel: 'loose' });
    await mSeq.registerPlugins([seqLoader]);
    const rSeq = await mSeq.render('x', ffSeq);
    expect(seqSpy).toHaveBeenCalledTimes(1);
    expect(rSeq.bindFunctions).toBeTypeOf('function');

    // External diagram with empty model and AST-level callback still triggers interactions.
    const extDiagram: DiagramPlugin<Record<string, never>, undefined> = {
      id: 'extcb',
      layoutKind: 'custom',
      detector: (t) => t.startsWith('extcb'),
      parse: (text) => {
        const cbNode = {
          id: 'cb:1',
          type: 'Click',
          range: { start: 0, end: text.length },
          callback: { targets: ['A'], name: 'callback' },
        } as unknown as AstNode;
        const ast: AstNode = {
          id: 'doc',
          type: 'Doc',
          range: { start: 0, end: text.length },
          children: [cbNode],
        };
        return { model: {}, ast, diagnostics: [], symbols: [], statements: [] };
      },
      render: (_m, _l, ctx: RenderContext, w: SvgWriter) => {
        w.open('svg', {
          xmlns: 'http://www.w3.org/2000/svg',
          id: ctx.idPrefix,
          viewBox: [0, 0, 10, 10],
        });
        w.leaf('g', { class: 'node', 'data-id': 'A' });
        w.close();
      },
    };

    const { loader: extLoader, spy: extSpy } = spiedLoader();
    const mExt = createMermaid();
    mExt.initialize({ securityLevel: 'loose' });
    await mExt.registerPlugins([extDiagram, extLoader]);
    const rExt = await mExt.render('x', 'extcb');
    expect(extSpy).toHaveBeenCalledTimes(1);
    expect(rExt.bindFunctions).toBeTypeOf('function');

    const calls: unknown[][] = [];
    g.callback = (...args: unknown[]) => calls.push(args);
    const dom = mountedDom(rExt.svg);
    rExt.bindFunctions!(dom.el);
    dom
      .groups('A')
      .find((e) => (e.getAttribute('class') ?? '').split(' ').includes('node'))!
      .click();
    expect(calls).toEqual([['A']]);
  });

  it('does not emit spurious data-ast on a leanParse diagram rendered after an interactive diagram', async () => {
    const leanDiagram: DiagramPlugin<{ ast: string }, undefined> = {
      id: 'leanplain',
      layoutKind: 'custom',
      leanParse: true,
      detector: (t) => t.startsWith('leanplain'),
      parse: (text, ctx) => {
        if (ctx.lean)
          return { lean: true, model: { ast: ctx.astIds ? 'n:A' : NO_AST_ID }, diagnostics: [] };
        const ast: AstNode = { id: 'doc', type: 'Doc', range: { start: 0, end: text.length } };
        return { model: { ast: 'n:A' }, ast, diagnostics: [], symbols: [], statements: [] };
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

    const { loader, spy } = spiedLoader();
    const m = createMermaid();
    m.initialize({ securityLevel: 'loose' });
    await m.registerPlugins([leanDiagram, loader]);

    // Trigger loading via interactive flowchart.
    await m.render('x', CLICK);
    expect(spy).toHaveBeenCalledTimes(1);

    // Subsequent plain leanParse diagram has no spurious data-ast.
    const r = await m.render('x', 'leanplain');
    expect(r.svg).not.toContain('data-ast');
    expect(r.bindFunctions).toBeUndefined();
  });

  it('throws NOT_LOADED on renderSync until prepare() or preload() loads it', async () => {
    const eager = createMermaid();
    eager.initialize({ securityLevel: 'loose' });
    await eager.registerPlugins([interactions]);
    const eagerClick = await eager.render('x', CLICK);

    const { loader, spy } = spiedLoader();
    const m = createMermaid();
    m.initialize({ securityLevel: 'loose' });
    await m.registerPlugins([loader]);
    await m.preload({ types: ['flowchart'] });

    // Plain flowchart succeeds synchronously without loading interactions.
    expect(() => m.renderSync(PLAIN, { id: 'x' })).not.toThrow();
    expect(spy).not.toHaveBeenCalled();

    // Interactive diagram throws NotLoadedError naming extension "interactions".
    let thrown: unknown;
    try {
      m.renderSync(CLICK, { id: 'x' });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(NotLoadedError);
    expect((thrown as NotLoadedError).code).toBe('NOT_LOADED');
    expect((thrown as NotLoadedError).missing).toEqual([
      { kind: 'extension', name: 'interactions' },
    ]);

    // prepare() loads it so renderSync() succeeds.
    await m.prepare(CLICK);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(m.renderSync(CLICK, { id: 'x' }).svg).toBe(eagerClick.svg);

    // preload({ extensions: ['interactions'] }) also loads it for renderSync().
    const { loader: loader2, spy: spy2 } = spiedLoader();
    const m2 = createMermaid();
    m2.initialize({ securityLevel: 'loose' });
    await m2.registerPlugins([loader2]);
    await m2.preload({ types: ['flowchart'], extensions: ['interactions'] });
    expect(spy2).toHaveBeenCalledTimes(1);
    expect(m2.renderSync(CLICK, { id: 'x' }).svg).toBe(eagerClick.svg);
  });
});
