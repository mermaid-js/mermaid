import { describe, expect, it } from 'vitest';
import { htmlToMarkdown } from './htmlToMarkdown.js';

describe('htmlToMarkdown', () => {
  const page = [
    '<body><p>Outside the root.</p>',
    '<div class="v13-demo"><!--[-->',
    '<h2 id="speed">Up to 100× faster</h2>',
    '<div><div><p>Only <code>mermaid.render()</code> is <strong>timed</strong>. See the',
    '<a href="/docs/config/migration#api">Migration guide</a>.</p></div></div>',
    '<button type="button">Run again</button><label>Mindmap<input type="radio"></label>',
    '<ul><li>Security defaults. <a href="https://example.com/x">More</a></li><li>Runtime.</li></ul>',
    '<pre><code>const a = &#39;x&#39;;\n  a --&gt; b;</code></pre>',
    '<span>Loose text in a span</span>',
    '<!--]--></div>',
    '<p>After the root.</p></body>',
  ].join('\n');

  it('keeps the headings, paragraphs, lists and code of the root element', () => {
    expect(htmlToMarkdown(page, { rootClass: 'v13-demo', origin: 'https://example.org' })).toBe(
      [
        '## Up to 100× faster',
        'Only `mermaid.render()` is **timed**. See the [Migration guide](https://example.org/docs/config/migration#api).',
        '- Security defaults. [More](https://example.com/x)\n- Runtime.',
        "```\nconst a = 'x';\n  a --> b;\n```",
      ].join('\n\n')
    );
  });

  it('leaves out controls and text that belongs to no block', () => {
    const markdown = htmlToMarkdown(page, { rootClass: 'v13-demo', origin: 'https://example.org' });
    for (const dropped of ['Run again', 'Mindmap', 'Loose text', 'Outside', 'After']) {
      expect(markdown).not.toContain(dropped);
    }
  });

  it('keeps code that stands on its own, such as an install command', () => {
    const html =
      '<div class="v13-demo"><div class="install-line"><code>npm install mermaid</code>' +
      '<button>Copy</button></div><p>Then import it.</p></div>';
    expect(htmlToMarkdown(html, { rootClass: 'v13-demo', origin: 'https://e.org' })).toBe(
      '`npm install mermaid`\n\nThen import it.'
    );
  });

  it('returns nothing when the page has no such element', () => {
    expect(htmlToMarkdown('<p>x</p>', { rootClass: 'v13-demo', origin: 'https://e.org' })).toBe('');
  });
});
