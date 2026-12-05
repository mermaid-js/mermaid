import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assertInert } from '@mermaid-js/core/svg';
import { createMermaid, type ExtensionPlugin } from 'mermaid';
import type { LabelSource, LoadedImage, Measured } from './dom.ts';
import { extensionWith, type Env } from './extension.ts';
import { tidyAttributes, type LinkRules } from './sanitize.ts';

/** What the stand-in environment was asked. */
interface Calls {
  measured: LabelSource[];
  links: LinkRules[];
  mounted: number;
}

/**
 * An environment without a DOM: a "document" that is only passed along, a measure that gives
 * every label 200 × 60 px and wraps its HTML as the real one does, and a mount that counts.
 */
function standIn(hasDocument = true): { env: Env; calls: Calls } {
  const document = hasDocument ? {} : undefined;
  const calls: Calls = { measured: [], links: [], mounted: 0 };
  const env: Env = {
    document: () => document as Document | undefined,
    sanitizer(_document, links) {
      calls.links.push({ linkSchemes: links.linkSchemes, securityLevel: links.securityLevel });
      return (() => undefined) as never;
    },
    measure(_document, _sanitize, label): Measured {
      calls.measured.push(label);
      const html = `<div class="${label.className}">${label.html}</div>`;
      return { width: 200, height: 60, html };
    },
    mount: () => ++calls.mounted,
  };
  return { env, calls };
}

async function api(extension: ExtensionPlugin, config: Record<string, unknown> = {}) {
  const m = createMermaid();
  m.initialize(config);
  await m.registerExternalDiagrams([extension]);
  return m;
}

const FLOW = 'flowchart LR\n  A["Alpha <b>one</b>"] -->|goes| B("`**Beta**`")';
const PLACEHOLDER = '<g class="mermaid-html-label"><rect width="200" height="60" fill="none"/>';
const count = (text: string, part: string): number => text.split(part).length - 1;

describe('the HTML labels extension', () => {
  it('gives each label a placeholder of the measured size holding its HTML as text', async () => {
    const { env, calls } = standIn();
    const r = await (await api(extensionWith(env))).render('x', FLOW);
    expect(count(r.svg, PLACEHOLDER)).toBe(3);
    expect(r.svg).toContain(
      '<desc>&lt;div class=&quot;html-label nodeLabel&quot;&gt;Alpha &lt;b&gt;one&lt;/b&gt;&lt;/div&gt;</desc>'
    );
    expect(r.svg).toContain('&lt;strong&gt;Beta&lt;/strong&gt;');
    expect(calls.measured.map((m) => m.html)).toContain('goes');
  });

  it('keeps the svg string inert: no HTML elements and no foreignObject', async () => {
    const { env } = standIn();
    const r = await (await api(extensionWith(env))).render('x', FLOW);
    assertInert(r.svg);
    expect(r.svg).not.toContain('foreignObject');
    expect(r.svg).not.toMatch(/<(div|b|strong)[ >]/);
  });

  it('measures a label once per render, with its wrap width and font', async () => {
    const { env, calls } = standIn();
    await (await api(extensionWith(env))).render('x', 'flowchart LR\n  A["Same"] --> B["Same"]');
    expect(calls.measured).toHaveLength(1);
    expect(calls.measured[0]!.maxWidth).toBeGreaterThan(0);
    expect(calls.measured[0]!.font.family).not.toBe('');
  });

  it("gives a node's and a group's label v12's nodeLabel class, an edge's edgeLabel (D699)", async () => {
    const { env, calls } = standIn();
    const text = 'flowchart LR\n  subgraph G["Group"]\n    A["Alpha"]\n  end\n  A -->|goes| B';
    await (await api(extensionWith(env))).render('x', text);
    const classOf = (html: string) => calls.measured.find((m) => m.html === html)?.className;
    expect(classOf('Alpha')).toBe('html-label nodeLabel');
    expect(classOf('Group')).toBe('html-label nodeLabel');
    expect(classOf('goes')).toBe('html-label edgeLabel');
  });

  it('gives the label of a diagram that names no role the plain class', async () => {
    const { env, calls } = standIn();
    await (await api(extensionWith(env))).render('x', 'pie\n  title Pets\n  "Dogs" : 3');
    expect(calls.measured.length).toBeGreaterThan(0);
    expect(calls.measured.every((m) => m.className === 'html-label')).toBe(true);
  });

  it('mounts through bindFunctions, with the sanitizer of the render', async () => {
    const { env, calls } = standIn();
    const r = await (await api(extensionWith(env))).render('x', FLOW);
    expect(calls.links).toHaveLength(1);
    r.bindFunctions!({} as Element);
    expect(calls.mounted).toBe(1);
  });

  it("hands the render's link rules to the sanitizer", async () => {
    const { env, calls } = standIn();
    const m = await api(extensionWith(env), { linkSchemes: ['https', 'tel'] });
    await m.render('x', FLOW);
    expect(calls.links[0]!.linkSchemes).toEqual(['https', 'tel']);
  });

  it('boxes kanban column titles, card titles, ticket and assigned with no HTML_DROPPED (#1370)', async () => {
    const { env, calls } = standIn();
    const fixture = fileURLToPath(
      new URL(
        '../../../e2e/diagrams/kanban/nightly-check/html-attribute-in-quoted-label.mmd',
        import.meta.url
      )
    );
    const source = readFileSync(fixture, 'utf8');
    const r = await (await api(extensionWith(env))).render('x', source);
    assertInert(r.svg);
    expect(r.warnings.map((w) => w.code)).not.toContain('HTML_DROPPED');
    const htmls = calls.measured.map((m) => m.html);
    // Column title and card `a` title share the same HTML (measured separately by role/width).
    expect(htmls.filter((h) => h === "<span style='color:red'>red</span> text")).toHaveLength(2);
    // Card `b` (markdown), `c` (two attributes) and `d` (handler) titles.
    expect(htmls).toContain("<span style='color:red'>red</span> <strong>text</strong>");
    expect(htmls).toContain("<span class='k' style='color:blue'>two</span> attributes");
    expect(htmls).toContain("<span onclick='alert(1)'>click</span> handler");
    // Card `d` metadata: `ticket` and `assigned`.
    expect(htmls).toContain("<span class='k'>T-1</span>");
    expect(htmls).toContain('knsv');
    expect(count(r.svg, PLACEHOLDER)).toBe(7);
  });
});

