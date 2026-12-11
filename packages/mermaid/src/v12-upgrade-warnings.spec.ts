/**
 * Spec #1704 (Decision 15) / mermaid-js/mermaid-v13#1719:
 * Plain `mermaid` warns once per render when a diagram uses HTML-only labels (or `<img>` while
 * `imageLabels: false`), `$$…$$` math, or icons without the corresponding plugin. Each warning
 * names what is missing, `@mermaid-js/mermaid-max`, and the migration guide, goes through
 * diagnostics (`RenderResult.warnings`, R-ERR-4), and is surfaced to the console by `run()`.
 */
import { describe, expect, it, vi } from 'vitest';
import { createDomAdapter } from '@mermaid-js/mermaid-base/internal';
import { createMermaid, type ExtensionPlugin, type Warning } from './index.ts';

const byCode = (warnings: readonly Warning[], code: string): Warning[] =>
  warnings.filter((w) => w.code === code);

const mockMath: ExtensionPlugin = {
  id: 'mock-math',
  inline: [
    {
      open: '$$',
      close: '$$',
      box: () => ({
        width: 20,
        height: 16,
        baseline: 12,
        node: { tag: 'rect', attrs: { width: 20, height: 16 } },
      }),
    },
  ],
};

const mockIcons: ExtensionPlugin = {
  id: 'mock-icons',
  claims: ['icons'],
  inline: [
    {
      // cspell:disable-next-line
      pattern: /(fa[bdklrs]?):fa-([\w-]+)/,
      box: () => ({
        width: 14,
        height: 14,
        baseline: 12,
        node: { tag: 'rect', attrs: { width: 14, height: 14 } },
      }),
    },
  ],
  glyphs: {
    glyph: () => ({
      tag: 'g',
      children: [{ tag: 'rect', attrs: { width: 16, height: 16 } }],
    }),
  },
};

const mockHtmlLabels: ExtensionPlugin = {
  id: 'mock-html-labels',
  label: {
    box: () => ({
      width: 60,
      height: 20,
      baseline: 14,
      node: { tag: 'rect', attrs: { width: 60, height: 20 } },
    }),
  },
};

