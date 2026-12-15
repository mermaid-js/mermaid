import { describe, expect, it } from 'vitest';
import { diagramData } from '../../../examples/src/index.ts';
import { buildGallery, liveEditorUrl, matchesExample } from './exampleGallery.js';

describe('Examples Gallery', () => {
  const items = buildGallery(diagramData);
  it('keeps every example, including repeated heading anchors', () => {
    expect(new Set(items.map((item) => item.id)).size).toBe(
      diagramData.flatMap((g) => g.examples).length
    );
    expect(items.map((item) => item.id)).toEqual(
      expect.arrayContaining([
        'ishikawa-diagram-1',
        'expression-grammar-1',
        'ci-cd-pipeline-with-subgraphs',
      ])
    );
  });
  it('combines diagram filters with case-insensitive source search', () => {
    const results = items.filter((item) =>
      matchesExample(item, 'flowchart', '  Ready to CHECK OUT?  ')
    );
    expect(results.map((item) => item.title)).toEqual(['Online Checkout Flow']);
    expect(
      items.some((item) => matchesExample(item, 'sequence-diagram', 'Ready to check out?'))
    ).toBe(false);
  });
  it('passes multiline Unicode code to the Live Editor in the fragment', () => {
    const code = 'flowchart LR\n A[✓] --> B[東京]';
    const url = new URL(liveEditorUrl(code));
    expect(url.origin + url.pathname).toBe('https://mermaid.live/edit');
    expect(
      JSON.parse(Buffer.from(url.hash.slice('#base64:'.length), 'base64url').toString()).code
    ).toBe(code);
  });
});