describe('the HTML labels extension declines (D697)', () => {
  /** The svg with the extension over `env` and `config`, and the svg without any extension. */
  async function both(env: Env, config: Record<string, unknown>, text = FLOW) {
    const plain = createMermaid();
    plain.initialize(config);
    const without = await plain.render('x', text);
    const withIt = await (await api(extensionWith(env), config)).render('x', text);
    return { without, withIt };
  }

  it('without a document: the output is the one without the extension', async () => {
    const { env, calls } = standIn(false);
    const { without, withIt } = await both(env, {});
    expect(withIt.svg).toBe(without.svg);
    expect(calls.measured).toEqual([]);
  });

  it('in a deterministic render', async () => {
    const { env, calls } = standIn();
    const { without, withIt } = await both(env, { deterministic: true });
    expect(withIt.svg).toBe(without.svg);
    expect(calls.measured).toEqual([]);
  });

  it("with html.labels false, and with v12's htmlLabels keys", async () => {
    for (const config of [
      { html: { labels: false } },
      { htmlLabels: false },
      { flowchart: { htmlLabels: false } },
      { class: { htmlLabels: false } },
    ]) {
      const { env, calls } = standIn();
      const r = await (await api(extensionWith(env), config)).render('x', FLOW);
      expect(r.svg, JSON.stringify(config)).not.toContain('mermaid-html-label');
      expect(calls.measured, JSON.stringify(config)).toEqual([]);
      expect(r.warnings, JSON.stringify(config)).toEqual([]);
    }
  });

  it('lets diagram text turn it off, as in v12', async () => {
    const { env } = standIn();
    const text = `---\nconfig:\n  htmlLabels: false\n---\n${FLOW}`;
    const r = await (await api(extensionWith(env))).render('x', text);
    expect(r.svg).not.toContain('mermaid-html-label');
  });

  it('keeps diagram text from setting it once the integrator lists `html` in `secure`', async () => {
    for (const key of ['htmlLabels: false', 'html:\n    labels: false']) {
      const { env } = standIn();
      const m = await api(extensionWith(env), { secure: ['html'] });
      const r = await m.render('x', `---\nconfig:\n  ${key}\n---\n${FLOW}`);
      expect(r.svg, key).toContain('mermaid-html-label');
      expect(
        r.warnings.map((w) => w.code),
        key
      ).toEqual(['CONFIG_SECURE_KEY']);
    }
  });

  it("lets the root key win over a section's, as in v12", async () => {
    const { env } = standIn();
    const config = { htmlLabels: true, flowchart: { htmlLabels: false } };
    const r = await (await api(extensionWith(env), config)).render('x', FLOW);
    expect(r.svg).toContain('mermaid-html-label');
  });

  it('for a label with math or an icon, which stays SVG', async () => {
    const { env, calls } = standIn();
    const text = 'flowchart LR\n  A["Energy $$E=mc^2$$"] --> B["fa:fa-car Car"] --> C["Plain"]';
    const r = await (await api(extensionWith(env))).render('x', text);
    expect(calls.measured.map((m) => m.html)).toEqual(['Plain']);
    expect(count(r.svg, 'mermaid-html-label')).toBe(1);
  });

  it('for text output', async () => {
    const { env, calls } = standIn();
    const r = await (await api(extensionWith(env))).render('x', FLOW, { format: 'ascii' });
    expect(calls.measured).toEqual([]);
    expect(r.text).toContain('Alpha');
  });

  it('does not offer bindFunctions work when no label was boxed', async () => {
    const { env, calls } = standIn(false);
    const r = await (await api(extensionWith(env))).render('x', FLOW);
    r.bindFunctions?.({} as Element);
    expect(calls.mounted).toBe(0);
  });
});

