import { describe, expect, it } from 'vitest';
import { latestReleaseTags } from './resolveLegacyVersions.js';

describe('latestReleaseTags', () => {
  const tags = [
    'mermaid@12.4.1',
    'mermaid@12.10.0-beta.1',
    'mermaid@12.4.0',
    'mermaid@11.9.0',
    'mermaid@11.17.2',
    'v11.17.2',
    'v10.9.8',
    'v10.10.0-rc.1',
    'v10.9.10',
    '@mermaid-js/parser@0.4.0',
  ];

  it('picks the newest stable release of each major, by version rather than text', () => {
    expect(latestReleaseTags(tags, [12, 10])).toEqual([
      { major: 12, tag: 'mermaid@12.4.1' },
      { major: 10, tag: 'v10.9.10' },
    ]);
  });

  it('prefers the mermaid@ tag when a release has both names', () => {
    expect(latestReleaseTags(tags, [11])).toEqual([{ major: 11, tag: 'mermaid@11.17.2' }]);
  });

  it('fails when a major has no release', () => {
    expect(() => latestReleaseTags(tags, [9])).toThrow('No release tag found for v9');
  });
});
