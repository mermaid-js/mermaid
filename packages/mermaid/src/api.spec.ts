import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cellProfile,
  layered,
  pxProfile,
  type LayoutEngine,
  type LayoutGraph,
} from '@mermaid-js/core/layout';
import { assertInert, type SvgWriter } from '@mermaid-js/core/svg';
import { flowchart } from '@mermaid-js/diagram-flowchart';
import mermaid, {
  createMermaid,
  detectType,
  MermaidError,
  NotLoadedError,
  UnsupportedFormatError,
  parse,
  render,
  renderSync,
  prepare,
  type ExtensionPlugin,
} from './index.ts';
import { createMermaid as createSlim } from './slim.ts';
import { defaultIdPrefix } from '@mermaid-js/mermaid-base/internal';
import { VERSION } from './version.ts';

const FLOW = 'flowchart LR\n  A[Start] --> B(End)\n';
const ZENUML = 'zenuml\n  A.method()\n';

async function rejection(p: Promise<unknown>): Promise<MermaidError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(MermaidError);
    return e as MermaidError;
  }
  throw new Error('expected a rejection');
}

function thrown(f: () => unknown): MermaidError {
  try {
    f();
  } catch (e) {
    expect(e).toBeInstanceOf(MermaidError);
    return e as MermaidError;
  }
  throw new Error('expected a throw');
}

