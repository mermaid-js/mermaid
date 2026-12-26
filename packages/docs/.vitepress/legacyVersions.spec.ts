import { describe, expect, it } from 'vitest';
import { legacyDocsUrl, legacyMajors, legacyMajorsFor, legacyPageUrl } from './legacyVersions.js';

const jsOrg = 'https://mermaid.js.org/';
const mermaidAi = 'https://mermaid.ai/open-source/';

describe('legacyVersions', () => {
  it('serves every major from v10 up to the one before the current release, newest first', () => {
    expect(legacyMajors).toEqual([12, 11, 10]);
    expect(legacyMajorsFor('14.2.1')).toEqual([13, 12, 11, 10]);
    expect(legacyMajorsFor('14.0.0-a.2')).toEqual([13, 12, 11, 10]);
    expect(legacyMajorsFor('10.9.8')).toEqual([]);
  });

  it('links within the site on mermaid.js.org, so local and preview builds stay local', () => {
    expect(legacyDocsUrl(12, jsOrg)).toBe('/v12/');
    expect(legacyDocsUrl(12, jsOrg, '/syntax/flowchart.html')).toBe(
      '/v12/syntax/flowchart.html'
    );
  });

  it('links to mermaid.js.org from every other deploy', () => {
    expect(legacyDocsUrl(12, mermaidAi)).toBe('https://mermaid.js.org/v12/');
  });

  it('maps a missing page to the same path in the older version', () => {
    expect(legacyPageUrl(12, jsOrg, 'config/schema-docs/config.html')).toBe(
      '/v12/config/schema-docs/config.html'
    );
    expect(legacyPageUrl(12, mermaidAi, 'config/faq.html')).toBe(
      'https://mermaid.js.org/v12/config/faq.html'
    );
  });

  it('does not point a page that is already in an older version at itself', () => {
    expect(legacyPageUrl(12, jsOrg, 'v12/missing.html')).toBeUndefined();
    expect(legacyPageUrl(12, jsOrg, '/v12/')).toBeUndefined();
    expect(legacyPageUrl(12, jsOrg, 'v10/syntax/flowchart.html')).toBeUndefined();
  });
});
