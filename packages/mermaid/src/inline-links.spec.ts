import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assertInert } from '@mermaid-js/core/svg';
import { createMermaid } from './index.ts';
import { corpusLabels } from './testing/labels.ts';

describe('inline links (<a> and Markdown [text](url))', () => {
  it('renders HTML <a> and Markdown [text](url) links in flowchart nodes with assertInert()', async () => {
    const m = createMermaid();
    const src = `flowchart LR
      A["See <a href='https://example.com/a' title='Alpha'>Alpha</a>"]
      B["\`Read [**Beta** docs](https://example.com/b 'Beta tip')\`"]
      A --> B`;
    const { svg, warnings } = await m.render('links-flow', src);
    assertInert(svg);
    expect(warnings).toEqual([]);
    expect(svg).toContain('href="https://example.com/a"');
    expect(svg).toContain('<title>Alpha</title>');
    expect(svg).toContain('href="https://example.com/b"');
    expect(svg).toContain('<title>Beta tip</title>');
    expect(svg).toContain('font-weight="bold">Beta</tspan>');

    const mdOn = createMermaid();
    mdOn.initialize({ markdownAlwaysOn: true });
    const code = await mdOn.render(
      'links-code',
      `flowchart LR
        C["Code \`[not a link](https://example.com/c)\` stays"]`
    );
    assertInert(code.svg);
    expect(code.svg).not.toContain('href="https://example.com/c"');
    expect(code.svg).toContain('font-family="monospace"');
  });

  it('works across sequence, class, and mindmap diagrams', async () => {
    const m = createMermaid();

    const seq = await m.render(
      'links-seq',
      `sequenceDiagram
        Alice->>Bob: Check <a href="https://example.com/spec">the spec</a>`
    );
    assertInert(seq.svg);
    expect(seq.warnings).toEqual([]);
    expect(seq.svg).toContain('href="https://example.com/spec"');

    const cls = await m.render(
      'links-cls',
      `classDiagram
        class Docs["See <a href='https://example.com/cls'>API</a>"]`
    );
    assertInert(cls.svg);
    expect(cls.warnings).toEqual([]);
    expect(cls.svg).toContain('href="https://example.com/cls"');

    const mm = await m.render(
      'links-mm',
      `mindmap
        root["\`[Mermaid](https://mermaid.js.org)\`"]
          child[<a href="https://example.com/child">Child</a>]`
    );
    assertInert(mm.svg);
    expect(mm.warnings).toEqual([]);
    expect(mm.svg).toContain('href="https://mermaid.js.org"');
    expect(mm.svg).toContain('href="https://example.com/child"');
  });

  it('flattens inline links inside enclosing class link / flowchart click and emits NESTED_LINK', async () => {
    const m = createMermaid();

    const cls = await m.render(
      'links-cls-nested',
      `classDiagram
        class A["See <a href='https://inner.example.com'>Inner</a>"]
        link A "https://outer.example.com"`
    );
    assertInert(cls.svg);
    expect(cls.svg).toContain('href="https://outer.example.com"');
    expect(cls.svg).not.toContain('https://inner.example.com');
    expect(cls.warnings.filter((w) => w.code === 'NESTED_LINK')).toHaveLength(1);

    const flow = await m.render(
      'links-flow-nested',
      `flowchart LR
        A["\`[Inner](https://inner.example.com)\`"]
        click A "https://outer.example.com"`
    );
    assertInert(flow.svg);
    expect(flow.svg).toContain('href="https://outer.example.com"');
    expect(flow.svg).not.toContain('https://inner.example.com');
    expect(flow.warnings.filter((w) => w.code === 'NESTED_LINK')).toHaveLength(1);
  });

  it('enforces securityLevel strict, stricter, and custom linkSchemes', async () => {
    const strict = createMermaid();
    const bad = await strict.render(
      'links-js',
      `flowchart LR
        A["<a href='javascript:alert(1)' onclick='alert(2)'>Bad</a>"]
        B["\`[BadMD](javascript:alert(1))\`"]`
    );
    assertInert(bad.svg);
    expect(bad.svg).not.toContain('<a ');
    expect(bad.svg).not.toContain('onclick');
    expect(bad.svg).toContain('Bad');
    expect(bad.svg).toContain('BadMD');
    expect(bad.warnings.some((w) => w.code === 'URL_REFUSED')).toBe(true);

    const stricter = createMermaid();
    stricter.initialize({ securityLevel: 'stricter' });
    const resStricter = await stricter.render(
      'links-stricter',
      `flowchart LR
        A[<a href="https://example.com">Ext</a>]
        B[<a href="/docs/guide">Local</a>]`
    );
    assertInert(resStricter.svg, { securityLevel: 'stricter' });
    expect(resStricter.svg).not.toContain('https://example.com');
    expect(resStricter.svg).toContain('href="/docs/guide"');
    expect(resStricter.warnings.some((w) => w.code === 'URL_REFUSED')).toBe(true);

    const custom = createMermaid();
    custom.initialize({ linkSchemes: ['https', 'vscode'] });
    const resCustom = await custom.render(
      'links-schemes',
      `flowchart LR
        A["\`[Open](vscode://file/src/index.ts)\`"]
        B[<a href="http://legacy.example.com">Old</a>]`
    );
    assertInert(resCustom.svg, { linkSchemes: ['https', 'vscode'] });
    expect(resCustom.svg).toContain('href="vscode://file/src/index.ts"');
    expect(resCustom.svg).not.toContain('http://legacy.example.com');
    expect(resCustom.warnings.some((w) => w.code === 'URL_REFUSED')).toBe(true);
  });

  it('emits ASCII_DROPPED once in text output and renders link text plainly', async () => {
    const m = createMermaid();
    const res = await m.render(
      'links-ascii',
      `flowchart LR
        A[<a href="https://example.com/a">Alpha</a>] --> B["\`[Beta](https://example.com/b)\`"]`,
      { format: 'ascii' }
    );
    expect(res.text).toContain('Alpha');
    expect(res.text).toContain('Beta');
    expect(res.text).not.toContain('<a ');
    expect(res.text).not.toContain('https://example.com');
    expect(
      res.warnings.filter((w) => w.code === 'ASCII_DROPPED' && w.feature === 'link')
    ).toHaveLength(1);
  });

  it('keeps links disabled in tagsOnly labels (e.g. flowchart & requirement front-matter titles)', async () => {
    const m = createMermaid();
    const flowTitleSrc = `---
title: <a href="https://example.com">Title</a>
---
flowchart LR
  A --> B`;

    const flowSvg = await m.render('links-flow-title-svg', flowTitleSrc);
    assertInert(flowSvg.svg);
    expect(flowSvg.svg).not.toContain('<a ');
    expect(flowSvg.svg).not.toContain('href="https://example.com"');
    expect(flowSvg.svg).toContain('&lt;a href=&quot;https://example.com&quot;&gt;Title&lt;/a&gt;');

    const flowAscii = await m.render('links-flow-title-ascii', flowTitleSrc, { format: 'ascii' });
    expect(flowAscii.text).toContain('<a href="https://example.com">Title</a>');
    expect(
      flowAscii.warnings.filter((w) => w.code === 'ASCII_DROPPED' && w.feature === 'link')
    ).toEqual([]);

    const reqTitleSrc = `---
title: <a href="https://example.com">Title</a>
---
requirementDiagram
  requirement R1 {
    id: 1
    text: ok
  }`;
    const { svg } = await m.render('links-title', reqTitleSrc);
    assertInert(svg);
    expect(svg).not.toContain('href="https://example.com"');
    expect(svg).toContain('&lt;a href=&quot;https://example.com&quot;&gt;Title&lt;/a&gt;');

    const reqAscii = await m.render('links-req-title-ascii', reqTitleSrc, { format: 'ascii' });
    expect(reqAscii.text).toContain('<a href="https://example.com">Title</a>');
    expect(
      reqAscii.warnings.filter((w) => w.code === 'ASCII_DROPPED' && w.feature === 'link')
    ).toEqual([]);
  });

  it('renders clickable images with Markdown [![alt](img)](url) and HTML <a><img></a> when imageLabels: true', async () => {
    const m = createMermaid();
    m.initialize({ imageLabels: true });
    const { svg, warnings } = await m.render(
      'links-click-img',
      `flowchart LR
        A["\`[![Logo](https://example.com/logo.png)](https://example.com/home)\`"]
        B[<a href="https://example.com/docs"><img src="https://example.com/icon.png" width="24" height="24" /></a>]`
    );
    assertInert(svg);
    expect(warnings).toEqual([]);
    expect(svg).toContain(
      '<a href="https://example.com/home" target="_blank" cursor="pointer" rel="noopener noreferrer"><image href="https://example.com/logo.png" width="70" height="70" preserveAspectRatio="xMidYMid meet" aria-label="Logo"/></a>'
    );
    expect(svg).toContain(
      '<a href="https://example.com/docs" target="_blank" cursor="pointer" rel="noopener noreferrer"><image href="https://example.com/icon.png" width="24" height="24" preserveAspectRatio="xMidYMid meet"/></a>'
    );
  });

  it('flattens clickable images inside an enclosing flowchart node click with NESTED_LINK', async () => {
    const m = createMermaid();
    m.initialize({ imageLabels: true });
    const { svg, warnings } = await m.render(
      'links-click-img-nested',
      `flowchart LR
        A["\`[![Logo](https://example.com/logo.png)](https://inner.example.com/a)\`"]
        B[<a href="https://inner.example.com/b"><img src="https://example.com/icon.png" width="24" height="24" /></a>]
        click A "https://outer.example.com/a"
        click B "https://outer.example.com/b"`
    );
    assertInert(svg);
    expect(warnings.filter((w) => w.code === 'NESTED_LINK')).toHaveLength(1);
    expect(svg.match(/<a\b/g)).toHaveLength(2);
    expect(svg).toContain('href="https://outer.example.com/a"');
    expect(svg).toContain('href="https://outer.example.com/b"');
    expect(svg).toContain('<image href="https://example.com/logo.png"');
    expect(svg).toContain('<image href="https://example.com/icon.png"');
    expect(svg).not.toContain('https://inner.example.com');
  });

  it('wraps long Markdown links across multiple lines cleanly', async () => {
    const m = createMermaid();
    const { svg, warnings } = await m.render(
      'links-wrap',
      `flowchart LR
        A["\`[This is a very long hyperlink label that should wrap across multiple lines in the flowchart node](https://example.com/wrap)\`"]`
    );
    assertInert(svg);
    expect(warnings).toEqual([]);
    const anchors = svg.match(/<a href="https:\/\/example\.com\/wrap"/g) ?? [];
    expect(anchors.length).toBeGreaterThan(1);
  });

  it('defers to a whole-label provider when it claims a label, and handles declined ones', async () => {
    const m = createMermaid();
    await m.registerPlugins([
      {
        id: 'test-html-link-boxer',
        label: {
          box(raw) {
            if (raw.includes('fa:fa-')) return undefined;
            return {
              width: 90,
              height: 30,
              baseline: 20,
              node: { tag: 'rect', attrs: { class: 'mock-html-box', width: 90, height: 30 } },
            };
          },
        },
      },
    ]);
    const { svg } = await m.render(
      'links-precedence',
      `flowchart LR
        A[<a href="https://example.com/claimed">Claimed</a>]
        B[fa:fa-link <a href="https://example.com/core">Core</a>]`
    );
    assertInert(svg);
    expect(svg).toContain('class="mock-html-box"');
    expect(svg).not.toContain('https://example.com/claimed');
    expect(svg).toContain('href="https://example.com/core"');
  });

  it('renders Markdown links in treeView and enforces securityLevel: stricter', async () => {
    const m = createMermaid();
    const res = await m.render(
      'links-treeview',
      `treeView-beta
  "\`[Docs](https://example.com/docs)\`"
  "<a href='/local'>Local</a>"`
    );
    assertInert(res.svg);
    expect(res.warnings).toEqual([]);
    expect(res.svg).toContain('href="https://example.com/docs"');
    expect(res.svg).toContain('href="/local"');

    const mdOn = createMermaid();
    mdOn.initialize({ markdownAlwaysOn: true });
    const plainMd = await mdOn.render(
      'links-treeview-md-on',
      `treeView-beta
  "[Guide](https://example.com/guide)"`
    );
    assertInert(plainMd.svg);
    expect(plainMd.warnings).toEqual([]);
    expect(plainMd.svg).toContain('href="https://example.com/guide"');

    const stricter = createMermaid();
    stricter.initialize({ securityLevel: 'stricter' });
    const resStricter = await stricter.render(
      'links-treeview-stricter',
      `treeView-beta
  "\`[Ext](https://example.com/ext)\`"
  "<a href='/docs/local'>Local</a>"`
    );
    assertInert(resStricter.svg, { securityLevel: 'stricter' });
    expect(resStricter.svg).not.toContain('https://example.com/ext');
    expect(resStricter.svg).toContain('href="/docs/local"');
    expect(resStricter.warnings.some((w) => w.code === 'URL_REFUSED')).toBe(true);
    const plainName = await m.render(
      'links-treeview-brackets',
      `treeView-beta
  "file[1].txt"`
    );
    assertInert(plainName.svg);
    expect(plainName.warnings).toEqual([]);
    expect(plainName.svg).toContain('file[1].txt');
  });

  it('emits MARKDOWN_NOT_READ for plain URL links (and images when imageLabels: true), staying quiet on prose', async () => {
    const m = createMermaid();
    const plainLink = await m.render(
      'md-not-read-link',
      `flowchart LR
        A["[Docs](https://example.com)"]`
    );
    assertInert(plainLink.svg);
    expect(plainLink.warnings.map((w) => w.code)).toEqual(['MARKDOWN_NOT_READ']);
    expect(plainLink.svg).not.toContain('<a ');

    const prose = await m.render(
      'md-not-read-prose',
      `flowchart LR
        A["see [1](2) and [TODO](later)"]`
    );
    assertInert(prose.svg);
    expect(prose.warnings).toEqual([]);

    const plainImgOff = await m.render(
      'md-not-read-img-off',
      `flowchart LR
        A["![Logo](https://example.com/logo.png)"]`
    );
    assertInert(plainImgOff.svg);
    expect(plainImgOff.warnings).toEqual([]);
    expect(plainImgOff.svg).not.toContain('<image');

    const imgOn = createMermaid();
    imgOn.initialize({ imageLabels: true });
    const plainImgOn = await imgOn.render(
      'md-not-read-img-on',
      `flowchart LR
        A["![Logo](https://example.com/logo.png)"]`
    );
    assertInert(plainImgOn.svg);
    expect(plainImgOn.warnings.map((w) => w.code)).toEqual(['MARKDOWN_NOT_READ']);
    expect(plainImgOn.svg).not.toContain('<image');

    const mdString = await m.render(
      'md-read-string',
      `flowchart LR
        A["\`[Docs](https://example.com)\`"]`
    );
    assertInert(mdString.svg);
    expect(mdString.warnings).toEqual([]);
    expect(mdString.svg).toContain('href="https://example.com"');

    const alwaysOn = createMermaid();
    alwaysOn.initialize({ markdownAlwaysOn: true });
    const mdAlways = await alwaysOn.render(
      'md-read-always',
      `flowchart LR
        A["[Docs](https://example.com)"]`
    );
    assertInert(mdAlways.svg);
    expect(mdAlways.warnings).toEqual([]);
    expect(mdAlways.svg).toContain('href="https://example.com"');
  });

  it.each([
    ['gantt', ['/launch']],
    ['kanban', ['https://example.com/ann', 'https://example.com/ben']],
    ['quadrant-chart', ['https://example.com/priorities']],
    ['sankey', ['https://example.com/revenue']],
    ['wardley', ['https://example.com/tea']],
    ['xychart', ['https://example.com/sales']],
  ])('keeps links that fill a label in %s (D907)', async (type, hrefs) => {
    const { svg, warnings } = await corpusLabels(readFileSync).svgOf(
      `${type}/nightly-check/inline-links.mmd`
    );
    assertInert(svg);
    expect(warnings).toEqual([]);
    for (const href of hrefs) expect(svg).toContain(`<a href="${href}"`);
  });

  it('writes one link per outlined sankey label, not one in its halo too', async () => {
    const m = createMermaid();
    m.initialize({ sankey: { labelStyle: 'outlined' } });
    const { svg } = await m.render(
      'links-outlined',
      `sankey
"\`[Sales](https://example.com/a)\`",Revenue,60
"\`See [Support](https://example.com/b)\`",Revenue,40`
    );
    assertInert(svg);
    const halos = svg.match(/<text[^>]*sankey-label-bg.*?<\/text>/gs) ?? [];
    expect(halos).toHaveLength(3);
    expect(halos.join('')).not.toContain('<a ');
    expect(halos.join('').match(/text-decoration="underline"/g)).toHaveLength(2);
    expect(svg.match(/<a href="https:\/\/example\.com\/a"/g)).toHaveLength(1);
    expect(svg.match(/<a href="https:\/\/example\.com\/b"/g)).toHaveLength(1);
  });

  it('lets clicks through the sankey flows only when a label under them is a link', async () => {
    const { svgOf } = corpusLabels(readFileSync);
    const flows = /<g class="links"[^>]*pointer-events="none"/;
    expect((await svgOf('sankey/nightly-check/inline-links.mmd')).svg).toMatch(flows);
    expect((await svgOf('sankey/nightly-check/label-syntax.mmd')).svg).not.toMatch(flows);
  });

  it('renders the e2e flowchart inline-links fixture cleanly with assertInert()', async () => {
    const src = readFileSync(
      new URL('../../../e2e/diagrams/flowchart/nightly-check/inline-links.mmd', import.meta.url),
      'utf8'
    );
    const m = createMermaid();
    const { svg, warnings } = await m.render('e2e-inline-links', src);
    assertInert(svg);
    expect(warnings.map((w) => w.code)).toEqual(['NESTED_LINK']);
    expect(svg).toContain('href="https://mermaid.js.org"');
    expect(svg).toContain('<title>Mermaid homepage</title>');
    expect(svg).toContain('font-weight="bold">bold</tspan>');
    expect(svg).toContain('font-style="italic">italic</tspan>');
    expect(svg).toContain('href="https://example.com"');
  });
});
