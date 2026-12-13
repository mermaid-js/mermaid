import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { repoLinkToGitHub } from './repoLinks.js';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const github = 'https://github.com/mermaid-js/mermaid';

describe('repoLinkToGitHub', () => {
  it.each([
    [
      '../../core/src/pipeline/types.ts',
      'community/architecture.md',
      `${github}/blob/develop/packages/core/src/pipeline/types.ts`,
    ],
    ['../../diagram-pie', 'community/new-diagram.md', `${github}/tree/develop/packages/diagram-pie`],
    ['../../../e2e/', 'community/testing.md', `${github}/tree/develop/e2e`],
    [
      '../shared/src/parser/flow-shapes.ts#L10',
      'adding-new-shape.md',
      `${github}/blob/develop/packages/shared/src/parser/flow-shapes.ts#L10`,
    ],
    ['../../../eslint.config.js', 'community/contributing.md', `${github}/blob/develop/eslint.config.js`],
  ])('rewrites %s in %s', (href, page, expected) => {
    expect(repoLinkToGitHub(href, page, repoRoot)).toBe(expected);
  });

  it.each([
    ['./new-diagram.md#testing', 'community/testing.md'],
    ['../adding-new-shape.md', 'community/new-diagram.md'],
    ['../config/usage.md', 'syntax/flowchart.md'],
    ['../', 'community/contributing.md'],
    ['#anchor', 'community/testing.md'],
    ['/syntax/flowchart', 'community/testing.md'],
    ['https://example.com/a.ts', 'community/testing.md'],
    ['../../mermaid/src/does-not-exist.ts', 'community/architecture.md'],
  ])('leaves %s in %s alone', (href, page) => {
    expect(repoLinkToGitHub(href, page, repoRoot)).toBeUndefined();
  });
});