describe('render (R-API-1, R-COMPAT-5)', () => {
  it('renders a flowchart to an svg string with its type, size and warnings', async () => {
    const result = await render('bench-probe', FLOW);
    expect(result.svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(result.diagramType).toBe('flowchart-v2');
    expect(result.width).toBeGreaterThan(0);
    expect(result.height).toBeGreaterThan(0);
    expect(result.svg).toContain(`viewBox="0 0 ${result.width} ${result.height}"`);
    expect(result.warnings).toEqual([]);
    expect(result.bindFunctions).toBeUndefined();
    expect(result.svg).toContain(`data-mermaid-version="${VERSION}"`);
    assertInert(result.svg);
  });

  it('writes the render id on the root and prefixes every other id with it', async () => {
    const { svg } = await render('d1', 'flowchart LR\n  accTitle: T\n  A --> B');
    expect(/^<svg\b[^>]* id="d1"/.test(svg)).toBe(true);
    expect([...svg.matchAll(/ id="([^"]*)"/g)].map((m) => m[1])).toEqual(['d1', 'd1-title']);
  });

  it('writes an explicit options.id on the root, and no root id without one', async () => {
    const m = createMermaid();
    await m.prepare(FLOW);
    expect(/^<svg\b[^>]* id="s1"/.test(m.renderSync(FLOW, { id: 's1' }).svg)).toBe(true);
    expect(/^<svg\b[^>]* id=/.test(m.renderSync(FLOW).svg)).toBe(false);
  });

  it('is also the default export, with no mermaidAPI object (R-API-5)', () => {
    expect(mermaid.render).toBe(render);
    expect('mermaidAPI' in mermaid).toBe(false);
  });

  it('rejects a syntax error with a positioned MermaidError and a snippet', async () => {
    const e = await rejection(render('x', 'flowchart TD\n  A --> B\n  C[one\n'));
    expect(e.code).toBe('SYNTAX');
    expect(e.line).toBe(3);
    expect(e.column).toBe(4);
    expect(e.offset).toBe('flowchart TD\n  A --> B\n  C'.length);
    expect(e.message).toMatch(/^Error at line 3, column 4: /);
    expect(e.message).toContain('3 |   C[one');
    expect(e.diagnostics[0]!.code).toBe(e.diagnostics[0]!.code.toUpperCase());
  });

  it('counts lines from the original source, front matter included', async () => {
    const e = await rejection(render('x', '---\ntitle: t\n---\nflowchart TD\n  A[x\n'));
    expect(e.line).toBe(5);
  });

  it('detects and renders zenuml as a first-party diagram', async () => {
    expect(detectType(ZENUML)).toBe('zenuml');
    const result = await createMermaid().render('z', ZENUML);
    expect(result.diagramType).toBe('zenuml');
    expect(result.svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(result.warnings).toEqual([]);
    assertInert(result.svg);
  });

  it('reports a known diagram omitted from a slim build as UNSUPPORTED_DIAGRAM (R-COMPAT-7)', async () => {
    const slim = createSlim();
    await slim.registerPlugins([flowchart]);
    const e = await rejection(slim.render('x', ZENUML));
    expect(e.code).toBe('UNSUPPORTED_DIAGRAM');
    expect(e.message).toContain('"zenuml"');
    expect(thrown(() => slim.renderSync(ZENUML)).code).toBe('UNSUPPORTED_DIAGRAM');
    expect(slim.detectType(ZENUML)).toBe('zenuml');
  });

  it('rejects text no detector knows with UNSUPPORTED_DIAGRAM', async () => {
    const e = await rejection(render('x', 'not a diagram'));
    expect(e.code).toBe('UNSUPPORTED_DIAGRAM');
    expect(e.message).toContain('No diagram type detected');
  });

  it('rejects a stray --- with the v12 message', async () => {
    const e = await rejection(render('x', '--- x\nflowchart TD\n  A'));
    expect(e.code).toBe('SYNTAX');
    expect(e.message).toContain('Diagrams beginning with --- are not valid');
  });

  it('maps the edge limit to LIMIT, and reads maxEdges from the integrator config only', async () => {
    const m = createMermaid();
    m.initialize({ maxEdges: 2 });
    const text = 'flowchart LR\n  A --> B --> C --> D';
    expect((await rejection(m.render('x', text))).code).toBe('LIMIT');
    const raised = await rejection(m.render('x', `%%{init: {"maxEdges": 100}}%%\n${text}`));
    expect(raised.code).toBe('LIMIT');
  });
});

describe('detectType', () => {
  it('reports v12 type names in v12 detection order, after front matter and directives', () => {
    expect(detectType('graph TD\n A')).toBe('flowchart-v2');
    expect(detectType('flowchart-elk TD\n A')).toBe('flowchart-elk');
    expect(detectType('---\ntitle: t\n---\n%% c\n%%{init: {}}%%\n  sequenceDiagram\n')).toBe(
      'sequence'
    );
    expect(detectType('stateDiagram-v2\n')).toBe('stateDiagram');
    expect(detectType('classDiagram\n')).toBe('classDiagram');
  });

  it('throws UNSUPPORTED_DIAGRAM for unknown text', () => {
    expect(thrown(() => detectType('hello')).code).toBe('UNSUPPORTED_DIAGRAM');
  });

  it('detects the diagram after two front-matter blocks and keeps the first block (#8985)', () => {
    const wrap = (body: string) =>
      `---\ntitle: A\n---\n---\nconfig:\n  theme: forest\n---\n${body}`;
    expect(detectType(wrap('packet\n0-7: "a"\n'))).toBe('packet');
    expect(detectType(wrap('gitGraph\n  commit\n'))).toBe('gitGraph');
    expect(detectType(wrap('radar-beta\n  axis a, b\n'))).toBe('radar');
    expect(detectType(wrap('pie\n  "a" : 1\n'))).toBe('pie');
    // v12 detected flowchart too; the jison parser then rejected the leftover block.
    expect(detectType(wrap('flowchart TD\n  A --> B\n'))).toBe('flowchart-v2');
    expect(thrown(() => detectType(wrap('---\ntitle: B\n---\npacket\n'))).message).toContain(
      'Diagrams beginning with --- are not valid'
    );
  });
});

describe('prepare and renderSync (R-API-2)', () => {
  it('renderSync after prepare equals render() byte for byte', async () => {
    const text =
      'flowchart TD\n  subgraph S[Group]\n    A -- yes --> B{ok?}\n  end\n  B --> C[(db)]';
    const viaRender = await render('same', text);
    const m = createMermaid();
    const prepared = await m.prepare(text);
    expect(prepared.diagramType).toBe('flowchart-v2');
    expect(Object.isFrozen(prepared.config)).toBe(true);
    expect(m.renderSync(text, { id: 'same' })).toEqual(viaRender);
  });

  it('gives each diagram its own id prefix when no id is passed, deterministically (R-SVG-3, R-ARCH-6)', async () => {
    const one = 'flowchart LR\n  accTitle: One\n  A --> B';
    const two = 'flowchart LR\n  accTitle: Two\n  C --> D';
    const m = createMermaid();
    await m.prepare(one);
    await m.prepare(two);
    const ids = (svg: string) => [...svg.matchAll(/\bid="([^"]+)"/g)].map((x) => x[1]);
    const a = ids(m.renderSync(one).svg);
    const b = ids(m.renderSync(two).svg);
    expect(a.length).toBeGreaterThan(0);
    expect(a.filter((id) => b.includes(id))).toEqual([]);
    expect(a[0]).toMatch(/^mermaid-[0-9a-z]+-title$/);
    // Same input, same options: byte-identical output, also from a fresh instance.
    expect(m.renderSync(one).svg).toBe(m.renderSync(one).svg);
    const fresh = createMermaid();
    await fresh.prepare(one);
    expect(fresh.renderSync(one).svg).toBe(m.renderSync(one).svg);
    // Different resolved options give a different prefix.
    const dark = { config: { theme: 'classic-dark' as const } };
    await m.prepare(one, dark);
    expect(ids(m.renderSync(one, dark).svg)[0]).not.toBe(a[0]);
  });

  it('throws NotLoadedError naming the diagram package before anything is loaded', () => {
    const m = createMermaid();
    const e = thrown(() => m.renderSync(FLOW));
    expect(e).toBeInstanceOf(NotLoadedError);
    expect(e.code).toBe('NOT_LOADED');
    expect((e as NotLoadedError).missing).toEqual([{ kind: 'diagram', name: 'flowchart' }]);
    expect(e.message).toContain('diagram "flowchart"');
  });

  it('throws NotLoadedError naming a registered layout engine that is not loaded', async () => {
    const m = createMermaid();
    m.registerLayoutLoaders([{ name: 'stub', loader: () => Promise.resolve(layered) }]);
    await m.preload({ types: ['flowchart'] });
    const e = thrown(() => m.renderSync(FLOW, { config: { layout: 'stub' } }));
    expect((e as NotLoadedError).missing).toEqual([{ kind: 'layout', name: 'stub' }]);
  });

  it('draws with stand-ins and a warning when placeholders are allowed', async () => {
    const m = createMermaid();
    m.registerLayoutLoaders([{ name: 'stub', loader: () => Promise.resolve(layered) }]);
    await m.preload({ types: ['flowchart'] });
    const result = m.renderSync(FLOW, { config: { layout: 'stub' }, placeholders: true });
    expect(result.svg).toContain('<svg');
    expect(result.warnings.map((w) => w.code)).toEqual(['PLACEHOLDER']);
    expect(result.warnings[0]!.message).toContain('layout "stub"');

    const empty = createMermaid().renderSync(FLOW, { placeholders: true });
    expect(empty.diagramType).toBe('flowchart-v2');
    expect(empty.warnings.map((w) => w.code)).toEqual(['PLACEHOLDER']);
    assertInert(empty.svg);
    expect(empty.svg).not.toMatch(/^<svg[^>]* id=/);
    const named = createMermaid().renderSync(FLOW, { id: 'host', placeholders: true });
    expect(named.svg).toMatch(/^<svg[^>]* id="host"/);
  });

  it('lists a theme that is not loaded yet, and loads it in prepare', async () => {
    const m = createMermaid();
    await m.preload({ types: ['flowchart-v2'] });
    const text = '---\nconfig:\n  theme: forest\n---\nflowchart LR\n  A --> B';
    const e = thrown(() => m.renderSync(text));
    expect((e as NotLoadedError).missing).toEqual([{ kind: 'theme', name: 'forest' }]);
    await m.prepare(text);
    expect(m.renderSync(text).svg).toContain('<svg');
  });

  it('reports which formats a type supports (R-ASCII-5)', () => {
    expect(mermaid.supportsFormat('flowchart-v2', 'svg')).toBe(true);
    expect(mermaid.supportsFormat('flowchart', 'ascii')).toBe(true);
    expect(mermaid.supportsFormat('zenuml', 'svg')).toBe(true);
    expect(mermaid.supportsFormat('notADiagram', 'svg')).toBe(false);
  });
});

describe('the removed `discovery` key (#1592)', () => {
  const codes = async (key: string) => {
    const text = `---\nconfig:\n  ${key}: false\n---\nflowchart LR\n  A --> B\n`;
    const { warnings } = await createMermaid().render('x', text);
    return warnings.map((w) => [w.code, (w as { path?: string }).path]);
  };

  it('is an unknown key in diagram text, like any other', async () => {
    expect(await codes('discovery')).toEqual([['CONFIG_UNKNOWN_KEY', 'discovery']]);
    expect(await codes('noSuchKey')).toEqual([['CONFIG_UNKNOWN_KEY', 'noSuchKey']]);
  });

  it('is an unknown key in initialize(), like any other', async () => {
    const site = async (key: string) => {
      const m = createMermaid();
      m.initialize({ [key]: false });
      return (await m.render('x', 'flowchart LR\n  A --> B\n')).warnings.map((w) => w.code);
    };
    expect(await site('discovery')).toEqual(await site('noSuchKey'));
  });
});

describe('initialize and concurrency (R-ARCH-4, R-ARCH-5, D72)', () => {
  const themed = (theme: string, n: number): string =>
    `---\nconfig:\n  theme: ${theme}\n---\nflowchart LR\n  A${n} --> B${n}{choice}\n  B${n} --> C${n}`;

  it('gives interleaved renders with different themes the bytes of sequential renders', async () => {
    const m = createMermaid();
    const themes = ['redux', 'dark', 'forest', 'neutral', 'base', 'default', 'auto'];
    const jobs = themes.flatMap((t, i) => [themed(t, i), themed(t, i + 10)]);
    const sequential: string[] = [];
    for (const j of jobs) sequential.push((await m.render('c', j)).svg);
    const fresh = createMermaid();
    const interleaved = await Promise.all(jobs.map((j) => fresh.render('c', j)));
    expect(interleaved.map((r) => r.svg)).toEqual(sequential);
    expect(new Set(sequential).size).toBe(jobs.length);
  });

  it('keeps the defaults snapshot a render started with when initialize() runs during it', async () => {
    const m = createMermaid();
    m.initialize({ theme: 'classic-dark' });
    const expected = (await m.render('i', FLOW)).svg;
    const inFlight = m.render('i', FLOW);
    m.initialize({ theme: 'forest' });
    expect((await inFlight).svg).toBe(expected);
    expect((await m.render('i', FLOW)).svg).not.toBe(expected);
  });

  it('replaces the defaults on each initialize(), as v12 did', async () => {
    const m = createMermaid();
    m.initialize({ flowchart: { useMaxWidth: false } });
    expect((await m.render('i', FLOW)).svg).not.toContain('max-width');
    m.initialize({});
    expect((await m.render('i', FLOW)).svg).toContain('max-width');
  });

  it('treats a missing or non-object initialize() input as {}, matching cdn.ts and v12', async () => {
    const m = createMermaid();
    for (const bad of [undefined, null, [], 'dark', 42]) {
      m.initialize({ flowchart: { useMaxWidth: false } });
      expect(() =>
        m.initialize(bad as unknown as Parameters<typeof m.initialize>[0])
      ).not.toThrow();
      expect((await m.render('i', FLOW)).svg).toContain('max-width');
    }
    m.initialize({ flowchart: { useMaxWidth: false } });
    m.initialize();
    expect((await m.render('i', FLOW)).svg).toContain('max-width');
  });

  it('freezes the resolved config', async () => {
    const { config } = await prepare(FLOW);
    expect(() => {
      (config as { theme?: string }).theme = 'classic-dark';
    }).toThrow(TypeError);
  });
});

describe('config sources', () => {
  it('moves an init directive `config` key into the diagram section, as v12 did', async () => {
    const svg = (
      await render('x', '%%{init: {"config": {"useMaxWidth": false}}}%%\nflowchart LR\n  A --> B')
    ).svg;
    expect(svg).not.toContain('max-width');
    const parsed = await parse('%%{init: {"config": {"useMaxWidth": false}}}%%\nflowchart LR\n  A');
    expect(parsed.config).toEqual({ flowchart: { useMaxWidth: false } });
  });

  it('returns config warnings: secure keys from diagram text are refused', async () => {
    const { warnings } = await render(
      'x',
      '---\nconfig:\n  securityLevel: loose\n  nope: 1\n---\nflowchart LR\n  A --> B'
    );
    expect(warnings).toEqual([
      expect.objectContaining({
        code: 'CONFIG_SECURE_KEY',
        path: 'securityLevel',
        source: 'frontMatter',
      }),
      expect.objectContaining({ code: 'CONFIG_UNKNOWN_KEY', path: 'nope', source: 'frontMatter' }),
    ]);
  });

  it('reads inheritDir from config into the parser', async () => {
    const text = 'flowchart LR\n  subgraph S\n    A --> B\n  end';
    const plain = await createMermaid().prepare(text);
    const m = createMermaid();
    m.initialize({ flowchart: { inheritDir: true } });
    const inherited = await m.prepare(text);
    const dir = (p: typeof plain) =>
      (p.parse.model as { subgraphs: { dir?: string }[] }).subgraphs[0]!.dir;
    expect(dir(plain)).toBeUndefined();
    expect(dir(inherited)).toBe('LR');
  });

  it('uses a font family from initialize() for drawing and measuring', async () => {
    const m = createMermaid();
    // A family with a built-in table of its own: Verdana's is opt-in since D895.
    m.initialize({ fontFamily: '"Courier New"' });
    const text = 'flowchart LR\n  A -- WWWWWWWW --> B';
    const wide = await m.render('f', text);
    const base = await createMermaid().render('f', text);
    expect(wide.svg).toContain('Courier New');
    expect(wide.width).not.toBe(base.width);
  });
});

describe('securityLevel (R-SEC-4, R-SEC-6, D854)', () => {
  const text = [
    'flowchart TD',
    '  A --> B --> C --> D',
    '  click A "https://example.com"',
    '  click B "http://example.com/b"',
    '  click C "mailto:a@example.com"',
    '  click D "/docs/d"',
  ].join('\n');
  const hrefs = (svg: string): string[] =>
    [...svg.matchAll(/<a href="([^"]*)"/g)].map((m) => m[1]!);
  const imageHrefs = (svg: string): string[] =>
    [...svg.matchAll(/<image href="([^"]*)"/g)].map((m) => m[1]!);

  it('defaults to strict when unset: allows http, https, mailto and relative links with no warning', async () => {
    const result = await createMermaid().render('s', text);
    expect(hrefs(result.svg)).toEqual([
      'https://example.com',
      'http://example.com/b',
      'mailto:a@example.com',
      '/docs/d',
    ]);
    expect(result.warnings).toEqual([]);
  });

  it('allows http, https, mailto and relative links under explicit strict with no warning', async () => {
    const m = createMermaid();
    m.initialize({ securityLevel: 'strict' });
    const result = await m.render('s', text);
    expect(hrefs(result.svg)).toEqual([
      'https://example.com',
      'http://example.com/b',
      'mailto:a@example.com',
      '/docs/d',
    ]);
    expect(result.warnings).toEqual([]);
  });

  it('resolves loose with no SECURITY_LEVEL warning and keeps links', async () => {
    const m = createMermaid();
    m.initialize({ securityLevel: 'loose' });
    const result = await m.render('s', text);
    expect(hrefs(result.svg)).toEqual([
      'https://example.com',
      'http://example.com/b',
      'mailto:a@example.com',
      '/docs/d',
    ]);
    expect(result.warnings).toEqual([]);
  });

  it('refuses absolute links and external images under stricter while allowing relative URLs and raster data: images', async () => {
    const PNG = 'data:image/png;base64,iVBORw0KGgo=';
    const JPEG = 'data:image/jpeg;base64,/9j/4AAQ';
    const GIF = 'data:image/gif;base64,R0lGODlh';
    const WEBP = 'data:image/webp;base64,UklG';
    const imgText = [
      'flowchart TD',
      `  A@{ img: "https://example.com/a.png", label: "ext" }`,
      `  B@{ img: "/local/b.png", label: "rel" }`,
      `  C@{ img: "${PNG}", label: "png" }`,
      `  D@{ img: "${JPEG}", label: "jpeg" }`,
      `  E@{ img: "${GIF}", label: "gif" }`,
      `  F@{ img: "${WEBP}", label: "webp" }`,
    ].join('\n');

    const m = createMermaid();
    m.initialize({ securityLevel: 'stricter' });

    const links = await m.render('s', text);
    expect(hrefs(links.svg)).toEqual(['/docs/d']);
    expect(links.warnings.map((w) => w.code)).toEqual([
      'URL_REFUSED',
      'URL_REFUSED',
      'URL_REFUSED',
    ]);

    const imgs = await m.render('i', imgText);
    expect(imageHrefs(imgs.svg)).toEqual(['/local/b.png', PNG, JPEG, GIF, WEBP]);
    expect(imgs.warnings.map((w) => w.code)).toEqual(['URL_REFUSED']);
  });

  it('refuses data:image/svg+xml at every security level', async () => {
    const svgImg = 'flowchart TD\n  A@{ img: "data:image/svg+xml;base64,PHN2Zz4=", label: "x" }';
    for (const securityLevel of ['loose', 'strict', 'stricter'] as const) {
      const m = createMermaid();
      m.initialize({ securityLevel });
      const result = await m.render('i', svgImg);
      expect(imageHrefs(result.svg), securityLevel).toEqual([]);
      expect(
        result.warnings.map((w) => w.code),
        securityLevel
      ).toEqual(['URL_REFUSED']);
    }
  });

  it('maps antiscript, sandbox, retired default, and unknown values to strict with one SECURITY_LEVEL warning', async () => {
    for (const level of ['antiscript', 'sandbox', 'default', 'unknown'] as const) {
      const m = createMermaid();
      m.initialize({ securityLevel: level as 'strict' });
      const result = await m.render('s', text);
      expect(hrefs(result.svg), level).toEqual([
        'https://example.com',
        'http://example.com/b',
        'mailto:a@example.com',
        '/docs/d',
      ]);
      expect(
        result.warnings.map((w) => w.code),
        level
      ).toEqual(['SECURITY_LEVEL']);
    }
  });

  it('prevents diagram text from raising securityLevel via front matter or directives', async () => {
    const m = createMermaid();
    m.initialize({ securityLevel: 'stricter' });
    const fm = `---\nconfig:\n  securityLevel: loose\n---\n${text}`;
    const dir = `%%{init: {"securityLevel": "strict"}}%%\n${text}`;
    // The block after a document-start marker is config too (D894).
    const marker = `---\n---\nconfig:\n  securityLevel: loose\n---\n${text}`;
    for (const src of [fm, dir, marker]) {
      const result = await m.render('s', src);
      expect(hrefs(result.svg)).toEqual(['/docs/d']);
      expect(result.warnings.map((w) => w.code)).toContain('CONFIG_SECURE_KEY');
    }
  });
});

describe('layout engines (R-LAYOUT-2)', () => {
  it('selects a stub engine registered with registerLayoutLoaders through `layout:`', async () => {
    const seen: LayoutGraph[] = [];
    const stub: LayoutEngine = (graph, ctx) => {
      seen.push(graph);
      const laid = layered(graph, ctx);
      return { ...laid, width: laid.width + 1000 };
    };
    const m = createMermaid();
    m.registerLayoutLoaders([{ name: 'stub', loader: () => Promise.resolve({ layout: stub }) }]);
    const plain = await m.render('l', FLOW);
    expect(seen).toHaveLength(0);
    const viaStub = await m.render('l', `---\nconfig:\n  layout: stub\n---\n${FLOW}`);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.nodes.map((n) => n.id)).toEqual(['A', 'B']);
    expect(viaStub.width).toBe(plain.width + 1000);
  });

  it('maps the v12 name dagre to the built-in engine without a warning', async () => {
    const plain = await render('l', FLOW);
    const r = await render('l', `---\nconfig:\n  layout: dagre\n---\n${FLOW}`);
    expect(r.warnings).toEqual([]);
    expect(r.svg).toBe(plain.svg);
  });

  it('draws an ELK name with layered and one ELK_NOT_INSTALLED warning without the plugin (D173)', async () => {
    const plain = await render('l', FLOW);
    for (const name of ['elk', 'elk.layered', 'elk.stress', 'elk.radial', 'elk.anything']) {
      const r = await render('l', `---\nconfig:\n  layout: ${name}\n---\n${FLOW}`);
      expect(r.warnings).toHaveLength(1);
      expect(r.warnings[0]!.code).toBe('ELK_NOT_INSTALLED');
      expect(r.warnings[0]!.message).toContain('@mermaid-js/layout-elk');
      expect(r.warnings[0]!.message).toContain(`"${name}"`);
      expect(r.width).toBe(plain.width);
    }
  });

  it('warns ELK_NOT_INSTALLED once for the flowchart-elk header without the plugin (D173)', async () => {
    const text = `flowchart-elk LR\n  A[Start] --> B(End)\n`;
    expect((await render('l', text)).warnings.map((w) => w.code)).toEqual(['ELK_NOT_INSTALLED']);
    expect(renderSync(text).warnings.map((w) => w.code)).toEqual(['ELK_NOT_INSTALLED']);
  });

  it('draws tidy-tree with layered and one TIDY_TREE_NOT_INSTALLED warning without the plugin (D888)', async () => {
    const plain = await render('l', FLOW);
    const text = `---\nconfig:\n  layout: tidy-tree\n---\n${FLOW}`;
    const r = await render('l', text);
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]!.code).toBe('TIDY_TREE_NOT_INSTALLED');
    expect(r.warnings[0]!.message).toContain('@mermaid-js/layout-tidy-tree');
    expect(r.warnings[0]!.message).toContain('"tidy-tree"');
    expect(r.warnings[0]!.message).toContain('layered');
    expect(r.width).toBe(plain.width);
    expect(renderSync(text).warnings.map((w) => w.code)).toEqual(['TIDY_TREE_NOT_INSTALLED']);
  });

  it('draws grid with layered and one GRID_NOT_INSTALLED warning without the plugin (#1711)', async () => {
    const plain = await render('l', FLOW);
    const text = `---\nconfig:\n  layout: grid\n---\n${FLOW}`;
    const r = await render('l', text);
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]!.code).toBe('GRID_NOT_INSTALLED');
    expect(r.warnings[0]!.message).toContain('@mermaid-js/layout-grid');
    expect(r.warnings[0]!.message).toContain('"grid"');
    expect(r.warnings[0]!.message).toContain('layered');
    expect(r.width).toBe(plain.width);
    expect(renderSync(text).warnings.map((w) => w.code)).toEqual(['GRID_NOT_INSTALLED']);
  });

  // D174: `@{ algorithm }` reaches the engine (LayoutGroup.algorithm) but is not applied yet.
  const GROUPS =
    'flowchart TD\n  subgraph g1\n    a --> b\n  end\n  subgraph g2\n    c --> d\n  end\n  g1@{ algorithm: elk.box }\n  g2@{ algorithm: elk.rectpacking }\n';
  const elkStandIn = () => {
    const m = createMermaid();
    m.registerLayoutLoaders([{ name: 'elk', loader: () => Promise.resolve(layered) }]);
    return m;
  };

  it('warns ELK_ALGORITHM_IGNORED once per render when an ELK layout meets @{ algorithm }', async () => {
    const text = `---\nconfig:\n  layout: elk\n---\n${GROUPS}`;
    const m = elkStandIn();
    for (let i = 0; i < 2; i++) {
      const r = await m.render('l', text);
      expect(r.warnings.map((w) => w.code)).toEqual(['ELK_ALGORITHM_IGNORED']);
      expect(r.warnings[0]!.message).toContain('elk.box, elk.rectpacking');
    }
    expect(m.renderSync(text).warnings.map((w) => w.code)).toEqual(['ELK_ALGORITHM_IGNORED']);
    // Without the plugin, or with it and a name it lacks, layered draws everything: only the
    // layout warning, no ELK_ALGORITHM_IGNORED.
    expect((await render('l', text)).warnings.map((w) => w.code)).toEqual(['ELK_NOT_INSTALLED']);
    const unknown = `---\nconfig:\n  layout: elk.nope\n---\n${GROUPS}`;
    expect((await m.render('l', unknown)).warnings.map((w) => w.code)).toEqual(['LAYOUT_UNKNOWN']);
  });

  it('says nothing about @{ algorithm } for a layout that is not ELK, or groups without it', async () => {
    const m = elkStandIn();
    expect((await m.render('l', GROUPS)).warnings).toEqual([]);
    expect((await m.render('l', `---\nconfig:\n  layout: elk\n---\n${FLOW}`)).warnings).toEqual([]);
  });

  it('runs a layout loader’s extension only on renders laid out by one of its names (D174)', async () => {
    const seen: string[] = [];
    const extension: ExtensionPlugin = {
      id: 'spy-layout',
      postLayout: (laidOut, ctx) => (seen.push(`layout ${String(ctx.config.layout)}`), laidOut),
      postRender: (_tree, ctx) => void seen.push(`render ${String(ctx.config.layout)}`),
    };
    const m = createMermaid();
    const loader = () => Promise.resolve(layered);
    m.registerLayoutLoaders([
      { name: 'one', loader, extension },
      { name: 'two', loader, extension },
    ]);
    const two = `---\nconfig:\n  layout: two\n---\n${FLOW}`;
    await m.render('l', two);
    await m.prepare(two);
    m.renderSync(two);
    expect(seen).toEqual(['layout two', 'render two', 'layout two', 'render two']);
    // A `layered` render does not run it, so it keeps the stream writer and draws as before.
    seen.length = 0;
    const plain = await createMermaid().render('l', FLOW);
    expect((await m.render('l', FLOW)).svg).toBe(plain.svg);
    expect(m.renderSync(FLOW, { id: 'l' }).svg).toBe(plain.svg);
    expect(seen).toEqual([]);
    // Nor a diagram that lays out no graph, whatever `layout` says.
    await m.render('l', `---\nconfig:\n  layout: two\n---\nsequenceDiagram\n  A->>B: hi\n`);
    expect(seen).toEqual([]);
    // Another layout name registered without an extension takes the name back.
    m.registerLayoutLoaders([{ name: 'two', loader }]);
    await m.render('l', two);
    expect(seen).toEqual([]);
    await m.render('l', `---\nconfig:\n  layout: one\n---\n${FLOW}`);
    expect(seen).toEqual(['layout one', 'render one']);
    expect(() =>
      m.registerLayoutLoaders([{ name: 'bad', loader, extension: { id: '' } as ExtensionPlugin }])
    ).toThrow(TypeError);
  });

  it('does not take a name that only starts with elk for an ELK name', async () => {
    const r = await render('l', `---\nconfig:\n  layout: elkish\n---\n${FLOW}`);
    expect(r.warnings.map((w) => w.code)).toEqual(['LAYOUT_UNKNOWN']);
  });

  it('passes RenderOptions.availableWidth to the engine, which fits the drawing (R-LAYOUT-5)', async () => {
    const seen: (number | undefined)[] = [];
    const spy: LayoutEngine = (graph, ctx) => {
      seen.push(graph.availableWidth);
      return layered(graph, ctx);
    };
    const m = createMermaid();
    m.registerLayoutLoaders([{ name: 'spy', loader: () => Promise.resolve(spy) }]);
    const wide = 'flowchart LR\n  A[Alpha node] --> B[Bravo node] --> C[Charlie node] --> D[Delta]';
    const text = `---\nconfig:\n  layout: spy\n---\n${wide}`;
    await m.prepare(text);
    const free = m.renderSync(text);
    const fitted = m.renderSync(text, { availableWidth: 200 });
    expect(seen).toEqual([undefined, 200]);
    expect(free.width).toBeGreaterThan(200);
    expect(fitted.width).toBeLessThanOrEqual(200);
  });

  it('parses once for prepare + renderSync with the same per-call options object', async () => {
    const m = createMermaid();
    await m.preload({ types: ['flowchart'] });
    const options = { config: { theme: 'classic' as const } };
    const first = await m.prepare(FLOW, options);
    m.renderSync(FLOW, options);
    // Each prepare() hands out its own full parse; the cached analysis it comes from is shared.
    expect((await m.prepare(FLOW, options)).config).toBe(first.config);
  });

  it('falls back to the built-in engine with a warning for an unknown name', async () => {
    const r = await render('l', `---\nconfig:\n  layout: nope\n---\n${FLOW}`);
    expect(r.warnings.map((w) => w.code)).toEqual(['LAYOUT_UNKNOWN']);
  });
});

