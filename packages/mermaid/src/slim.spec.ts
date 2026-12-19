import { flowchart } from '@mermaid-js/diagram-flowchart';
import { ascii } from '@mermaid-js/diagram-flowchart/ascii';
import * as baseExports from '@mermaid-js/mermaid-base';
import { beforeEach, describe, expect, it } from 'vitest';
import * as fullExports from './index.ts';
import { createMermaid as createFull } from './index.ts';
import * as slimExports from './slim.ts';
import { createMermaid, MermaidError, type DiagramPlugin } from './slim.ts';

const FLOW = 'flowchart LR\n  A[Start] --> B(End)\n';

async function rejection(p: Promise<unknown>): Promise<MermaidError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(MermaidError);
    return e as MermaidError;
  }
  throw new Error('expected a rejection');
}

describe('mermaid/slim (D925)', () => {
  it('exports the exact same public API keys as mermaid and @mermaid-js/mermaid-base', () => {
    const fullKeys = Object.keys(fullExports).sort();
    expect(Object.keys(slimExports).sort()).toEqual(fullKeys);
    expect(Object.keys(baseExports).sort()).toEqual(fullKeys);
    expect(Object.keys(slimExports.default).sort()).toEqual(
      Object.keys(fullExports.default).sort()
    );
    expect(Object.keys(baseExports.default).sort()).toEqual(
      Object.keys(fullExports.default).sort()
    );
  });

  it('renders a diagram registered via registerPlugins, byte for byte as mermaid does', async () => {
    const m = createMermaid();
    await m.registerPlugins([flowchart]);
    expect((await m.render('s', FLOW)).svg).toBe((await createFull().render('s', FLOW)).svg);
  });

  it('draws flowchart swimlane bodies in mermaid/slim without SWIMLANE_LANES_NOT_DRAWN', async () => {
    const src =
      '---\nconfig:\n  layout: swimlane\n---\nflowchart LR\n  subgraph LaneA\n    A --> B\n  end\n';
    const m = createMermaid();
    await m.registerPlugins([flowchart]);
    const slimRes = await m.render('sl', src);
    const fullRes = await createFull().render('sl', src);
    expect(slimRes.warnings).toEqual([]);
    expect(slimRes.svg).toBe(fullRes.svg);
  });

  it('rejects a first-party type that was not registered with UNSUPPORTED_DIAGRAM', async () => {
    const e = await rejection(createMermaid().render('s', FLOW));
    expect(e.code).toBe('UNSUPPORTED_DIAGRAM');
    expect(e.message).toContain('"flowchart-v2"');
  });

  it('still detects every v12 type, in v12 order', () => {
    const m = createMermaid();
    expect(m.detectType('flowchart-elk TD\n  A')).toBe('flowchart-elk');
    expect(m.detectType('sequenceDiagram\n  A->>B: hi')).toBe('sequence');
  });

  it('draws text only when the ascii hook is passed with the plugin', async () => {
    const svgOnly = createMermaid();
    await svgOnly.registerPlugins([flowchart]);
    expect(svgOnly.supportsFormat('flowchart-v2', 'ascii')).toBe(false);

    const withText = createMermaid();
    await withText.registerPlugins([{ ...flowchart, ascii } as DiagramPlugin<unknown, unknown>]);
    expect(withText.supportsFormat('flowchart-v2', 'ascii')).toBe(true);
    const r = await withText.render('t', FLOW, { format: 'ascii' });
    expect(r.text).toBe((await createFull().render('t', FLOW, { format: 'ascii' })).text);
  });

  describe('lazy first-party loaders (D925)', () => {
    const PIE = 'pie\n  "a": 1\n  "b": 2\n';
    const calls: string[] = [];
    const recorded = (id: string, load: () => Promise<unknown>) => () => {
      calls.push(id);
      return load();
    };
    const flowLoader = recorded('flowchart', () => import('@mermaid-js/diagram-flowchart'));
    const pieLoader = recorded('pie', () => import('@mermaid-js/diagram-pie'));
    const seqLoader = recorded('sequence', () => import('@mermaid-js/diagram-sequence'));
    beforeEach(() => void (calls.length = 0));

    it('loads nothing at registerPlugins, nor for a type that is detected but not rendered', async () => {
      const m = createMermaid();
      await m.registerPlugins([
        { id: 'flowchart', loader: flowLoader },
        { id: 'pie', loader: pieLoader },
      ]);
      expect(calls).toEqual([]);
      expect(m.detectType('pie\n  "a": 1')).toBe('pie');
      expect(m.detectType(FLOW)).toBe('flowchart-v2');
      expect(calls).toEqual([]);
    });

    it('loads only the module of the type rendered, once, byte for byte as mermaid', async () => {
      const m = createMermaid();
      await m.registerPlugins([
        { id: 'flowchart', loader: flowLoader },
        { id: 'pie', loader: pieLoader },
      ]);
      const full = createFull();
      expect((await m.render('s', FLOW)).svg).toBe((await full.render('s', FLOW)).svg);
      expect((await m.render('s2', FLOW)).svg).toBe((await full.render('s2', FLOW)).svg);
      expect(calls).toEqual(['flowchart']);
      expect((await m.render('p', PIE)).svg).toBe((await full.render('p', PIE)).svg);
      expect(calls).toEqual(['flowchart', 'pie']);
    });

    it('rejects a type left out with UNSUPPORTED_DIAGRAM and loads nothing for it', async () => {
      const m = createMermaid();
      await m.registerPlugins([{ id: 'pie', loader: pieLoader }]);
      const e = await rejection(m.render('s', FLOW));
      expect(e.code).toBe('UNSUPPORTED_DIAGRAM');
      expect(calls).toEqual([]);
    });

    it('mixes eager plugin objects and lazy loaders', async () => {
      const m = createMermaid();
      await m.registerPlugins([flowchart, { id: 'sequence', loader: seqLoader }]);
      const full = createFull();
      const seq = 'sequenceDiagram\n  A->>B: hi\n';
      expect((await m.render('a', FLOW)).svg).toBe((await full.render('a', FLOW)).svg);
      expect((await m.render('b', seq)).svg).toBe((await full.render('b', seq)).svg);
      expect(calls).toEqual(['sequence']);
    });

    it('draws text when a separate lazy ascii loader is passed, loading it only on text renders', async () => {
      const asciiLoader = recorded(
        'flowchart/ascii',
        () => import('@mermaid-js/diagram-flowchart/ascii')
      );
      const m = createMermaid();
      await m.registerPlugins([{ id: 'flowchart', loader: flowLoader, ascii: asciiLoader }]);
      expect(m.supportsFormat('flowchart-v2', 'ascii')).toBe(true);
      expect(calls).toEqual([]);

      expect((await m.render('s', FLOW)).svg).toBe((await createFull().render('s', FLOW)).svg);
      expect(calls).toEqual(['flowchart']);

      const r = await m.render('t', FLOW, { format: 'ascii' });
      expect(r.text).toBe((await createFull().render('t', FLOW, { format: 'ascii' })).text);
      expect(calls).toEqual(['flowchart', 'flowchart/ascii']);
    });

    it('draws text when the loaded module has an ascii hook', async () => {
      const withHook = recorded('flowchart', async () => ({
        ...(await import('@mermaid-js/diagram-flowchart')),
        ascii,
      }));
      const m = createMermaid();
      await m.registerPlugins([{ id: 'flowchart', loader: withHook }]);
      // Before the load the manifest's formats answer, and nothing has loaded.
      expect(m.supportsFormat('flowchart-v2', 'ascii')).toBe(true);
      expect(calls).toEqual([]);
      const r = await m.render('t', FLOW, { format: 'ascii' });
      expect(r.text).toBe((await createFull().render('t', FLOW, { format: 'ascii' })).text);
      expect(m.supportsFormat('flowchart-v2', 'ascii')).toBe(true);
    });

    it('rejects text output when the loaded module has no ascii hook', async () => {
      const m = createMermaid();
      await m.registerPlugins([{ id: 'flowchart', loader: flowLoader }]);
      const e = await rejection(m.render('t', FLOW, { format: 'ascii' }));
      expect(e.code).toBe('UNSUPPORTED_FORMAT');
      expect(m.supportsFormat('flowchart-v2', 'ascii')).toBe(false);
      expect((await m.render('s', FLOW)).svg).toContain('<svg');
    });

    it('reports a rejecting loader on render, and retries it', async () => {
      let fail = true;
      const m = createMermaid();
      await m.registerPlugins([
        {
          id: 'flowchart',
          loader: () =>
            fail ? Promise.reject(new Error('chunk 404')) : import('@mermaid-js/diagram-flowchart'),
        },
      ]);
      const e = await rejection(m.render('s', FLOW));
      expect(e.message).toContain('chunk 404');
      fail = false;
      expect((await m.render('s', FLOW)).svg).toContain('<svg');
    });

    it('reports a module that is not the plugin for its id on render', async () => {
      const wrong = createMermaid();
      await wrong.registerPlugins([
        { id: 'flowchart', loader: () => import('@mermaid-js/diagram-pie') },
      ]);
      const e = await rejection(wrong.render('s', FLOW));
      expect(e.message).toContain('did not resolve to the "flowchart" diagram plugin');

      const empty = createMermaid();
      await empty.registerPlugins([{ id: 'flowchart', loader: () => Promise.resolve(undefined) }]);
      expect((await rejection(empty.render('s', FLOW))).message).toContain('"flowchart"');
    });

    it('calls a loader once for all the types of its id, and retries a failure once', async () => {
      let fail = true;
      let n = 0;
      const m = createMermaid();
      await m.registerPlugins([
        {
          id: 'flowchart',
          loader: () => {
            n++;
            return fail
              ? Promise.reject(new Error('chunk 404'))
              : import('@mermaid-js/diagram-flowchart');
          },
        },
      ]);
      await rejection(m.render('a', 'graph TD\n  A --> B\n'));
      expect(n).toBe(1);
      fail = false;
      const [x, y] = await Promise.all([
        m.render('b', 'graph TD\n  A --> B\n'),
        m.render('c', FLOW),
      ]);
      expect(x.svg).toContain('<svg');
      expect(y.svg).toContain('<svg');
      await m.render('d', 'flowchart LR\n  X --> Y\n');
      expect(n).toBe(2);
    });

    it('rejects an invalid non-first-party detector-less loader', async () => {
      const m = createMermaid();
      await expect(
        m.registerPlugins([
          { id: 'other', loader: () => import('@mermaid-js/diagram-flowchart') } as never,
        ])
      ).rejects.toThrow(/detector must be a function/);
    });
  });

  // spec #730 T7: c4beta shares the c4 plugin, and its text output is the plugin's ascii entry.
  describe('c4beta text output through the c4 plugin', () => {
    const c4Ascii = () => import('@mermaid-js/diagram-c4/ascii').then((m) => m.ascii);
    const BETA = 'c4-beta\nperson a "A"\n';

    it('draws c4beta as text, given c4 eagerly or as a lazy loader', async () => {
      const { c4 } = await import('@mermaid-js/diagram-c4');
      const c4Text = await c4Ascii();
      const entries = [
        { ...c4, ascii: c4Text } as DiagramPlugin<unknown, unknown>,
        {
          id: 'c4' as const,
          loader: async () => ({ ...(await import('@mermaid-js/diagram-c4')), ascii: c4Text }),
        },
        {
          id: 'c4' as const,
          loader: () => import('@mermaid-js/diagram-c4'),
          ascii: () => import('@mermaid-js/diagram-c4/ascii'),
        },
      ];
      for (const c4Given of entries) {
        const m = createMermaid();
        await m.registerPlugins([c4Given]);
        expect((await m.render('b', BETA)).svg).toContain('aria-roledescription="c4beta"');
        expect(m.supportsFormat('c4beta', 'ascii')).toBe(true);
        expect(m.supportsFormat('c4', 'ascii')).toBe(true);
        await m.prepare(BETA, { format: 'ascii' });
        expect(m.renderSync(BETA, { format: 'ascii' }).text).toContain('[Person]');
        const legacy = 'C4Context\nPerson(a, "A")\n';
        await m.prepare(legacy, { format: 'ascii' });
        expect(m.renderSync(legacy, { format: 'ascii' }).text).toContain('A');
      }
    });
  });
});
