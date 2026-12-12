import { describe, expect, it } from 'vitest';
import {
  buildLlmsTxt,
  getLlmsSections,
  linkToRelativePath,
  toLlmsMarkdown,
  type LlmsPage,
} from './llmsTxt.js';

describe('linkToRelativePath', () => {
  it.each([
    ['/intro/', 'intro/index.md'],
    ['/syntax/flowchart', 'syntax/flowchart.md'],
    ['/config/usage.html#install', 'config/usage.md'],
    ['/', 'index.md'],
  ])('%s → %s', (link, expected) => {
    expect(linkToRelativePath(link)).toBe(expected);
  });
});

describe('getLlmsSections', () => {
  it('flattens nested groups, strips HTML and skips external and repeated links', () => {
    const sections = getLlmsSections([
      {
        text: '<span class="mdi"></span>Diagram syntax',
        items: [
          { text: 'Flowchart', link: '/syntax/flowchart' },
          {
            text: 'More',
            items: [{ text: 'JSON <span class="VPBadge">New</span>', link: '/syntax/json' }],
          },
        ],
      },
      {
        text: 'Elsewhere',
        items: [
          { text: 'Discord', link: 'https://discord.gg/x' },
          { text: 'Flowchart again', link: '/syntax/flowchart' },
        ],
      },
    ]);
    expect(sections).toEqual([
      {
        title: 'Diagram syntax',
        links: [
          { title: 'Flowchart', relativePath: 'syntax/flowchart.md' },
          { title: 'JSON', relativePath: 'syntax/json.md' },
        ],
      },
    ]);
  });
});

describe('toLlmsMarkdown', () => {
  it('drops frontmatter and turns example fences into mermaid fences', () => {
    const source = [
      '---',
      'description: x',
      '---',
      '',
      '# Title',
      '',
      '```mermaid-example',
      'flowchart LR',
      '```',
    ].join('\n');
    expect(toLlmsMarkdown(source)).toBe('# Title\n\n```mermaid\nflowchart LR\n```');
  });
});

describe('buildLlmsTxt', () => {
  it('links each page to its markdown copy with its description', () => {
    const page: LlmsPage = {
      title: 'Pie Chart',
      relativePath: 'syntax/pie.md',
      description: 'Proportional data as pie slices.',
      markdown: '# Pie',
    };
    const text = buildLlmsTxt(
      [{ title: 'Diagram syntax', links: [page] }],
      new Map([[page.relativePath, page]]),
      'https://example.org/docs/'
    );
    expect(text).toMatch(/^# Mermaid\n\n> /);
    expect(text).toContain(
      '## Diagram syntax\n\n- [Pie Chart](https://example.org/docs/syntax/pie.md): Proportional data as pie slices.'
    );
    expect(text).toContain('https://example.org/docs/llms-full.txt');
  });
});
