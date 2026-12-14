import { describe, expect, it } from 'vitest';
import { loadConfigReferenceData } from './configSchemaLoader.js';

describe('loadConfigReferenceData', () => {
  const data = loadConfigReferenceData();

  it('separates global, plugin, themeVariables, and diagram scopes', () => {
    const scopeIds = new Set(data.scopes.map((s) => s.id));
    expect(scopeIds.has('global')).toBe(true);
    expect(scopeIds.has('plugins')).toBe(true);
    expect(scopeIds.has('themeVariables')).toBe(true);
    expect(scopeIds.has('flowchart')).toBe(true);
    expect(scopeIds.has('sequence')).toBe(true);

    // themeVariables.* should live in themeVariables scope, not global
    const globalThemeVars = data.items.filter(
      (i) => i.scope === 'global' && i.path.startsWith('themeVariables.')
    );
    expect(globalThemeVars).toHaveLength(0);
  });

  it('samples a short enum with one of its members', () => {
    const charset = data.items.find((i) => i.path === 'ascii.charset');
    expect(charset?.type).toContain(charset?.sampleValue);
  });

  it('excludes private unpublished plugin fragments such as layout-tala', () => {
    expect(data.items.some((i) => i.path.startsWith('tala.'))).toBe(false);
    expect(data.items.some((i) => i.pluginPackage === '@mermaid-js/layout-tala')).toBe(false);
  });

  it('includes public plugin fragments and integrator-only runtime options', () => {
    const byPath = new Map(data.items.map((i) => [i.path, i]));

    expect(byPath.get('elk.preset')?.pluginPackage).toBe('@mermaid-js/layout-elk');
    expect(byPath.get('tidyTree.orientation')?.pluginPackage).toBe('@mermaid-js/layout-tidy-tree');
    expect(byPath.get('handDrawn')?.pluginPackage).toBe('@mermaid-js/plugin-hand-drawn');
    expect(byPath.get('html.labels')?.pluginPackage).toBe('@mermaid-js/plugin-html-labels');

    expect(byPath.get('deterministic')?.integratorOnly).toBe(true);
    expect(byPath.get('limits.maxEdges')?.integratorOnly).toBe(true);
    expect(byPath.get('output.cssVariables')?.integratorOnly).toBe(true);
    expect(byPath.get('securityLevel')?.integratorOnly).toBe(true);

    // Ignored and removed keys must not be marked active
    expect(byPath.get('c4beta.useWidth')?.active).toBe(false);
    expect(byPath.get('flowchart.look')?.active).toBe(false);
    expect(byPath.get('flowchart.htmlLabels')?.active).toBe(false);
  });

  it('strips internal ADR citations and stale themeCSS hints from descriptions', () => {
    const theme = data.items.find((i) => i.path === 'theme')!;
    expect(theme.description).not.toContain('themeCSS');

    for (const item of data.items.filter((i) => i.active)) {
      expect(item.description).not.toMatch(/\(D\d{2,4}\)/);
      expect(item.description).not.toMatch(/\(R-[A-Z]+-\d+\)/);
    }
  });
});