/**
 * Minimal tag-attribute sanitizer backed by the real `tidyAttributes`, so tests exercise
 * `createMermaid().render()` + `bindFunctions(el)` in Node (R-ARCH-1).
 */
function sanitizingEnv() {
  const mountedHtml: string[] = [];
  function runTidy(html: string, links: LinkRules): string {
    return html.replace(
      /<([a-zA-Z][\w-]*)(\s[^<>]*)?(\/?)>/g,
      (_all, tag: string, raw: string | undefined, end: string) => {
        const attrs = new Map<string, string>();
        const re = /([a-zA-Z][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
        for (const m of (raw ?? '').matchAll(re))
          attrs.set(m[1]!.toLowerCase(), m[2] ?? m[3] ?? '');
        const fake = {
          getAttribute: (name: string) => attrs.get(name) ?? null,
          hasAttribute: (name: string) => attrs.has(name),
          setAttribute: (name: string, value: string) => void attrs.set(name, value),
          removeAttribute: (name: string) => void attrs.delete(name),
        };
        tidyAttributes(fake as unknown as Element, links);
        const rendered = [...attrs].map(([k, v]) => ` ${k}="${v}"`).join('');
        return `<${tag}${rendered}${end}>`;
      }
    );
  }
  const env: Env = {
    document: () => ({}) as Document,
    sanitizer(_document, links) {
      return ((html: string) => runTidy(html, links)) as never;
    },
    measure(_document, sanitize, label): Measured {
      const html = `<div class="${label.className}">${(sanitize as unknown as (h: string) => string)(label.html)}</div>`;
      return { width: 200, height: 60, html };
    },
    mount(root, sanitize) {
      const raw = (root as unknown as { html: string }).html;
      mountedHtml.push((sanitize as unknown as (h: string) => string)(raw));
      return 1;
    },
  };
  return { env, mountedHtml };
}

function descText(svg: string): string {
  const m = /<desc>([^<]*)<\/desc>/.exec(svg);
  return (m?.[1] ?? '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}

describe('HTML label URL and image sanitization through render() + bindFunctions() (D854)', () => {
  const RASTER = [
    ['png', 'data:image/png;base64,iVBORw0KGgo='],
    ['jpeg', 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='],
    ['gif', 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'],
    ['webp', 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA='],
  ] as const;

  it.each(RASTER)(
    'under stricter, keeps inline %s data: <img src> with no warning',
    async (_kind, url) => {
      const { env, mountedHtml } = sanitizingEnv();
      const m = await api(extensionWith(env), { securityLevel: 'stricter' });
      const r = await m.render('x', `flowchart LR\n  A["<img src='${url}'>"]`);
      expect(r.warnings).toEqual([]);
      const stored = descText(r.svg);
      expect(stored).toContain(`src="${url}"`);
      r.bindFunctions!({ html: stored } as unknown as Element);
      expect(mountedHtml[0]).toContain(`src="${url}"`);
    }
  );

  it('under stricter, strips external https:// <img src> with URL_REFUSED and keeps relative src', async () => {
    const { env, mountedHtml } = sanitizingEnv();
    const m = await api(extensionWith(env), { securityLevel: 'stricter' });
    const r = await m.render(
      'x',
      "flowchart LR\n  A[\"<img src='https://example.com/pic.png'> <img src='./ok.png'>\"]"
    );
    expect(r.warnings.map((w) => w.code)).toEqual(['URL_REFUSED']);
    const stored = descText(r.svg);
    expect(stored).not.toContain('https://example.com/pic.png');
    expect(stored).toContain('src="./ok.png"');
    r.bindFunctions!({ html: stored } as unknown as Element);
    expect(mountedHtml[0]).not.toContain('https://example.com/pic.png');
    expect(mountedHtml[0]).toContain('src="./ok.png"');
  });

  it.each(['loose', 'strict', 'stricter'] as const)(
    'under %s, refuses data:image/svg+xml <img src> with URL_REFUSED and does not warn again on mount',
    async (level) => {
      const { env, mountedHtml } = sanitizingEnv();
      const m = await api(extensionWith(env), { securityLevel: level });
      const svgData = 'data:image/svg+xml;base64,PHN2Zy8+';
      const r = await m.render('x', `flowchart LR\n  A["<img src='${svgData}'>"]`);
      expect(r.warnings.map((w) => w.code)).toEqual(['URL_REFUSED']);
      expect(descText(r.svg)).not.toContain('src=');
      // Even if a stored placeholder were tampered with before mount, re-sanitizing strips it
      // without mutating `result.warnings` after render() returned.
      r.bindFunctions!({ html: `<img src="${svgData}">` } as unknown as Element);
      expect(mountedHtml[0]).not.toContain('src=');
      expect(r.warnings.map((w) => w.code)).toEqual(['URL_REFUSED']);
    }
  );

  it.each(['loose', 'strict'] as const)(
    'under %s, keeps external https:// <img src> and <a href> with no warning',
    async (level) => {
      const { env, mountedHtml } = sanitizingEnv();
      const m = await api(extensionWith(env), { securityLevel: level });
      const r = await m.render(
        'x',
        "flowchart LR\n  A[\"<img src='https://example.com/pic.png'> <a href='https://example.com'>go</a>\"]"
      );
      expect(r.warnings).toEqual([]);
      const stored = descText(r.svg);
      expect(stored).toContain('src="https://example.com/pic.png"');
      expect(stored).toContain('href="https://example.com"');
      r.bindFunctions!({ html: stored } as unknown as Element);
      expect(mountedHtml[0]).toContain('src="https://example.com/pic.png"');
      expect(mountedHtml[0]).toContain('href="https://example.com"');
    }
  );
});

describe('HTML label image preloading through resources (#1577, D858)', () => {
  function preloadEnv(
    loader: (url: string) => Promise<LoadedImage> = async () => ({
      loaded: true,
      naturalWidth: 100,
      naturalHeight: 80,
    })
  ) {
    const document = {} as Document;
    const loadedUrls: string[] = [];
    const seenMaps: (ReadonlyMap<string, LoadedImage> | undefined)[] = [];
    const env: Env = {
      document: () => document,
      sanitizer: () => (() => undefined) as never,
      measure(_doc, _sanitize, label, loadedImages): Measured {
        seenMaps.push(loadedImages);
        return {
          width: 120,
          height: 80,
          html: `<div class="${label.className}">${label.html}</div>`,
        };
      },
      mount: () => 0,
      loadImage(_doc, url) {
        loadedUrls.push(url);
        return loader(url);
      },
    };
    return { env, loadedUrls, seenMaps };
  }

  const IMG_FLOW =
    "flowchart TD\n  B[<img src='https://example.test/logo.svg'>]\n  B-->C[<img src='https://example.test/logo.svg'> text]";

  it('preloads each distinct image URL once during render() before measure() runs', async () => {
    const { env, loadedUrls, seenMaps } = preloadEnv();
    const m = await api(extensionWith(env));
    await m.render('x', IMG_FLOW);
    expect(loadedUrls).toEqual(['https://example.test/logo.svg']);
    expect(seenMaps[0]?.get('https://example.test/logo.svg')).toEqual({
      loaded: true,
      naturalWidth: 100,
      naturalHeight: 80,
    });
    // Cached on the next render: never fetches again.
    await m.render('y', IMG_FLOW);
    expect(loadedUrls).toEqual(['https://example.test/logo.svg']);
  });

  it('renderSync() throws NotLoadedError until prepare() preloads the image, or warns with placeholders', async () => {
    const { env, loadedUrls } = preloadEnv();
    const m = await api(extensionWith(env));
    await m.preload({ types: ['flowchart'] });
    expect(() => m.renderSync(IMG_FLOW)).toThrow(
      'Not loaded: image "https://example.test/logo.svg"'
    );
    expect(m.renderSync(IMG_FLOW, { placeholders: true }).warnings.map((w) => w.code)).toEqual([
      'PLACEHOLDER',
    ]);
    await m.prepare(IMG_FLOW);
    expect(loadedUrls).toEqual(['https://example.test/logo.svg']);
    expect(() => m.renderSync(IMG_FLOW)).not.toThrow();
  });

  it('settles a failed image load without rejecting render()', async () => {
    const { env, loadedUrls, seenMaps } = preloadEnv(async () => ({
      loaded: false,
      naturalWidth: 0,
      naturalHeight: 0,
    }));
    const m = await api(extensionWith(env));
    const r = await m.render('x', 'flowchart TD\n  A[<img src="broken.png">]');
    assertInert(r.svg);
    expect(loadedUrls).toEqual(['broken.png']);
    expect(seenMaps[0]?.get('broken.png')).toEqual({
      loaded: false,
      naturalWidth: 0,
      naturalHeight: 0,
    });
  });

  it('never preloads refused external images under securityLevel: stricter', async () => {
    const { env, loadedUrls } = preloadEnv();
    const m = await api(extensionWith(env), { securityLevel: 'stricter' });
    await m.render(
      'x',
      "flowchart LR\n  A[\"<img src='https://evil.test/t.png'> <img src='./ok.png'>\"]"
    );
    expect(loadedUrls).toEqual(['./ok.png']);
  });

  it('skips image preloading in deterministic renders, text output, and when htmlLabels is false', async () => {
    for (const [config, options] of [
      [{ deterministic: true }, undefined],
      [{ htmlLabels: false }, undefined],
      [{}, { format: 'ascii' as const }],
    ] as const) {
      const { env, loadedUrls } = preloadEnv();
      const m = await api(extensionWith(env), config);
      await m.render('x', IMG_FLOW, options as never);
      expect(loadedUrls, JSON.stringify({ config, options })).toEqual([]);
    }
  });
});

describe('HTML_LABEL_EMPTIED (#8989)', () => {
  const SEQ = [
    'sequenceDiagram',
    '  A->>B: <table data>',
    '  B-->>A: rows, then <table data> again',
    '  A->>B: <unknown tag> stays',
  ].join('\n');

  /** The stand-in, with a measure that reports an emptied `<table>` for a label holding one. */
  function emptying(): Env {
    const { env } = standIn();
    return {
      ...env,
      measure(document, sanitize, label, images): Measured {
        const m = env.measure(document, sanitize, label, images);
        return label.html.includes('<table') ? { ...m, emptied: ['table'] } : m;
      },
    };
  }

  it('warns once for each label whose text became an element that draws nothing', async () => {
    const r = await (await api(extensionWith(emptying()))).render('x', SEQ);
    const emptied = r.warnings.filter((w) => w.code === 'HTML_LABEL_EMPTIED');
    expect(emptied.map((w) => w.message)).toEqual([
      expect.stringContaining('"<table data>" was read as <table>'),
      expect.stringContaining('"rows, then <table data> again" was read as <table>'),
    ]);
  });

  it('gives no warning when every element holds something', async () => {
    const { env } = standIn();
    const r = await (await api(extensionWith(env))).render('x', SEQ);
    expect(r.warnings.map((w) => w.code)).not.toContain('HTML_LABEL_EMPTIED');
  });
});

describe('treemap stays SVG with HTML labels registered (#8990)', () => {
  const TREEMAP = [
    'treemap-beta',
    '"Budget"',
    '    "Home"',
    '        "Rent": 1400',
    '        "Power": 220',
    '        "Internet": 60',
    '    "Food"',
    '        "Groceries": 480',
    '        "Eating out": 180',
    '    "Travel"',
    '        "Train": 320',
    '        "Fuel": 140',
  ].join('\n');

  it('never calls measure and draws the same SVG as without the plugin', async () => {
    const { env, calls } = standIn();
    const withPlugin = await (await api(extensionWith(env))).render('x', TREEMAP);
    const withoutPlugin = await createMermaid().render('x', TREEMAP);
    expect(calls.measured).toEqual([]);
    expect(withPlugin.svg).toBe(withoutPlugin.svg);
  });
});
