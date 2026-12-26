import { createMermaid } from 'mermaid';
import { describe, expect, it } from 'vitest';
import { loadConfigReferenceData, type ConfigItem } from './configSchemaLoader.js';

/**
 * The reference offers each key's sample to copy. These render with the copied value and check
 * that Mermaid neither drops it nor warns about it (#9309).
 */
const data = loadConfigReferenceData();
const byPath = new Map(data.items.map((item) => [item.path, item]));

/** The config object a copied sample sets, as `mermaid.initialize()` gets it. */
const configOf = (item: ConfigItem): Record<string, unknown> =>
  item.path
    .split('.')
    .reduceRight<unknown>((value, key) => ({ [key]: value }), JSON.parse(item.sampleValue)) as Record<
    string,
    unknown
  >;

const warningsFor = async (source: string, config: Record<string, unknown>) => {
  const mermaid = createMermaid();
  mermaid.initialize({ ...config, startOnLoad: false });
  const { warnings } = await mermaid.render('sample', source);
  return warnings.map((warning) => `${warning.code}: ${warning.message}`);
};

describe('copied configuration samples', () => {
  it('colours a sankey node from the nodeColors sample', async () => {
    const codes = await warningsFor('sankey\na,b,1', configOf(byPath.get('sankey.nodeColors')!));
    expect(codes).toEqual([]);
  });

  it('sets every shared theme variable without a warning', async () => {
    const themeVariables = Object.fromEntries(
      data.items
        .filter((item) => item.scope === 'themeVariables' && item.active)
        .map((item) => [item.path.slice('themeVariables.'.length), JSON.parse(item.sampleValue)])
    );
    const codes = await warningsFor('flowchart LR\n  a --> b', { theme: 'base', themeVariables });
    expect(codes).toEqual([]);
  });
});