describe('measurer selection (R-TEXT-5, R-TEXT-7)', () => {
  it('uses an integrator measurer', async () => {
    const widths: string[] = [];
    const m = createMermaid();
    m.initialize({
      measurer: {
        id: 'fixed',
        width: (text) => {
          widths.push(text);
          return text.length * 100;
        },
        metrics: () => ({ ascent: 10, descent: 4, lineHeight: 14 }),
      },
    });
    const custom = await m.render('m', FLOW);
    expect(widths).toContain('Start');
    // Unbroken words wider than the wrapping width widen the node (D852).
    expect(custom.width).toBeGreaterThan((await render('m', FLOW)).width);
  });

  it('ignores an integrator measurer under deterministic: true', async () => {
    const m = createMermaid();
    m.initialize({
      deterministic: true,
      measurer: {
        id: 'fixed',
        width: (t) => t.length * 100,
        metrics: () => ({ ascent: 10, descent: 4, lineHeight: 14 }),
      },
    });
    expect((await m.render('m', FLOW)).svg).toBe((await render('m', FLOW)).svg);
  });

  it('is deterministic without a canvas: the same input gives the same bytes', async () => {
    const m = createMermaid();
    m.initialize({ deterministic: true });
    expect((await m.render('d', FLOW)).svg).toBe((await createMermaid().render('d', FLOW)).svg);
  });
});

