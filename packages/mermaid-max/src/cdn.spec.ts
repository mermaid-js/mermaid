/**
 * The max CDN entry (`packages/mermaid-max/src/cdn.ts`; D909, D910, D912, D163, D167):
 * sets `globalThis.mermaid`, connects `globalThis.mermaidPlugins`, defaults `startOnLoad` to
 * `true`, and wires `initialize({ cdnBase })` without modifying plain `mermaid`.
 */
import { describe, expect, it, vi } from 'vitest';
import { cdnUrl } from '@mermaid-js/mermaid-base/internal';

const FLOW = 'flowchart LR\n  A --> B';

describe('mermaid-max CDN entry (D909, D910, D912)', () => {
  it('sets globalThis.mermaid, connects the plugin queue, and enables startOnLoad by default', async () => {
    const g = globalThis as {
      window?: unknown;
      document?: unknown;
      mermaid?: unknown;
      mermaidPlugins?: unknown[];
    };
    const prevMermaid = g.mermaid;
    const prevPlugins = g.mermaidPlugins;
    delete g.mermaid;
    delete g.mermaidPlugins;
    const added: { type: string; fn: () => void }[] = [];
    const removed: { type: string; fn: () => void }[] = [];
    const queries: string[] = [];
    g.document = { readyState: 'loading', querySelectorAll: (q: string) => (queries.push(q), []) };
    g.window = {
      addEventListener: (type: string, fn: () => void) => void added.push({ type, fn }),
      removeEventListener: (type: string, fn: () => void) => void removed.push({ type, fn }),
    };
    try {
      vi.resetModules();
      const cdn = await import('./cdn.ts');
      expect(g.mermaid).toBe(cdn.default);
      expect(Array.isArray(g.mermaidPlugins)).toBe(true);
      expect(cdn.default.startOnLoad).toBe(true);
      expect(added).toHaveLength(1);
      expect(added[0]!.type).toBe('load');

      // Calling initialize({ theme }) without startOnLoad keeps CDN auto-rendering on.
      cdn.initialize({ theme: 'dark' });
      expect(cdn.default.startOnLoad).toBe(true);
      expect(removed).toEqual([]);
      added[0]!.fn();
      expect(queries).toEqual(['.mermaid']);

      // Explicit startOnLoad: false disables it and removes the load listener.
      cdn.initialize({ startOnLoad: false });
      expect(cdn.default.startOnLoad).toBe(false);
      expect(removed).toEqual(added);
      cdn.contentLoaded();
      expect(queries).toEqual(['.mermaid']);

      // Max features work on the default CDN instance without registration.
      const hand = await cdn.default.render('h', `---\nconfig:\n  look: handDrawn\n---\n${FLOW}`);
      expect(hand.warnings).toEqual([]);
      expect(hand.svg).toContain('<svg');
    } finally {
      delete g.window;
      delete g.document;
      g.mermaid = prevMermaid;
      g.mermaidPlugins = prevPlugins;
    }
  });

  it('wires initialize({ cdnBase }) on default and createMermaid() instances', async () => {
    const g = globalThis as { mermaid?: unknown; mermaidPlugins?: unknown };
    const prevMermaid = g.mermaid;
    const prevPlugins = g.mermaidPlugins;
    delete g.mermaid;
    delete g.mermaidPlugins;
    const here = new URL('./', import.meta.url).href;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      vi.resetModules();
      const cdn = await import('./cdn.ts');
      const base = await import('@mermaid-js/mermaid-base/internal');
      expect(base.cdnUrl('chunks/x.mjs')).toBe(`${here}chunks/x.mjs`);

      cdn.initialize({ cdnBase: 'https://cdn.example/mermaid-max/dist?v=1#top' });
      expect(base.cdnUrl('chunks/x.mjs')).toBe('https://cdn.example/mermaid-max/dist/chunks/x.mjs');

      const api = cdn.createMermaid();
      api.initialize({ cdnBase: undefined });
      expect(base.cdnUrl('chunks/x.mjs')).toBe(`${here}chunks/x.mjs`);

      // Invalid cdnBase warns and leaves base unchanged.
      expect(() => cdn.initialize({ cdnBase: 42 as never })).not.toThrow();
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/cdnBase ignored/));
      expect(base.cdnUrl('chunks/x.mjs')).toBe(`${here}chunks/x.mjs`);
      // Make sure top-level import is exercised for typecheck sanity.
      expect(typeof cdnUrl).toBe('function');
    } finally {
      warn.mockRestore();
      g.mermaid = prevMermaid;
      g.mermaidPlugins = prevPlugins;
    }
  });

  it('a second copy leaves globalThis.mermaid, the queue and startOnLoad to the first', async () => {
    const g = globalThis as { window?: unknown; mermaid?: unknown; mermaidPlugins?: unknown };
    const prevMermaid = g.mermaid;
    const prevPlugins = g.mermaidPlugins;
    delete g.mermaid;
    delete g.mermaidPlugins;
    const added: unknown[] = [];
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      vi.resetModules();
      const first = await import('./cdn.ts');
      g.window = {
        addEventListener: (_t: string, fn: unknown) => void added.push(fn),
        removeEventListener: () => undefined,
      };
      vi.resetModules();
      const second = await import('./cdn.ts');
      expect(second.default).not.toBe(first.default);
      expect(g.mermaid).toBe(first.default);
      expect(second.default.startOnLoad).toBe(false);
      expect(added).toEqual([]);
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/two copies of mermaid/));
    } finally {
      warn.mockRestore();
      delete g.window;
      g.mermaid = prevMermaid;
      g.mermaidPlugins = prevPlugins;
    }
  });
});
