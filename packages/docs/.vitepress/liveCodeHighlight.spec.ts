import { describe, expect, it } from 'vitest';
import { highlightMermaidLive } from './liveCodeHighlight.js';

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

describe('highlightMermaidLive', () => {
  it('highlights Mermaid flowchart keywords and preserves exact character geometry', () => {
    const src = `flowchart LR\n    Client([Browser]) --> API[Service]`;
    const html = highlightMermaidLive(src, 'dark');
    expect(html).toContain('style="color:');
    expect(stripTags(html)).toBe(src);
  });

  it('highlights v13 json diagram header and JSON body tokens', () => {
    const src = `json\n{\n  "engine": "mermaid-v13",\n  "fast": true\n}`;
    const html = highlightMermaidLive(src, 'dark');
    expect(html).toContain('style="color:#ff7b72">json</span>');
    expect(stripTags(html)).toBe(src);
  });

  it('preserves trailing newline height parity for textarea overlays', () => {
    const src = `sequenceDiagram\n    A->>B: ping\n`;
    const html = highlightMermaidLive(src, 'light');
    expect(html.split('\n')).toHaveLength(3);
    expect(stripTags(html)).toBe(`${src} `);
  });
});