describe('plugins and v12 leftovers (R-API-3, R-API-4, R-PLUG-6)', () => {
  it('registers a third-party diagram, detected after the first-party types', async () => {
    const m = createMermaid();
    await m.registerPlugins([
      {
        id: 'hello',
        detector: (text: string) => text.trimStart().startsWith('hello'),
        loader: async () => ({
          id: 'hello',
          layoutKind: 'custom' as const,
          detector: () => true,
          parse: (text: string) => ({
            model: text.trim(),
            ast: { id: 'hello', type: 'Hello', range: { start: 0, end: text.length } },
            diagnostics: [],
            symbols: [],
            statements: [],
          }),
          render: (model: unknown, _l: unknown, _ctx: unknown, w: SvgWriter) => {
            w.open('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [0, 0, 10, 20] });
            w.open('text');
            w.text(String(model));
            w.close();
            w.close();
          },
        }),
      },
    ]);
    expect(m.detectType('hello world')).toBe('hello');
    expect(m.detectType('graph TD\n hello')).toBe('flowchart-v2');
    const r = await m.render('h', 'hello world');
    expect(r).toMatchObject({ diagramType: 'hello', width: 10, height: 20, warnings: [] });
    expect(r.svg).toContain('<text>hello world</text>');
  });

  it('detects a lazy third-party diagram without calling its loader', async () => {
    const m = createMermaid();
    await m.registerPlugins([
      {
        id: 'custom-plugin',
        detector: (text: string) => /^\s*customDiagram/.test(text),
        loader: async () => {
          throw new Error('not loaded by detectType');
        },
      },
    ]);
    expect(m.detectType('customDiagram\n  A.method()\n')).toBe('custom-plugin');
  });

  it('says registerIconPacks has no effect while no extension claims icons (D299)', async () => {
    const m = createMermaid();
    m.registerIconPacks([
      { name: 'logos', loader: () => Promise.resolve({ prefix: 'x', icons: {} }) },
    ]);
    const r = await m.render('i', FLOW);
    expect(r.warnings.map((w) => w.code)).toEqual(['ICON_PACKS_UNSUPPORTED']);
  });

  it('passes a failed parse to the deprecated parse error handler as a MermaidError', async () => {
    const m = createMermaid();
    const seen: unknown[] = [];
    m.setParseErrorHandler((e) => seen.push(e));
    await rejection(m.parse('flowchart TD\n  A[x'));
    expect(seen).toHaveLength(1);
    expect(seen[0]).toBeInstanceOf(MermaidError);
    expect(await m.parse('flowchart TD\n  A[x', { suppressErrors: true })).toBe(false);
    expect(seen).toHaveLength(1);
  });

  it('passes a failed render to the parse error handler, the error it rejects with (#757)', async () => {
    const m = createMermaid();
    const seen: unknown[] = [];
    m.setParseErrorHandler((e) => seen.push(e));
    const error = await rejection(m.render('x', 'flowchart TD\n  A[x'));
    expect(seen).toEqual([error]);
    expect(error).toBeInstanceOf(MermaidError);
    await m.render('y', 'flowchart TD\n  A');
    expect(seen).toHaveLength(1);
  });

  it('reads v12 mermaid.parseError, the same hook as setParseErrorHandler (#757)', async () => {
    const m = createMermaid();
    expect(m.parseError).toBeUndefined();
    const seen: [string, MermaidError][] = [];
    m.parseError = (e) => seen.push(['property', e]);
    await rejection(m.parse('flowchart TD\n  A[x'));
    await rejection(m.render('x', 'flowchart TD\n  A[x'));
    expect(seen.map(([via]) => via)).toEqual(['property', 'property']);
    const handler = (e: MermaidError): void => void seen.push(['set', e]);
    m.setParseErrorHandler(handler);
    expect(m.parseError).toBe(handler);
    m.parseError = undefined;
    await rejection(m.parse('flowchart TD\n  A[x'));
    expect(seen).toHaveLength(2);
  });

  it('lists v12 detectors with getRegisteredDiagramsMetadata, a registered one last (#764, D643)', async () => {
    const m = createMermaid();
    const ids = () => m.getRegisteredDiagramsMetadata().map((d) => d.id);
    expect(ids().slice(0, 4)).toEqual(['error', '---', 'flowchart-elk', 'mindmap']);
    expect(ids()).toContain('flowchart-v2');
    await m.registerPlugins([
      { id: 'hello', detector: () => false, loader: () => Promise.reject(new Error('unused')) },
    ]);
    expect(ids().at(-1)).toBe('hello');
    expect(m.getRegisteredDiagramsMetadata()[0]).toEqual({ id: 'error' });
  });
  it('parse() resolves the v12 diagram type and the text config', async () => {
    expect(await parse('---\nconfig:\n  theme: classic-dark\n---\ngraph TD\n  A')).toEqual({
      diagramType: 'flowchart-v2',
      config: { theme: 'classic-dark' },
      warnings: [],
    });
  });
});

describe('v12 init() and startOnLoad (#764, D643)', () => {
  /** A stand-in `document` for `run()`: no `.mermaid` element, every query recorded. */
  function fakeDocument(): string[] {
    const queries: string[] = [];
    const g = globalThis as { document?: unknown };
    g.document = { querySelectorAll: (q: string) => (queries.push(q), []) };
    return queries;
  }
  afterEach(() => {
    delete (globalThis as { document?: unknown }).document;
  });

  it('init(config, selector) initializes, then runs over the selector', async () => {
    const queries = fakeDocument();
    const m = createMermaid();
    await m.init({ theme: 'classic-dark' }, '.diagram');
    expect(queries).toEqual(['.diagram']);
    expect((await m.parse(FLOW)).diagramType).toBe('flowchart-v2');
    const dark = createMermaid();
    dark.initialize({ theme: 'classic-dark' });
    expect((await m.render('a', FLOW)).svg).toBe((await dark.render('a', FLOW)).svg);
    await m.init();
    expect(queries).toEqual(['.diagram', '.mermaid']);
  });

  it('init(config, element | list) runs over those nodes without a query', async () => {
    const queries = fakeDocument();
    const seen: unknown[] = [];
    // Already processed, so run() skips each one after reading the attribute.
    const node = (): HTMLElement =>
      ({ nodeType: 1, getAttribute: (a: string) => (seen.push(a), 'true') }) as never;
    const m = createMermaid();
    await m.init(undefined, node());
    await m.init(undefined, [node(), node()]);
    expect(queries).toEqual([]);
    expect(seen).toEqual(['data-processed', 'data-processed', 'data-processed']);
  });

  it('defaults startOnLoad to false on npm and runs contentLoaded() only when opted in (D913, D643)', async () => {
    const queries = fakeDocument();
    const m = createMermaid();
    expect(m.startOnLoad).toBe(false);
    m.contentLoaded();
    m.initialize({ theme: 'dark' });
    m.contentLoaded();
    expect(queries).toEqual([]);

    m.initialize({ startOnLoad: true });
    expect(m.startOnLoad).toBe(true);
    m.startOnLoad = false;
    m.contentLoaded();
    expect(queries).toEqual([]);
    m.startOnLoad = true;
    m.contentLoaded();
    expect(queries).toEqual(['.mermaid']);

    m.initialize({ startOnLoad: false });
    expect(m.startOnLoad).toBe(false);
    m.contentLoaded();
    expect(queries).toEqual(['.mermaid']);

    // Assigning mermaid.startOnLoad = true re-enables it even after initialize({ startOnLoad: false }).
    m.startOnLoad = true;
    expect(m.startOnLoad).toBe(true);
    m.contentLoaded();
    expect(queries).toEqual(['.mermaid', '.mermaid']);
  });

  it('snapshots live node collections in run() so DOM mutations do not skip later hosts', async () => {
    const g = globalThis as { document?: unknown };
    const prevDoc = g.document;
    g.document = {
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
    };
    try {
      const live: HTMLElement[] = [];
      const makeHost = (src: string): HTMLElement => {
        const attrs = new Map<string, string>();
        let html = src;
        return {
          get innerHTML() {
            return html;
          },
          set innerHTML(v: string) {
            html = v;
            // Simulate a live HTMLCollection gaining the inserted `<svg class="mermaid">`.
            const svgEl = {
              getAttribute: () => null,
              setAttribute: () => undefined,
              closest: () => ({}),
            } as unknown as HTMLElement;
            live.splice(1, 0, svgEl);
          },
          getAttribute: (k: string) => attrs.get(k) ?? null,
          setAttribute: (k: string, v: string) => void attrs.set(k, v),
          closest: () => null,
        } as unknown as HTMLElement;
      };
      const hostA = makeHost(FLOW);
      const hostB = makeHost(FLOW);
      live.push(hostA, hostB);
      const m = createMermaid();
      await m.run({ nodes: live });
      expect(hostA.innerHTML).toContain('<svg');
      expect(hostB.innerHTML).toContain('<svg');
    } finally {
      g.document = prevDoc;
    }
  });

  it('registers no load listener on import from npm, and attaches one on initialize({ startOnLoad: true }) (D913)', async () => {
    const g = globalThis as { window?: unknown; document?: unknown };
    const added: { type: string; fn: () => void }[] = [];
    const removed: { type: string; fn: () => void }[] = [];
    const queries = fakeDocument();
    g.document = { ...(g.document as object), readyState: 'loading' };
    g.window = {
      addEventListener: (type: string, fn: () => void) => void added.push({ type, fn }),
      removeEventListener: (type: string, fn: () => void) => void removed.push({ type, fn }),
    };
    try {
      vi.resetModules();
      const entry = await import('./index.ts');
      expect(entry.default.startOnLoad).toBe(false);
      expect(added).toEqual([]);

      entry.initialize({ theme: 'dark' });
      expect(added).toEqual([]);

      entry.initialize({ startOnLoad: true });
      entry.initialize({ startOnLoad: true, theme: 'dark' });
      expect(added).toHaveLength(1);
      expect(added[0]!.type).toBe('load');

      added[0]!.fn();
      expect(queries).toEqual(['.mermaid']);

      entry.initialize({ startOnLoad: false });
      expect(removed).toEqual(added);
    } finally {
      delete g.window;
    }
  });

  it('schedules contentLoaded() on initialize({ startOnLoad: true }) when the page is already complete (D913)', async () => {
    const g = globalThis as { window?: unknown; document?: unknown };
    const added: unknown[] = [];
    const queries = fakeDocument();
    g.document = { ...(g.document as object), readyState: 'complete' };
    g.window = {
      addEventListener: (_type: string, fn: unknown) => void added.push(fn),
      removeEventListener: () => undefined,
    };
    try {
      const m = createMermaid();
      m.initialize({ startOnLoad: true });
      m.initialize({ startOnLoad: true });
      expect(added).toEqual([]);
      await Promise.resolve();
      expect(queries).toEqual(['.mermaid']);

      // Turning it off before the microtask runs cancels the run.
      const m2 = createMermaid();
      m2.initialize({ startOnLoad: true });
      m2.initialize({ startOnLoad: false });
      await Promise.resolve();
      expect(queries).toEqual(['.mermaid']);
    } finally {
      delete g.window;
    }
  });

  it('attaches and detaches the load listener when startOnLoad property is assigned (D913, D643)', () => {
    const g = globalThis as { window?: unknown; document?: unknown };
    const added: { type: string; fn: () => void }[] = [];
    const removed: { type: string; fn: () => void }[] = [];
    const queries = fakeDocument();
    g.document = { ...(g.document as object), readyState: 'loading' };
    g.window = {
      addEventListener: (type: string, fn: () => void) => void added.push({ type, fn }),
      removeEventListener: (type: string, fn: () => void) => void removed.push({ type, fn }),
    };
    try {
      const m = createMermaid();
      expect(added).toEqual([]);

      m.startOnLoad = true;
      expect(m.startOnLoad).toBe(true);
      expect(added).toHaveLength(1);
      expect(added[0]!.type).toBe('load');

      added[0]!.fn();
      expect(queries).toEqual(['.mermaid']);

      m.startOnLoad = false;
      expect(m.startOnLoad).toBe(false);
      expect(removed).toEqual(added);
    } finally {
      delete g.window;
    }
  });
});

describe('no console output (R-ERR-4)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('writes nothing to the console, also for warnings and errors', async () => {
    const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map((k) =>
      vi.spyOn(console, k).mockImplementation(() => {})
    );
    const m = createMermaid();
    m.initialize({ securityLevel: 'sandbox', theme: 'nope' as 'dark' });
    m.registerIconPacks([{ name: 'logos', icons: { prefix: 'logos', icons: {} } }]);
    const r = await m.render(
      'q',
      '---\nconfig:\n  layout: nope\n  foo: 1\n---\nflowchart TD\n  A --> B\n  style A cursor:pointer\n  click A "javascript:x"'
    );
    expect(r.warnings.length).toBeGreaterThan(4);
    await rejection(m.render('q', 'flowchart TD\n  A['));
    await rejection(m.render('q', 'not a diagram'));
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});

