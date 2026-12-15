import { describe, expect, it } from 'vitest';
import { netlifyRedirects } from './netlifyRedirects.js';
import { removedSchemaDocPages, urlRedirectMap } from './theme/redirect.js';

describe('netlifyRedirects (#9309)', () => {
  const rules = netlifyRedirects('/docs/').trimEnd().split('\n');

  it('answers a removed page with a permanent redirect under the site base', () => {
    expect(rules).toContain('/docs/intro/installation.html /docs/config/packages.html 301!');
    expect(rules).toContain('/docs/intro/getting-started.html /docs/intro/index.html 301!');
    expect(rules).toContain('/docs/config/layouts.html /docs/config/plugins.html#layouts 301!');
    expect(rules).toContain('/docs/config/layouts /docs/config/plugins.html#layouts 301!');
  });

  it('has a rule for every page of the redirect map and every removed generated page', () => {
    const sources = rules.map((rule) => rule.split(' ')[0]);
    for (const old of Object.keys(urlRedirectMap)) {
      expect(sources).toContain(`/docs${old}`);
    }
    for (const page of removedSchemaDocPages) {
      expect(sources).toContain(`/docs/config/schema-docs/${page}`);
      expect(sources).toContain(`/docs/config/schema-docs/${page}.html`);
    }
    expect(rules).toContain('/docs/config/setup/* /docs/config/usage.html 301!');
    expect(new Set(sources).size).toBe(sources.length);
  });

  it('follows the base of the site', () => {
    expect(netlifyRedirects('/')).toContain('/intro/installation.html /config/packages.html 301!');
  });
});