describe('v12 upgrade warnings (#1719)', () => {
  it('warns once per render for HTML-only labels and stays silent with an HTML labels plugin', async () => {
    const src = 'flowchart LR\n  A["<span style=\'color:red\'>One</span>"] --> B["<div>Two</div>"]';
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const m = createMermaid();
      const r = await m.render('html-1', src);
      const htmlWarnings = byCode(r.warnings, 'HTML_NOT_RENDERED');
      expect(htmlWarnings).toHaveLength(1);
      expect(htmlWarnings[0]?.message).toContain('@mermaid-js/mermaid-max');
      expect(htmlWarnings[0]?.message).toMatch(/migration guide/i);
      expect(htmlWarnings[0]?.message).toContain('imageLabels: true');
      expect(byCode(m.renderSync(src).warnings, 'HTML_NOT_RENDERED')).toHaveLength(1);
      // Pure render API never calls console.warn (R-ERR-4).
      expect(warnSpy).not.toHaveBeenCalled();

      const withPlugin = createMermaid();
      await withPlugin.registerExternalDiagrams([mockHtmlLabels]);
      const ok = await withPlugin.render('html-2', src);
      expect(byCode(ok.warnings, 'HTML_NOT_RENDERED')).toEqual([]);

      // Lazy HTML labels extension (even when disabled via needs() => false) matches eager
      // htmlLabels by claiming 'html-labels' and emitting zero HTML_NOT_RENDERED warnings.
      const withLazyClaim = createMermaid();
      await withLazyClaim.registerExternalDiagrams([
        {
          id: 'lazy-html-labels',
          claims: ['html-labels'],
          needs: () => false,
          load: async () => mockHtmlLabels,
        },
      ]);
      const lazyRes = await withLazyClaim.render('html-3', src);
      expect(byCode(lazyRes.warnings, 'HTML_NOT_RENDERED')).toEqual([]);
      expect(lazyRes.svg).toBe(r.svg);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('warns once for <img> when imageLabels is false, and stays silent with imageLabels: true or HTML plugin', async () => {
    const src =
      'flowchart LR\n  A[<img src="https://example.com/a.png" width="20" />] --> B[<img src="https://example.com/b.png" />]';
    const plain = await createMermaid().render('img-1', src);
    const warnings = byCode(plain.warnings, 'HTML_NOT_RENDERED');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.message).toContain('imageLabels: true');
    expect(warnings[0]?.message).toContain('@mermaid-js/mermaid-max');
    expect(warnings[0]?.message).toMatch(/migration guide/i);

    const imgOn = createMermaid();
    imgOn.initialize({ imageLabels: true });
    expect(byCode((await imgOn.render('img-2', src)).warnings, 'HTML_NOT_RENDERED')).toEqual([]);

    const withPlugin = createMermaid();
    await withPlugin.registerExternalDiagrams([mockHtmlLabels]);
    expect(byCode((await withPlugin.render('img-3', src)).warnings, 'HTML_NOT_RENDERED')).toEqual(
      []
    );
  });

  it('warns once per render for $$…$$ math and stays silent with a math plugin', async () => {
    const src = 'flowchart LR\n  A["$$x^2$$"] --> B["$$y^2$$"]';
    const plain = await createMermaid().render('math-1', src);
    const warnings = byCode(plain.warnings, 'MATH_NOT_RENDERED');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.message).toContain('@mermaid-js/mermaid-max');
    expect(warnings[0]?.message).toMatch(/migration guide/i);

    const withPlugin = createMermaid();
    await withPlugin.registerExternalDiagrams([mockMath]);
    expect(byCode((await withPlugin.render('math-2', src)).warnings, 'MATH_NOT_RENDERED')).toEqual(
      []
    );
  });

  it('warns once per render for label and glyph icons and stays silent with an icons plugin', async () => {
    const labelSrc = 'flowchart LR\n  A["fa:fa-car Car"] --> B["fab:fa-github Repo"]';
    const plainLabel = await createMermaid().render('icon-1', labelSrc);
    const labelWarnings = byCode(plainLabel.warnings, 'ICON_NOT_RENDERED');
    expect(labelWarnings).toHaveLength(1);
    expect(labelWarnings[0]?.message).toContain('@mermaid-js/mermaid-max');
    expect(labelWarnings[0]?.message).toMatch(/migration guide/i);

    const mindmapSrc =
      'mindmap\n  root\n    ::icon(fa fa-book)\n    child\n      ::icon(fa fa-car)';
    const plainGlyph = await createMermaid().render('icon-2', mindmapSrc);
    const glyphWarnings = byCode(plainGlyph.warnings, 'ICON_NOT_RENDERED');
    expect(glyphWarnings).toHaveLength(1);
    expect(glyphWarnings[0]?.message).toContain('@mermaid-js/mermaid-max');
    expect(glyphWarnings[0]?.message).toMatch(/migration guide/i);

    const withPlugin = createMermaid();
    await withPlugin.registerExternalDiagrams([mockIcons]);
    expect(
      byCode((await withPlugin.render('icon-3', labelSrc)).warnings, 'ICON_NOT_RENDERED')
    ).toEqual([]);
    expect(
      byCode((await withPlugin.render('icon-4', mindmapSrc)).warnings, 'ICON_NOT_RENDERED')
    ).toEqual([]);
  });

  it('does not append the mermaid-max upgrade hint when the icons or math plugin is already registered', async () => {
    const failingIcons: ExtensionPlugin = {
      id: 'failing-icons',
      claims: ['icons'],
      inline: [
        {
          // cspell:disable-next-line
          pattern: /(fa[bdklrs]?):fa-([\w-]+)/,
          box: (_src, req) => {
            req.warn({ code: 'ICON_NOT_RENDERED', message: 'Missing pack "fa".' });
            return undefined;
          },
        },
      ],
    };
    const m = createMermaid();
    await m.registerExternalDiagrams([failingIcons]);
    const r = await m.render('icon-pack', 'flowchart LR\n  A["fa:fa-car"]');
    expect(byCode(r.warnings, 'ICON_NOT_RENDERED')).toEqual([
      { code: 'ICON_NOT_RENDERED', message: 'Missing pack "fa".' },
    ]);
  });

  it('does not false-positive on normal diagrams, supported tags, or generic type parameters', async () => {
    const cases = [
      'flowchart LR\n  A["<b>Bold</b><br><a href=\'https://mermaid.js.org\'>Docs</a>"] --> B["a < b > c"]',
      'classDiagram\n  class Box {\n    +List~String~ items\n    +Map~Style, Script~ styles\n  }',
    ];
    const m = createMermaid();
    for (const src of cases) {
      const r = await m.render('clean', src);
      expect(r.warnings).toEqual([]);
    }
  });

  it('logs upgrade warnings to console.warn in dom.run() without altering the rendered SVG', async () => {
    const m = createMermaid();
    const adapter = createDomAdapter({
      prepare: (t, o) => m.prepare(t, o),
      renderSync: (t, o) => m.renderSync(t, o),
      siteConfig: () => ({}),
      onParseError: () => undefined,
    });
    const fakeEl = (src: string) => {
      const attrs = new Map<string, string>();
      return {
        innerHTML: src,
        getAttribute: (k: string) => attrs.get(k) ?? null,
        setAttribute: (k: string, v: string) => void attrs.set(k, v),
        closest: () => null,
      } as unknown as HTMLElement;
    };
    // Provide minimal document.createElement for entityDecode in Node.
    const prevDoc = globalThis.document;
    globalThis.document = {
      createElement: () => {
        let html = '';
        return {
          set innerHTML(v: string) {
            html = v;
          },
          get textContent() {
            return html;
          },
        };
      },
    } as unknown as Document;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const el = fakeEl('flowchart LR\n  A["<span>Hi</span> $$x$$ fa:fa-car"]');
      await adapter.run({ nodes: [el] });
      expect(el.innerHTML).toContain('<svg');
      expect(el.innerHTML).not.toContain('@mermaid-js/mermaid-max');
      expect(warnSpy).toHaveBeenCalledTimes(3);
      const logged = warnSpy.mock.calls.map((c) => String(c[0]));
      expect(logged.some((s) => s.includes('HTML') && s.includes('@mermaid-js/mermaid-max'))).toBe(
        true
      );
      expect(logged.some((s) => s.includes('Math') && s.includes('@mermaid-js/mermaid-max'))).toBe(
        true
      );
      expect(logged.some((s) => s.includes('Icons') && s.includes('@mermaid-js/mermaid-max'))).toBe(
        true
      );

      warnSpy.mockClear();
      const plainEl = fakeEl('flowchart LR\n  A[Plain] --> B[Diagram]');
      await adapter.run({ nodes: [plainEl] });
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
      globalThis.document = prevDoc;
    }
  });
});