describe('determinism key (R-ARCH-6, D77)', () => {
  it('includes the unit profile id, leaving px ids as they were', () => {
    const px = defaultIdPrefix('flowchart TD\n  A', {}, {}, pxProfile);
    expect(px).toBe('mermaid-1uh2sg');
    expect(defaultIdPrefix('flowchart TD\n  A', {}, {}, cellProfile())).not.toBe(px);
  });
});

describe('synchronous entry-point timing (A1 regressions)', () => {
  const customPlugin = (id: string, onRender?: (text: string) => void) => ({
    id,
    layoutKind: 'custom' as const,
    detector: (text: string) => text.trimStart().startsWith(id),
    parse: (text: string) => ({
      model: text.trim(),
      ast: { id, type: 'Text', range: { start: 0, end: text.length } },
      diagnostics: [],
      symbols: [],
      statements: [],
    }),
    render: (
      model: string,
      _l: undefined,
      _ctx: unknown,
      w: {
        open(tag: string, attrs?: Record<string, unknown>): void;
        text(s: string): void;
        close(): void;
      }
    ) => {
      onRender?.(model);
      w.open('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [0, 0, 10, 20] });
      w.open('text');
      w.text(model);
      w.close();
      w.close();
    },
  });

  const makeEl = (): HTMLElement =>
    ({
      innerHTML: '',
      getAttribute: () => null,
      setAttribute: () => undefined,
      closest: () => null,
    }) as unknown as HTMLElement;

  it('registerPlugins([eager]) unawaited is visible to renderSync after microtasks flush', async () => {
    vi.resetModules();
    const { createMermaid: freshCreateMermaid } = await import('./index.ts');
    const m = freshCreateMermaid();
    const pending = m.registerPlugins([customPlugin('synceager')]);
    await Promise.resolve();
    expect(m.renderSync('synceager hi').svg).toContain('synceager hi');
    await pending;
  });

  it('parse() snapshots site config synchronously before a following initialize()', async () => {
    const m = createMermaid();
    m.initialize({ maxTextSize: 5 });
    const p = m.parse(FLOW);
    m.initialize({ maxTextSize: 50000 });
    const err = await rejection(p);
    expect(err).toBeInstanceOf(MermaidError);
    expect(err.code).toBe('LIMIT');
  });

  it('run({ nodes: [] }) still resets the deterministicIds counter', async () => {
    const m = createMermaid();
    m.initialize({ deterministicIds: true });
    const first = m.mount(makeEl(), FLOW);
    const firstRes = await first.ready;
    expect(firstRes.svg).toContain('id="mermaid-0"');
    await m.run({ nodes: [] });
    const second = m.mount(makeEl(), FLOW);
    const secondRes = await second.ready;
    expect(secondRes.svg).toContain('id="mermaid-0"');
    first.destroy();
    second.destroy();
  });

  it('mount(el, t).destroy() resolves ready with a RenderResult', async () => {
    const m = createMermaid();
    await m.registerPlugins([customPlugin('mdestroy')]);
    const destroyed = m.mount(makeEl(), 'mdestroy a');
    destroyed.destroy();
    const destroyedResult = await destroyed.ready;
    expect(destroyedResult).toBeDefined();
    expect(destroyedResult.svg).toContain('<svg');
  });

  it('mount writes the same svg again after a write that threw', async () => {
    const m = createMermaid();
    m.initialize({ suppressErrorRendering: true });
    await m.registerPlugins([customPlugin('mstale')]);
    let html = '';
    let fail = true;
    const el = {
      getAttribute: () => null,
      setAttribute: () => undefined,
      closest: () => null,
      get innerHTML() {
        return html;
      },
      set innerHTML(v: string) {
        if (fail) {
          fail = false;
          throw new Error('write failed');
        }
        html = v;
      },
    } as unknown as HTMLElement;
    const mounted = m.mount(el, 'mstale a');
    await expect(mounted.ready).rejects.toThrow('write failed');
    await mounted.update('mstale a');
    expect(html).toContain('mstale a');
    mounted.destroy();
  });

  it('mount(el, a) followed immediately by update(b) does not render b twice', async () => {
    const m = createMermaid();
    const rendered: string[] = [];
    await m.registerPlugins([customPlugin('mcount', (text) => rendered.push(text))]);
    const updated = m.mount(makeEl(), 'mcount first');
    const updatedRes = await updated.update('mcount second');
    expect(updatedRes.svg).toContain('mcount second');
    expect(rendered).toEqual(['mcount second']);
    updated.destroy();
  });
});

describe('MermaidError.shortMessage through the public API (D947, #9346)', () => {
  it('returns diagnostics[0].message for syntax, semantic and parser-limit errors while preserving multi-line message', async () => {
    const syntax = await rejection(render('x', 'flowchart TD\n  A --> B\n  C[one\n'));
    expect(syntax.code).toBe('SYNTAX');
    expect(syntax.diagnostics.length).toBeGreaterThan(0);
    expect(syntax.shortMessage).toBe(syntax.diagnostics[0]!.message);
    expect(syntax.shortMessage).not.toMatch(/[\r\n]/);
    expect(syntax.message).toContain('\n');
    expect(syntax.message).toContain('3 |   C[one');

    const fromParse = await rejection(parse('flowchart TD\n  A --> B\n  C[one\n'));
    expect(fromParse.shortMessage).toBe(fromParse.diagnostics[0]!.message);
    expect(fromParse.message).toContain('\n');

    const semantic = await rejection(render('x', 'flowchart LR\n  A@{ shape: no-such-shape }\n'));
    expect(semantic.code).toBe('SEMANTIC');
    expect(semantic.diagnostics.length).toBeGreaterThan(0);
    expect(semantic.shortMessage).toBe(semantic.diagnostics[0]!.message);
    expect(semantic.shortMessage).not.toMatch(/[\r\n]/);
    expect(semantic.message).toContain('\n');

    const m = createMermaid();
    m.initialize({ limits: { maxEdges: 1 } });
    const parserLimit = await rejection(m.render('x', 'flowchart LR\n  A --> B --> C\n'));
    expect(parserLimit.code).toBe('LIMIT');
    expect(parserLimit.diagnostics.length).toBeGreaterThan(0);
    expect(parserLimit.shortMessage).toBe(parserLimit.diagnostics[0]!.message);
    expect(parserLimit.shortMessage).not.toMatch(/[\r\n]/);
    expect(parserLimit.message).toContain('\n');
  });

  it('returns the single first line of message for non-diagnostic errors', async () => {
    // UNSUPPORTED_DIAGRAM with multi-line plugin hint.
    const unknown = await rejection(render('x', 'not a diagram'));
    expect(unknown.code).toBe('UNSUPPORTED_DIAGRAM');
    expect(unknown.diagnostics).toEqual([]);
    expect(unknown.message).toContain('\n');
    expect(unknown.shortMessage).toBe(
      'No diagram type detected matching given configuration for text: not a diagram'
    );
    expect(unknown.shortMessage).not.toMatch(/[\r\n]/);

    // Multi-line unknown text also truncates at the first line break.
    const multiUnknown = thrown(() => detectType('first line\nsecond line'));
    expect(multiUnknown.code).toBe('UNSUPPORTED_DIAGRAM');
    expect(multiUnknown.shortMessage).toBe(
      'No diagram type detected matching given configuration for text: first line'
    );
    expect(multiUnknown.shortMessage).not.toMatch(/[\r\n]/);

    // Source-length LIMIT (no parse diagnostics).
    const mLimit = createMermaid();
    mLimit.initialize({ limits: { maxSourceLength: 20 } });
    const sourceLimit = await rejection(mLimit.render('x', FLOW));
    expect(sourceLimit.code).toBe('LIMIT');
    expect(sourceLimit.diagnostics).toEqual([]);
    expect(sourceLimit.shortMessage).toBe(sourceLimit.message);
    expect(sourceLimit.shortMessage).not.toMatch(/[\r\n]/);

    // NotLoadedError.
    const notLoaded = thrown(() => createMermaid().renderSync(FLOW));
    expect(notLoaded).toBeInstanceOf(NotLoadedError);
    expect(notLoaded.diagnostics).toEqual([]);
    expect(notLoaded.shortMessage).toBe(notLoaded.message);
    expect(notLoaded.shortMessage).not.toMatch(/[\r\n]/);

    // UnsupportedFormatError.
    const unsupportedFormat = await rejection(
      render('x', FLOW, { format: 'pdf' as unknown as 'svg' })
    );
    expect(unsupportedFormat).toBeInstanceOf(UnsupportedFormatError);
    expect(unsupportedFormat.diagnostics).toEqual([]);
    expect(unsupportedFormat.shortMessage).toBe(unsupportedFormat.message);
    expect(unsupportedFormat.shortMessage).not.toMatch(/[\r\n]/);

    // INTERNAL wrapping a multi-line thrown Error.
    const mInternal = createMermaid();
    const broken: ExtensionPlugin = {
      id: 'broken-short-message-test',
      postRender() {
        throw new Error('hook failed\nadditional detail');
      },
    };
    await mInternal.registerPlugins([broken]);
    const internal = await rejection(mInternal.render('x', FLOW));
    expect(internal.code).toBe('INTERNAL');
    expect(internal.diagnostics).toEqual([]);
    expect(internal.message).toBe(
      'Extension "broken-short-message-test" failed in postRender: hook failed\nadditional detail'
    );
    expect(internal.shortMessage).toBe(
      'Extension "broken-short-message-test" failed in postRender: hook failed'
    );
    expect(internal.shortMessage).not.toMatch(/[\r\n]/);
  });
});
