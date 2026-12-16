import { sequence } from '@mermaid-js/diagram-sequence';
import { describe, expect, it } from 'vitest';
import {
  createMermaid,
  MermaidError,
  prepare,
  render,
  renderSync,
  supportsFormat,
} from './index.ts';
import { createMermaid as createSlim } from './slim.ts';

/**
 * Sequence is in the generated registry (#145): `sequenceDiagram` renders, no longer
 * UNSUPPORTED_DIAGRAM, as SVG and as text.
 */
const SEQ = 'sequenceDiagram\n  participant A as Alice\n  A->>B: Hello\n  B-->>A: Hi\n';

describe('sequence through the public API (#145)', () => {
  it('renders sequenceDiagram text with no configuration', async () => {
    const { svg, diagramType } = await render('seq-1', SEQ);
    expect(diagramType).toBe('sequence');
    expect(svg).toMatch(/^<svg [^>]*aria-roledescription="sequence"/);
    expect(svg).toContain('data-ast="p:A"');
    expect(svg).toContain('Hello');
  });

  it('renders synchronously once prepared, byte for byte as render()', async () => {
    await prepare(SEQ, { id: 'seq-2' });
    expect(renderSync(SEQ, { id: 'seq-2' }).svg).toBe((await render('seq-2', SEQ)).svg);
  });

  it('reports sequence syntax errors as SYNTAX, not UNSUPPORTED_DIAGRAM', async () => {
    const e = await render('seq-3', 'sequenceDiagram\n  A->>\n').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(MermaidError);
    expect((e as MermaidError).code).toBe('SYNTAX');
  });

  it('supports svg and ascii (#150)', () => {
    expect(supportsFormat('sequence', 'svg')).toBe(true);
    expect(supportsFormat('sequence', 'ascii')).toBe(true);
  });

  it('draws text through the manifest ascii entry', async () => {
    const result = await createMermaid().render('s', SEQ, { format: 'ascii' });
    expect(result.format).toBe('ascii');
    expect(result.diagramType).toBe('sequence');
    expect(result.text).toContain('Alice');
    expect(result.text).toContain('Hello');
  });

  it('draws a front-matter title as a title statement when the text has none (D218, D652)', async () => {
    const m = createMermaid();
    m.initialize({ deterministic: true });
    const front = `---\ntitle: Front Title\n---\n${SEQ}`;
    const stated = (title: string) => SEQ.replace('\n', `\n  title ${title}\n`);
    expect((await m.render('s', front)).svg).toBe((await m.render('s', stated('Front Title'))).svg);
    expect((await m.render('s', front, { format: 'ascii' })).text).toContain('Front Title');
    const both = (await m.render('s', `---\ntitle: Front Title\n---\n${stated('Stated')}`)).svg;
    expect(both).toContain('Stated');
    expect(both).not.toContain('Front Title');
  });

  it('honours the sequence section from config', async () => {
    const m = createMermaid();
    m.initialize({ deterministic: true });
    const wide = await m.render('s', `%%{init: {"sequence": {"actorMargin": 250}}}%%\n${SEQ}`);
    const base = await m.render('s', SEQ);
    expect(wide.width - base.width).toBeCloseTo(250 - 50, 0);
  });

  it('renders from mermaid/slim with the plugin passed, as mermaid does', async () => {
    const full = createMermaid();
    const slim = createSlim();
    await slim.registerPlugins([sequence]);
    expect((await slim.render('s', SEQ)).svg).toBe((await full.render('s', SEQ)).svg);
  });
});

/**
 * Neo in sequence (#231). v12 12.2.0 sequence never calls `insertLookDefs` and draws no `.node`
 * or `.cluster` element, so its global `[data-look="neo"]` gradient rules match nothing: a v12
 * `theme: neo` render has no `linearGradient` and no element painted with one. Its participant
 * box corner is the neo 6 (`svgDraw.js`), and its notes and boxes take the theme shadow.
 */
describe('sequence in the neo themes (#231)', () => {
  const NEO_SEQ =
    'sequenceDiagram\n  participant A\n  participant B\n  box Group\n    participant C\n  end\n  A->>B: hi\n  note over A,B: n\n  B->>C: go\n';
  for (const theme of ['neo', 'neo-dark'] as const) {
    it(`draws no gradient under ${theme}, as v12 does not`, async () => {
      const m = createMermaid();
      m.initialize({ deterministic: true, theme });
      const { svg } = await m.render('s', NEO_SEQ);
      expect(svg).not.toContain('<defs');
      expect(svg).not.toContain('linearGradient');
      expect(svg).not.toContain('url(#');
    });

    it(`gives participant boxes v12 neo's corner 6 and the theme shadow under ${theme}`, async () => {
      const m = createMermaid();
      m.initialize({ deterministic: true, theme });
      const { svg } = await m.render('s', NEO_SEQ);
      const actors = svg.match(/<rect class="actor"[^>]*>/g) ?? [];
      expect(actors).toHaveLength(6);
      for (const a of actors) {
        expect(a).toContain('rx="6"');
        expect(a).toContain('filter="var(--_ds)"');
      }
      expect(svg).toMatch(/<rect class="note"[^>]*filter="var\(--_ds\)"/);
    });
  }
});
