import { describe, expect, it } from 'vitest';

import { applyHomePageHeroCopy } from './homepageHeroCopy.ts';

describe('homepageHeroCopy', () => {
  it('does not create a second hero when the homepage uses its own heading', () => {
    const pageData = {
      relativePath: 'index.md',
      frontmatter: { layout: 'home', showcase: { text: 'Diagrams as code.' } },
    };
    applyHomePageHeroCopy(pageData, 'mermaid.ai');
    expect(pageData.frontmatter).not.toHaveProperty('hero');
  });

  it('does nothing for non-homepage pages', () => {
    const pageData: any = {
      relativePath: 'intro/index.md',
      frontmatter: {
        showcase: {
          text: 'Diagramming and charting tool',
          tagline:
            'JavaScript based diagramming and charting tool that renders Markdown-inspired text definitions to create and modify diagrams dynamically.',
        },
      },
    };

    applyHomePageHeroCopy(pageData, 'mermaid.ai');
    expect(pageData.frontmatter.showcase.text).toBe('Diagramming and charting tool');
  });

  it('keeps hero copy unchanged on mermaid.js.org', () => {
    const pageData: any = {
      relativePath: 'index.md',
      frontmatter: {
        showcase: {
          text: 'Diagramming and charting tool',
          tagline:
            'JavaScript based diagramming and charting tool that renders Markdown-inspired text definitions to create and modify diagrams dynamically.',
        },
      },
    };

    applyHomePageHeroCopy(pageData, 'mermaid.js.org');
    expect(pageData.frontmatter.showcase.text).toBe('Diagramming and charting tool');
    expect(pageData.frontmatter.showcase.tagline).toMatch(/^JavaScript based diagramming/);
  });

  it('overrides hero copy on mermaid.ai', () => {
    const pageData: any = {
      relativePath: 'index.md',
      frontmatter: {
        showcase: {
          text: 'Diagramming and charting tool',
          tagline:
            'JavaScript based diagramming and charting tool that renders Markdown-inspired text definitions to create and modify diagrams dynamically.',
        },
      },
    };

    applyHomePageHeroCopy(pageData, 'mermaid.ai');
    expect(pageData.frontmatter.showcase.text).not.toBe('Diagramming and charting tool');
    expect(pageData.frontmatter.showcase.tagline).not.toMatch(/^JavaScript based diagramming/);
  });
});
