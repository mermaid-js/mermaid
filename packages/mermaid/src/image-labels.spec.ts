import { describe, expect, it } from 'vitest';
import { assertInert } from '@mermaid-js/core/svg';
import { createMermaid } from './index.ts';

const PNG_DATA =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

const STANDALONE_FLOW = `graph TD
    A[Christmas] -->|Get money| B(Go shopping)
    B --> C{Let me think}
    C -->|One| D[<img src='https://iconscout.com/ms-icon-310x310.png' width='40' height='40' />]
    C -->|Two| E[iPhone]
    C -->|Three| F[fa:fa-car Car]`;

const MULTILINE_FLOW = `graph TD
    A[Christmas] -->|Get money| B(Go shopping)
    B --> C{Let me think}
    C -->|One| D["\`Hello
<img src='https://iconscout.com/ms-icon-310x310.png' width='40' height='40' />
There\`"]
    C -->|Two| E[iPhone]
    C -->|Three| F[fa:fa-car Car]`;

describe('imageLabels (SVG <img> in labels, D904)', () => {
  it('keeps <img> as literal text by default (imageLabels: false)', async () => {
    const m = createMermaid();
    const { svg } = await m.render('img-off', STANDALONE_FLOW);
    expect(svg).not.toContain('<image');
    expect(svg).toContain('&lt;img');
    assertInert(svg);
  });

  it('requires strict boolean true for imageLabels (ignores non-boolean truthy values)', async () => {
    const m = createMermaid();
    m.initialize({ imageLabels: 'false' as unknown as boolean });
    const { svg } = await m.render('img-str-false', STANDALONE_FLOW);
    expect(svg).not.toContain('<image');
    expect(svg).toContain('&lt;img');
    assertInert(svg);
  });

  it('renders standalone <img> node label as inert SVG <image> when imageLabels: true', async () => {
    const m = createMermaid();
    m.initialize({ imageLabels: true });
    const { svg } = await m.render('img-standalone', STANDALONE_FLOW);
    assertInert(svg);
    expect(svg).toContain(
      '<image href="https://iconscout.com/ms-icon-310x310.png" width="40" height="40" preserveAspectRatio="xMidYMid meet"/>'
    );
    expect(svg).not.toContain('&lt;img');
  });

  it('renders multiline markdown label with text above and below SVG <image>', async () => {
    const m = createMermaid();
    m.initialize({ imageLabels: true });
    const { svg } = await m.render('img-multiline', MULTILINE_FLOW);
    assertInert(svg);
    expect(svg).toContain(
      '<image href="https://iconscout.com/ms-icon-310x310.png" width="40" height="40" preserveAspectRatio="xMidYMid meet"/>'
    );
    const dNode = /data-id="D"[\s\S]*?<\/g><\/g>/.exec(svg)?.[0] ?? '';
    const helloY = Number(/<tspan[^>]*y="([^"]+)"[^>]*>Hello<\/tspan>/.exec(dNode)?.[1]);
    const thereY = Number(/<tspan[^>]*y="([^"]+)"[^>]*>There<\/tspan>/.exec(dNode)?.[1]);
    const imgY = Number(/<g transform="translate\([^,]+,([^)]+)\)">\s*<image/.exec(dNode)?.[1]);
    expect(helloY).toBeLessThan(imgY);
    expect(thereY).toBeGreaterThan(imgY + 40);
  });

  it('blocks diagram front matter and directives from enabling integrator-only imageLabels, even with secure emptied', async () => {
    const m = createMermaid();
    m.initialize({ secure: [] });
    const fromFrontMatter = `---\nconfig:\n  imageLabels: true\n---\n${STANDALONE_FLOW}`;
    const fm = await m.render('img-fm', fromFrontMatter);
    expect(fm.svg).not.toContain('<image');
    expect(fm.svg).toContain('&lt;img');
    expect(fm.warnings.some((w) => w.code === 'CONFIG_SECURE_KEY')).toBe(true);

    const fromDirective = `%%{init: {"imageLabels": true}}%%\n${STANDALONE_FLOW}`;
    const dir = await m.render('img-dir', fromDirective);
    expect(dir.svg).not.toContain('<image');
    expect(dir.svg).toContain('&lt;img');
    expect(dir.warnings.some((w) => w.code === 'CONFIG_SECURE_KEY')).toBe(true);
  });

  it('enforces securityLevel: stricter (refuses https, allows raster data:image/png)', async () => {
    const m = createMermaid();
    m.initialize({ imageLabels: true, securityLevel: 'stricter' });
    const src = `graph TD
      A[<img src='https://example.com/a.png' width='40' height='40' alt='Blocked' />]
      B[<img src='${PNG_DATA}' width='24' height='24' alt='OK' />]`;
    const { svg, warnings } = await m.render('img-stricter', src);
    assertInert(svg, { securityLevel: 'stricter' });
    expect(svg).not.toContain('https://example.com/a.png');
    expect(svg).toContain('Blocked');
    expect(svg).toContain(`<image href="${PNG_DATA}" width="24" height="24"`);
    expect(warnings.some((w) => w.code === 'URL_REFUSED')).toBe(true);
  });

  it('works across other diagram types using the shared label path (e.g. sequence)', async () => {
    const m = createMermaid();
    m.initialize({ imageLabels: true });
    const src = `sequenceDiagram
      Alice->>Bob: <img src='https://example.com/a.png' width='20' height='20' /> Hi`;
    const { svg } = await m.render('img-seq', src);
    assertInert(svg);
    expect(svg).toContain(
      '<image href="https://example.com/a.png" width="20" height="20" preserveAspectRatio="xMidYMid meet"/>'
    );
  });

  it('emits ASCII_DROPPED and renders alt fallback in text output', async () => {
    const m = createMermaid();
    m.initialize({ imageLabels: true });
    const src = `graph LR
      A[<img src='https://example.com/a.png' width='40' height='40' alt='Icon' />] --> B`;
    const res = await m.render('img-ascii', src, { format: 'ascii' });
    expect(res.text).toContain('Icon');
    expect(res.warnings.some((w) => w.code === 'ASCII_DROPPED')).toBe(true);
  });

  it('handles inline images beside text and adjacent quoted attributes in flowchart', async () => {
    const m = createMermaid();
    m.initialize({ imageLabels: true });
    const src = `graph LR
      A[Before <img src='https://example.com/a.png'width='24'height='24' /> After]`;
    const { svg } = await m.render('img-inline', src);
    assertInert(svg);
    expect(svg).toContain('Before ');
    expect(svg).toContain(' After');
    expect(svg).toContain(
      '<image href="https://example.com/a.png" width="24" height="24" preserveAspectRatio="xMidYMid meet"/>'
    );
  });

  it('defers to a whole-label provider (like plugin-html-labels) when it claims a label, and handles declined ones', async () => {
    const m = createMermaid();
    await m.registerPlugins([
      {
        id: 'test-html-boxer',
        label: {
          box(raw) {
            // Mirror plugin-html-labels: decline labels with fa: icons so SVG handles them.
            if (raw.includes('fa:fa-')) return undefined;
            return {
              width: 90,
              height: 30,
              baseline: 20,
              node: { tag: 'rect', attrs: { class: 'mock-html-label', width: 90, height: 30 } },
            };
          },
        },
      },
    ]);
    m.initialize({ imageLabels: true });
    const src = `graph TD
      A[<img src='https://example.com/a.png' width='40' height='40' />]
      B[fa:fa-car <img src='https://example.com/b.png' width='20' height='20' />]`;
    const { svg } = await m.render('img-precedence', src);
    assertInert(svg);
    // Node A was claimed by the whole-label provider (no <image> for a.png).
    expect(svg).toContain('class="mock-html-label"');
    expect(svg).not.toContain('https://example.com/a.png');
    // Node B was declined (contains fa:fa-car), so core rendered b.png as SVG <image>.
    expect(svg).toContain(
      '<image href="https://example.com/b.png" width="20" height="20" preserveAspectRatio="xMidYMid meet"/>'
    );
  });

  it('renders Markdown ![alt](url) only when imageLabels: true and keeps it literal by default', async () => {
    const src = `graph LR
      A["\`![Diagram icon](https://example.com/icon.png)\`"]`;
    const off = await createMermaid().render('md-img-off', src);
    assertInert(off.svg);
    expect(off.svg).not.toContain('<image');
    expect(off.svg).not.toContain('<a ');
    expect(off.svg).toContain('![Diagram icon]');
    expect(off.svg).toContain('(https://example.com/icon.png)');

    const m = createMermaid();
    m.initialize({ imageLabels: true });
    const on = await m.render('md-img-on', src);
    assertInert(on.svg);
    expect(on.warnings).toEqual([]);
    expect(on.svg).toContain(
      '<image href="https://example.com/icon.png" width="70" height="70" preserveAspectRatio="xMidYMid meet" aria-label="Diagram icon"/>'
    );
  });
});
