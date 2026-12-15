import { describe, expect, it } from 'vitest';
import { INTEGRATOR_ONLY_KEYS } from '../../core/src/config/secure.ts';
import { DEFAULT_LIMITS } from '../../core/src/limits/index.ts';
import { BASE_VARIABLES, PALETTE_VARIABLES } from '../../core/src/theme/vocabulary.ts';
import { createConfigSearch } from './configSearch.js';
import { GLOBAL_PRIORITY, loadConfigReferenceData } from './configSchemaLoader.js';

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

  it('lists the prioritised global keys first, in their order, before every other global key', () => {
    const globalPaths = data.items.filter((i) => i.scope === 'global').map((i) => i.path);
    const prioritised = GLOBAL_PRIORITY.filter((path) => globalPaths.includes(path));
    expect(globalPaths.slice(0, prioritised.length)).toEqual(prioritised);
    // The runtime options are among them, so none is stranded below the deprecated keys.
    expect(prioritised).toContain('limits.maxSourceLength');
    expect(prioritised).toContain('fontTables');
  });

  it('marks every key core locks as integrator-only, so it is never offered as YAML', () => {
    const byHead = new Map(data.items.map((i) => [i.path.split('.')[0], i]));
    for (const key of INTEGRATOR_ONLY_KEYS) {
      const item = byHead.get(key);
      if (item) expect(item.integratorOnly, key).toBe(true);
    }
    expect(data.items.find((i) => i.path === 'imageLabels')?.integratorOnly).toBe(true);
  });

  it('samples a map of colours with an entry sankey accepts', () => {
    const nodeColors = data.items.find((i) => i.path === 'sankey.nodeColors')!;
    const sample = JSON.parse(nodeColors.sampleValue) as Record<string, string>;
    expect(Object.values(sample)).not.toHaveLength(0);
    for (const colour of Object.values(sample)) expect(colour).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('gives the fontTables sample the import that defines what it names', () => {
    const fontTables = data.items.find((i) => i.path === 'fontTables')!;
    expect(fontTables.sampleValue).toBe('[recursive]');
    expect(fontTables.sampleImport).toBe(
      "import recursive from 'mermaid/fonts/recursive.json' with { type: 'json' };"
    );
  });

  it('has a card for every render limit, with the default core uses', () => {
    const byPath = new Map(data.items.map((i) => [i.path, i]));
    for (const [name, value] of Object.entries(DEFAULT_LIMITS)) {
      const item = byPath.get(`limits.${name}`);
      expect(item?.defaultValue, name).toBe(String(value));
      expect(item?.integratorOnly, name).toBe(true);
      expect(item?.summary, name).not.toBe('');
    }
  });

  it('has a card for every shared palette', () => {
    const byPath = new Map(data.items.map((i) => [i.path, i]));
    for (const name of PALETTE_VARIABLES) {
      const item = byPath.get(`themeVariables.${name}`);
      expect(item?.scope, name).toBe('themeVariables');
      expect(item?.summary, name).not.toBe('');
    }
  });

  it('has a card for every base theme variable and the colours derived from them', () => {
    const byPath = new Map(data.items.map((i) => [i.path, i]));
    for (const name of [...BASE_VARIABLES, 'primaryBorderColor', 'mainBkg', 'strokeWidth']) {
      const item = byPath.get(`themeVariables.${name}`);
      expect(item?.scope, name).toBe('themeVariables');
      expect(item?.active, name).toBe(true);
      expect(item?.summary, name).not.toBe('');
    }
    expect(byPath.get('themeVariables.primaryColor')?.sampleValue).toMatch(/^"#[0-9a-f]{6}"$/);
    expect(byPath.get('themeVariables.primaryBorderColor')?.summary).toContain(
      'mix(primaryColor, black, 15%)'
    );
    // A variable the schema describes keeps its one card.
    const arrowheads = data.items.filter((i) => i.path === 'themeVariables.arrowheadLength');
    expect(arrowheads).toHaveLength(1);
  });

  it('finds a key by its exact name', () => {
    const search = createConfigSearch(data.items);
    const found = (query: string) => [...search(query)].map((index) => data.items[index]!.path);
    for (const name of ['primaryColor', 'primaryTextColor', 'primaryBorderColor', 'secondaryColor']) {
      expect(found(name), name).toContain(`themeVariables.${name}`);
    }
    expect(found('lineColor')).toContain('themeVariables.lineColor');
    expect(found('limits.maxLayoutWork')).toEqual(['limits.maxLayoutWork']);
    expect(found('actorMargin')).toContain('sequence.actorMargin');
  });
});
