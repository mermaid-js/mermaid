import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assertInert } from '@mermaid-js/core/svg';
import { Style } from '@mermaid-js/core/text';
import { createMermaid, type ExtensionPlugin } from 'mermaid';
import {
  CLIP_CLASS,
  measure as domMeasure,
  mountLabels,
  type LabelSource,
  type LoadedImage,
  type Measured,
} from './dom.ts';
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
  await m.registerPlugins([extension]);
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

  it("measures a node's label at least as wide as the diagram asks, and others without a minimum (mermaid-js/mermaid#9229)", async () => {
    const { env, calls } = standIn();
    await (await api(extensionWith(env))).render('x', 'flowchart LR\n  A["Alpha"] -->|goes| B');
    const minOf = (html: string) => calls.measured.find((m) => m.html === html)?.minWidth;
    expect(minOf('Alpha')).toBe(120);
    expect(minOf('goes')).toBeUndefined();
  });

  it('measures the same label again when its minimum width differs (mermaid-js/mermaid#9229)', async () => {
    const { env, calls } = standIn();
    await (await api(extensionWith(env))).render('x', 'flowchart LR\n  A["Same"] --> B(("Same"))');
    expect(calls.measured.map((m) => m.minWidth).sort()).toEqual([120, undefined]);
  });

  it('forwards base StyleBits (bold/italic) for requirement node names and classDef styles (#9369)', async () => {
    const { env, calls } = standIn();
    const m = await api(extensionWith(env));

    await m.render(
      'req',
      [
        'requirementDiagram',
        'requirement test_req:::important {',
        '  id: 1',
        '  text: the test text.',
        '}',
        'element test_entity {',
        '  type: simulation',
        '}',
        'classDef important font-weight:bold',
      ].join('\n')
    );
    const byHtml = (html: string) => calls.measured.find((c) => c.html === html);
    expect(byHtml('test_req')?.style).toBe(Style.Bold);
    expect(byHtml('test_entity')?.style).toBe(Style.Bold);
    expect(byHtml('ID: 1')?.style).toBe(Style.Bold);
    expect(byHtml('Type: simulation')?.style).toBeUndefined();

    calls.measured.length = 0;
    await m.render(
      'state',
      [
        'stateDiagram-v2',
        'classDef movement font-style:italic',
        'classDef bad fill:#f00,font-weight:bold',
        '[*] --> Moving:::movement',
        'Moving --> Crash:::movement',
        'Crash:::bad --> [*]',
      ].join('\n')
    );
    expect(byHtml('Moving')?.style).toBe(Style.Italic);
    expect(byHtml('Crash')?.style).toBe(Style.Bold | Style.Italic);
  });

  it('measures the same text separately when base StyleBits differ', async () => {
    const { env, calls } = standIn();
    const m = await api(extensionWith(env));
    await m.render(
      'dup',
      [
        'stateDiagram-v2',
        'classDef bold font-weight:bold',
        'A: Same',
        'B: Same',
        'A --> B:::bold',
      ].join('\n')
    );
    expect(calls.measured.filter((c) => c.html === 'Same').map((c) => c.style)).toEqual([
      undefined,
      Style.Bold,
    ]);
  });

  it('hands over text-decoration, letter-spacing and font-family from flowchart styles (mermaid-js/mermaid#9588)', async () => {
    const { env, calls } = standIn();
    await (
      await api(extensionWith(env))
    ).render(
      'x',
      [
        'flowchart LR',
        '  classDef deco text-decoration:underline,letter-spacing:4px,font-family:Courier New',
        '  subgraph S[Group]',
        '    A[Plain] -->|goes| B[Classed]:::deco',
        '  end',
        '  B -->|back| C[Styled]',
        '  style C text-decoration:line-through,font-size:20px',
        '  style S letter-spacing:2px',
        '  linkStyle 1 font-family:Georgia',
      ].join('\n')
    );
    const cssOf = (html: string) => calls.measured.find((c) => c.html === html)?.css;
    expect(cssOf('Classed')).toEqual({
      'text-decoration': 'underline',
      'letter-spacing': '4px',
      'font-family': 'Courier New',
    });
    // The flowchart passes all of `CheckedStyle.text`; the plugin takes the size from `font`.
    expect(cssOf('Styled')).toEqual({ 'text-decoration': 'line-through', 'font-size': '20px' });
    expect(cssOf('Group')).toEqual({ 'letter-spacing': '2px' });
    expect(cssOf('back')).toEqual({ 'font-family': 'Georgia' });
    for (const plain of ['Plain', 'goes']) expect(cssOf(plain)).toEqual({});
  });

  it('hands over no value the style allow-list refuses (mermaid-js/mermaid#9588)', async () => {
    const { env, calls } = standIn();
    const text = [
      'flowchart LR',
      '  A[Refused]',
      '  style A text-decoration:blink,letter-spacing:wide,font-family:a/b',
    ].join('\n');
    await (await api(extensionWith(env))).render('x', text);
    const refused = calls.measured.find((c) => c.html === 'Refused');
    expect(refused?.css).toEqual({});
  });

  it('measures the same text again when its text declarations differ (mermaid-js/mermaid#9588)', async () => {
    const { env, calls } = standIn();
    const text = [
      'flowchart LR',
      '  A[Same] --> B[Same] --> C[Same] --> D[Same] --> E[Same]',
      '  style B text-decoration:underline',
      '  style C letter-spacing:4px',
      '  style D font-family:Georgia',
      '  style E font-family:Georgia',
    ].join('\n');
    await (await api(extensionWith(env))).render('x', text);
    expect(calls.measured.filter((c) => c.html === 'Same').map((c) => c.css)).toEqual([
      {},
      { 'text-decoration': 'underline' },
      { 'letter-spacing': '4px' },
      { 'font-family': 'Georgia' },
    ]);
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

  it('blocks diagram text from re-enabling HTML labels or preloading images when `htmlLabels` or `flowchart` is in `secure`', async () => {
    const imgFlow = 'flowchart LR\n  A["<img src=\'https://attacker.test/pixel.png\'>"] --> B';
    const cases: [Record<string, unknown>, string][] = [
      [
        { htmlLabels: false, secure: ['htmlLabels'] },
        `---\nconfig:\n  htmlLabels: true\n---\n${imgFlow}`,
      ],
      [
        { htmlLabels: false, secure: ['htmlLabels'] },
        `---\nconfig:\n  flowchart:\n    htmlLabels: true\n---\n${imgFlow}`,
      ],
      [
        { htmlLabels: false, secure: ['htmlLabels'] },
        `---\nconfig:\n  class:\n    htmlLabels: true\n---\n${imgFlow}`,
      ],
      [
        { htmlLabels: false, secure: ['htmlLabels'] },
        `---\nconfig:\n  html:\n    labels: true\n---\n${imgFlow}`,
      ],
      [
        { htmlLabels: false, secure: ['htmlLabels'] },
        `%%{init: {"htmlLabels": true}}%%\n${imgFlow}`,
      ],
      [
        { htmlLabels: false, secure: ['htmlLabels'] },
        `%%{init: {"config": {"htmlLabels": true}}}%%\n${imgFlow}`,
      ],
      [
        { htmlLabels: false, secure: ['flowchart'] },
        `---\nconfig:\n  flowchart:\n    htmlLabels: true\n---\n${imgFlow}`,
      ],
      [
        { htmlLabels: false, secure: ['flowchart'] },
        `%%{init: {"config": {"htmlLabels": true}}}%%\n${imgFlow}`,
      ],
      [
        { flowchart: { htmlLabels: false }, secure: ['flowchart'] },
        `---\nconfig:\n  htmlLabels: true\n---\n${imgFlow}`,
      ],
    ];
    for (const [init, text] of cases) {
      const loadedUrls: string[] = [];
      const { env, calls } = standIn();
      const m = await api(
        extensionWith({
          ...env,
          loadImage: async (_doc, url) => {
            loadedUrls.push(url);
            return { loaded: true, naturalWidth: 10, naturalHeight: 10 };
          },
        }),
        init
      );
      const r = await m.render('x', text);
      expect(r.svg, JSON.stringify({ init, text })).not.toContain('mermaid-html-label');
      expect(calls.measured, JSON.stringify({ init, text })).toEqual([]);
      expect(loadedUrls, JSON.stringify({ init, text })).toEqual([]);
      expect(
        r.warnings.map((w) => w.code),
        JSON.stringify({ init, text })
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

  it('under securityLevel stricter, with one HTML_LABELS_STRICTER warning', async () => {
    const { env, calls } = standIn();
    const { without, withIt } = await both(env, { securityLevel: 'stricter' });
    expect(withIt.svg).toBe(without.svg);
    expect(calls.measured).toEqual([]);
    expect(calls.links).toEqual([]);
    expect(withIt.warnings.map((w) => w.code)).toEqual(['HTML_LABELS_STRICTER']);
    withIt.bindFunctions?.({} as Element);
    expect(calls.mounted).toBe(0);
  });

  it('gives no HTML_LABELS_STRICTER warning when HTML labels are off anyway', async () => {
    for (const config of [{ htmlLabels: false }, { deterministic: true }]) {
      const { env } = standIn();
      const m = await api(extensionWith(env), { ...config, securityLevel: 'stricter' });
      const r = await m.render('x', FLOW);
      expect(r.warnings, JSON.stringify(config)).toEqual([]);
    }
  });

  it('gives no HTML_LABELS_STRICTER warning without a document', async () => {
    const { env } = standIn(false);
    const { without, withIt } = await both(env, { securityLevel: 'stricter' });
    expect(withIt.svg).toBe(without.svg);
    expect(withIt.warnings).toEqual([]);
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

  it.each(RASTER)('keeps inline %s data: <img src> with no warning', async (_kind, url) => {
    const { env, mountedHtml } = sanitizingEnv();
    const m = await api(extensionWith(env));
    const r = await m.render('x', `flowchart LR\n  A["<img src='${url}'>"]`);
    expect(r.warnings).toEqual([]);
    const stored = descText(r.svg);
    expect(stored).toContain(`src="${url}"`);
    r.bindFunctions!({ html: stored } as unknown as Element);
    expect(mountedHtml[0]).toContain(`src="${url}"`);
  });

  it.each(['loose', 'strict'] as const)(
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

  it('preloads no image at all under securityLevel: stricter', async () => {
    const { env, loadedUrls } = preloadEnv();
    const m = await api(extensionWith(env), { securityLevel: 'stricter' });
    await m.render(
      'x',
      "flowchart LR\n  A[\"<img src='https://evil.test/t.png'> <img src='./ok.png'>\"]"
    );
    expect(loadedUrls).toEqual([]);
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

describe('treemap performance, sanitizer caching and host reuse (#8990)', () => {
  const BUDGET = [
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

  function makeSynth100(): string {
    const lines = ['treemap-beta', '"Root"'];
    for (let s = 0; s < 10; s++) {
      lines.push(`    "Section ${s}"`);
      for (let l = 0; l < 10; l++) {
        lines.push(`        "Leaf item name ${s}-${l}": ${(s + 1) * 10 + l}`);
      }
    }
    return lines.join('\n');
  }

  function trackedDomEnv() {
    let measureCalls = 0;
    let sanitizeCalls = 0;
    let bodyAppends = 0;
    let bodyRemoves = 0;
    const bodyChildren = new Set<object>();
    const makeEl = () => {
      const node: Record<string, unknown> = {
        className: '',
        style: { cssText: '', fontSize: '12px' } as Record<string, string>,
        children: new Set<object>(),
        textContent: '',
        parent: null as unknown,
        get outerHTML() {
          return `<div class="${String(this.className)}">${String(this.textContent)}</div>`;
        },
        append(child: unknown) {
          if (child && typeof child === 'object' && 'html' in child) {
            this.textContent = String((child as { html: unknown }).html);
            return;
          }
          if (child && typeof child === 'object') {
            (this.children as Set<object>).add(child);
            (child as { parent: unknown }).parent = this;
          }
        },
        remove() {
          const p = this.parent as { children: Set<object> } | null;
          if (!p) return;
          p.children.delete(this);
          if (p === body) bodyRemoves++;
          this.parent = null;
        },
        querySelectorAll(sel: string) {
          return sel === '[style]' && /style\s*=/i.test(String(this.textContent)) ? [{}] : [];
        },
        getBoundingClientRect() {
          const size =
            Number.parseFloat((this.style as Record<string, string>).fontSize ?? '') || 12;
          return { width: String(this.textContent).length * size * 0.55, height: size * 1.5 };
        },
        get scrollWidth() {
          return (this.getBoundingClientRect as () => { width: number })().width;
        },
      };
      return node;
    };
    const body = {
      children: bodyChildren,
      append(child: Record<string, unknown>) {
        bodyAppends++;
        bodyChildren.add(child);
        child.parent = body;
      },
    };
    const doc = { body, createElement: () => makeEl() } as unknown as Document;
    const env: Env = {
      document: () => doc,
      sanitizer: () => (html: string) => {
        sanitizeCalls++;
        return { html, cloneNode: () => ({ html }) } as unknown as DocumentFragment;
      },
      measure: (...args) => {
        measureCalls++;
        return domMeasure(...args);
      },
      mount: (_el, sanitize) => {
        sanitize('<div class="html-label">mounted</div>');
        return 1;
      },
    };
    return {
      env,
      reset() {
        measureCalls = 0;
        sanitizeCalls = 0;
        bodyAppends = 0;
        bodyRemoves = 0;
      },
      stats: () => ({
        measureCalls,
        sanitizeCalls,
        bodyAppends,
        bodyRemoves,
        leakedBodyNodes: bodyChildren.size,
      }),
    };
  }

  it('reduces measure() via monotone search, caches sanitize() per label, and reuses one host on Budget and 100-leaf treemaps', async () => {
    const tracked = trackedDomEnv();
    const m = await api(extensionWith(tracked.env));

    // Budget (10 leaves + 4 sections = 11 visible HTML-boxed labels)
    const budgetRes = await m.render('x', BUDGET);
    assertInert(budgetRes.svg);
    const budget = tracked.stats();
    expect(budget.measureCalls).toBeLessThanOrEqual(25);
    expect(budget.sanitizeCalls).toBe(11);
    expect(budget.bodyAppends).toBe(1);
    expect(budget.bodyRemoves).toBe(1);
    expect(budget.leakedBodyNodes).toBe(0);
    // Mounting still re-sanitizes through the uncached sanitizer (D694).
    budgetRes.bindFunctions!({} as Element);
    expect(tracked.stats().sanitizeCalls).toBe(12);

    // 100-leaf treemap: drops from ~951 measurements / 951 body appends to <= 300 / 1.
    tracked.reset();
    const synthRes = await m.render('y', makeSynth100());
    assertInert(synthRes.svg);
    const synth = tracked.stats();
    expect(synth.measureCalls).toBeLessThanOrEqual(300);
    expect(synth.sanitizeCalls).toBeLessThan(synth.measureCalls / 2);
    expect(synth.bodyAppends).toBe(1);
    expect(synth.bodyRemoves).toBe(1);
    expect(synth.leakedBodyNodes).toBe(0);
  });

  it('leaves document.body clean synchronously after renderSync() and on layout errors', async () => {
    const tracked = trackedDomEnv();
    const m = await api(extensionWith(tracked.env));
    await m.preload({ types: ['treemap'] });

    tracked.reset();
    const res = m.renderSync(BUDGET);
    assertInert(res.svg);
    expect(tracked.stats().bodyAppends).toBe(1);
    expect(tracked.stats().bodyRemoves).toBe(1);
    expect(tracked.stats().leakedBodyNodes).toBe(0);

    // Simulate a throw mid-layout after the shared host has been attached: microtask guard cleans up.
    tracked.reset();
    let calls = 0;
    const throwingEnv: Env = {
      ...tracked.env,
      measure(...args) {
        if (++calls === 2) throw new Error('boom mid-layout');
        return tracked.env.measure(...args);
      },
    };
    const mThrow = await api(extensionWith(throwingEnv));
    await expect(mThrow.render('z', BUDGET)).rejects.toThrow(/boom mid-layout/);
    await Promise.resolve();
    expect(tracked.stats().bodyAppends).toBe(1);
    expect(tracked.stats().bodyRemoves).toBe(1);
    expect(tracked.stats().leakedBodyNodes).toBe(0);
  });

  it('deduplicates HTML_LABEL_EMPTIED across multiple font sizes for the same treemap label (#9268)', async () => {
    const tracked = trackedDomEnv();
    let tableMeasures = 0;
    const env: Env = {
      ...tracked.env,
      measure(document, sanitize, label, images, host): Measured {
        const res = tracked.env.measure(document, sanitize, label, images, host);
        if (label.html.includes('<table')) {
          tableMeasures++;
          return { ...res, width: Math.ceil(24 * label.font.size * 0.55), emptied: ['table'] };
        }
        return res;
      },
    };
    const m = await api(extensionWith(env));
    const src = 'treemap-beta\n"Root"\n  "<table data>": 10\n  "Big": 200';
    const r = await m.render('x', src);
    expect(tableMeasures).toBeGreaterThan(1);
    expect(r.warnings.filter((w) => w.code === 'HTML_LABEL_EMPTIED')).toHaveLength(1);
  });

  it('clamps an overflowing treemap section placeholder end-to-end and mounts it with ellipsis clipping (#9268)', async () => {
    const tracked = trackedDomEnv();
    const m = await api(extensionWith(tracked.env));
    const longSec = 'VeryLongSectionHeader '.repeat(10).trim();
    const res = await m.render('x', `treemap-beta\n"${longSec}"\n  "Leaf": 100`);
    assertInert(res.svg);

    // Extract the clipped placeholder emitted by treemap layout.
    const match =
      /<g class="([^"]*mermaid-html-label[^"]*)"><rect width="([^"]+)" height="([^"]+)" fill="none"\/><desc>([^<]*)<\/desc><\/g>/.exec(
        res.svg
      );
    expect(match).not.toBeNull();
    const [, cls, widthAttr, heightAttr, descEncoded] = match!;
    expect(cls!.split(' ')).toContain(CLIP_CLASS);
    expect(Number(widthAttr)).toBeGreaterThan(0);
    expect(Number(widthAttr)).toBeLessThan(960);

    // Feed that emitted placeholder into the real mountLabels() with a minimal DOM stub.
    const descTextDecoded = descEncoded!
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&');
    const classSet = new Set(cls!.split(' '));
    const rect = { getAttribute: (n: string) => (n === 'width' ? widthAttr! : heightAttr!) };
    const desc = { textContent: descTextDecoded };
    const mountedChildren: unknown[] = [];
    const g = {
      classList: { contains: (c: string) => classSet.has(c) },
      querySelector: (s: string) => (s === ':scope > rect' ? rect : desc),
      replaceChildren: (...nodes: unknown[]) => {
        mountedChildren.length = 0;
        mountedChildren.push(...nodes);
      },
    };
    const root = {
      ownerDocument: {
        defaultView: { getComputedStyle: () => ({ fill: 'rgb(10, 20, 30)' }) },
        createElementNS: (_ns: string, tag: string) => {
          const attrs: Record<string, string> = {};
          const children: unknown[] = [];
          return {
            tag,
            attrs,
            children,
            setAttribute: (k: string, v: string) => void (attrs[k] = v),
            append: (c: unknown) => void children.push(c),
          };
        },
      },
      querySelectorAll: (s: string) => (s === 'g.mermaid-html-label' ? [g] : []),
    } as unknown as Element;

    const swapped = mountLabels(root, (html) => {
      const wrapper = { html, style: {} as Record<string, string> };
      return { firstElementChild: wrapper } as unknown as DocumentFragment;
    });
    expect(swapped).toBe(1);
    const holder = mountedChildren[0] as {
      tag: string;
      attrs: Record<string, string>;
      children: [{ firstElementChild: { html: string; style: Record<string, string> } }];
    };
    expect(holder.tag).toBe('foreignObject');
    expect(holder.attrs).toEqual({ width: widthAttr, height: heightAttr });
    expect(holder.children[0].firstElementChild.style).toEqual({
      verticalAlign: 'top',
      color: 'rgb(10, 20, 30)',
      maxWidth: '100%',
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
    });
  });

  it('omits monotone for labels with inline style attributes while keeping it for plain and tag-only labels (#9268)', async () => {
    const tracked = trackedDomEnv();
    const ext = extensionWith(tracked.env);
    const req = (maxWidth: number) => ({
      font: { family: 'arial', size: 16, weight: 400 },
      measurer: {} as never,
      metrics: { ascent: 12, descent: 4, lineHeight: 16 },
      ex: 8,
      warn: () => undefined,
      scratch: {},
      standIns: [],
      maxWidth,
      markup: 'plain' as const,
    });
    const ctx = {
      config: {},
      deterministic: false,
      securityLevel: 'strict' as const,
      state: {},
      warn: () => undefined,
    } as never;

    const styled = ext.label!.box(
      '<span style="width:calc(600px - 20em)">X</span>',
      req(Infinity),
      ctx
    );
    const tagged = ext.label!.box('<b>Budget</b>', req(Infinity), ctx);
    const wrapped = ext.label!.box('<b>Budget</b>', req(200), ctx);
    expect(styled?.monotone).toBeUndefined();
    expect(tagged?.monotone).toBe(true);
    expect(wrapped?.monotone).toBeUndefined();

    // End-to-end treemap check: a styled leaf whose width grows as font shrinks (`600 - 20*size`)
    // steps 1 px at a time (instead of binary searching) and finds the largest fitting size.
    const sizesAsked: number[] = [];
    const nonMonoEnv: Env = {
      ...tracked.env,
      measure(document, sanitize, label, images, host): Measured {
        const res = tracked.env.measure(document, sanitize, label, images, host);
        if (label.html.includes('600px - 20em')) {
          sizesAsked.push(label.font.size);
          // Width is 500 at 38px (overflows small leaf), 100 at 25px (fits), 400 at 10px (grows again).
          const w = label.font.size === 38 ? 500 : label.font.size >= 25 ? 100 : 400;
          return { ...res, width: w, height: Math.ceil(label.font.size * 1.5) };
        }
        return res;
      },
    };
    const m = await api(extensionWith(nonMonoEnv));
    const src =
      'treemap-beta\n"Root"\n  "<span style=\'width:calc(600px - 20em)\'>X</span>": 20\n  "Other": 100';
    const r = await m.render('x', src);
    assertInert(r.svg);
    // Stepped down from 38 to 37 immediately (not jumping via proportional guess).
    expect(sizesAsked.slice(0, 2)).toEqual([38, 37]);
  });
});
