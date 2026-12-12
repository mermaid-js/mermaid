import { describe, expect, it } from 'vitest';
import { highlightMermaidHtml } from './mermaidHighlight.js';

describe('highlightMermaidHtml', () => {
  it('highlights flowchart keywords, nodes, and operators with cm-mermaid-* classes', async () => {
    const html = await highlightMermaidHtml('flowchart LR\n  A[Start] --> B[End]');
    expect(html).toContain('cm-mermaid-keyword');
    expect(html).toContain('cm-mermaid-node');
    expect(html).toContain('cm-mermaid-operator');
    expect(html).toContain('Start');
    expect(html).toContain('End');
  });

  it('highlights v13 agentflow syntax', async () => {
    const html = await highlightMermaidHtml('agentflow\n  start([Trigger]) --> run[Run tool]');
    expect(html).toContain('cm-mermaid-keyword');
    expect(html).toContain('Trigger');
  });

  it('escapes HTML special characters inside labels', async () => {
    const html = await highlightMermaidHtml('flowchart TD\n  A["<b>Safe</b>"] --> B');
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;b&gt;Safe&lt;/b&gt;');
  });
});
