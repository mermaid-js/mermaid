import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertInert } from '@mermaid-js/core/svg';
import { createLanguageService } from '@mermaid-js/language-service';
import { createMermaid } from 'mermaid';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../corpus.ts';

const fixture = (name: string) =>
  readFileSync(join(REPO_ROOT, 'e2e/diagrams/orgchart/nightly-check', `${name}.mmd`), 'utf8');

describe('orgchart rendering', () => {
  it('renders the hierarchy, title and accessibility metadata in the reporting fixture', async () => {
    const result = await createMermaid().render('org', fixture('reporting-and-staff'));
    expect(result.svg).toContain('class="orgchart-node orgchart-node-staff"');
    expect(result.svg).toContain('class="orgchart-connector orgchart-connector-staff"');
    expect(result.svg).toContain('data-id="ceo"');
    expect(result.svg).toContain('>Anna</text>');
    expect(result.svg).toContain('>Company structure</text>');
    expect(result.svg).toContain('<title id="org-title">Organization chart</title>');
    expect(result.svg).toContain('aria-describedby="org-desc"');
    expect(result.warnings).toEqual([]);
    assertInert(result.svg);
  });

  it('honors markdownAlwaysOn in SVG and text output', async () => {
    const mermaid = createMermaid();
    const plain = fixture('label-syntax');
    const markdown = fixture('label-syntax-compat');
    const [plainSvg, markdownSvg] = await Promise.all([
      mermaid.render('plain', plain),
      mermaid.render('markdown', markdown),
    ]);
    expect(plainSvg.svg).toContain('**Bold**');
    expect(markdownSvg.svg).toMatch(/font-weight="bold"[^>]*>Bold/);
    expect(markdownSvg.svg).toMatch(/font-style="italic"[^>]*>italic/);
    const text = await mermaid.render('markdown-text', markdown, { format: 'ascii' });
    expect(text.text).toContain('Bold and italic');
    expect(text.text).not.toContain('**');
  });

  it('reads markdown strings and line breaks in SVG and text labels', async () => {
    const mermaid = createMermaid();
    const input = 'orgchart\n  "`**Chief**`" "`*Officer*`"\n    "Team<br/>One"';
    const result = await mermaid.render('formatted', input);
    expect(result.svg).toMatch(/font-weight="bold"[^>]*>Chief/);
    expect(result.svg).toMatch(/font-style="italic"[^>]*>Officer/);
    expect(result.svg).toContain('>Team</tspan>');
    expect(result.svg).toContain('>One</tspan>');
    expect(result.warnings).toEqual([]);
    assertInert(result.svg);
    const text = await mermaid.render('formatted-text', input, { format: 'ascii' });
    expect(text.text).toContain('Chief');
    expect(text.text).toContain('Officer');
    expect(text.text).not.toContain('**');
    expect(text.text).not.toContain('<br');
    expect(text.text).toContain('Team');
    expect(text.text).toContain('One');
  });

  it('provides keyword hover in the language service', async () => {
    const service = createLanguageService();
    await service.preload({ types: ['orgchart'] });
    const source = fixture('reporting-and-staff');
    const doc = service.update('file:///orgchart.mmd', source);
    for (const keyword of ['title', 'accTitle', 'accDescr', 'staff']) {
      expect(doc.hover(source.indexOf(keyword) + 1)?.contents, keyword).toBeTruthy();
    }
  });
});
