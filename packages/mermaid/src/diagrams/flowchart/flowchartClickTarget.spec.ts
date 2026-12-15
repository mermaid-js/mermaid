/**
 * A node link with a target such as `_blank` keeps that target under the default
 * securityLevel, and `_blank` gets rel="noopener" (https://github.com/mermaid-js/mermaid/issues/5550).
 */
import { beforeAll, describe, expect } from 'vitest';
import { addDiagrams } from '../../diagram-api/diagram-orchestration.js';
import { mermaidAPI } from '../../mermaidAPI.js';
import { jsdomIt } from '../../tests/util.js';

const anchorsOf = (svg: string): string[] => svg.match(/<a [^>]*>/g) ?? [];

describe('flowchart link target under the default security level', () => {
  beforeAll(() => {
    addDiagrams();
  });

  jsdomIt(
    'keeps target="_blank" and adds rel="noopener" on a link',
    async () => {
      const { svg } = await mermaidAPI.render(
        'click-blank-issue-syntax',
        'graph\na\nclick a "https://www.google.com" _blank'
      );
      const [anchor] = anchorsOf(svg);

      expect(anchor).toContain('href="https://www.google.com/"');
      expect(anchor).toContain('target="_blank"');
      expect(anchor).toContain('rel="noopener"');
    },
    30000
  );

  jsdomIt('keeps a named target such as _self', async () => {
    const { svg } = await mermaidAPI.render(
      'click-self',
      'graph\na\nclick a href "https://www.google.com" _self'
    );
    const [anchor] = anchorsOf(svg);

    expect(anchor).toContain('target="_self"');
    expect(anchor).not.toContain('rel="noopener"');
  });

  jsdomIt('adds no target when the link names none', async () => {
    const { svg } = await mermaidAPI.render(
      'click-no-target',
      'graph\na\nclick a href "https://www.google.com"'
    );
    const [anchor] = anchorsOf(svg);

    expect(anchor).toContain('href="https://www.google.com/"');
    expect(anchor).not.toContain('target=');
  });
});
