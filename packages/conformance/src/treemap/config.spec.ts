/**
 * #514: the `treemap` config section against v12 12.2.0's `treemapDb.getConfig()`
 * (`cleanAndMerge({...DEFAULT_CONFIG.treemap, ...getConfig().treemap})`, `db.ts:28-35`): the
 * plugin's generated defaults, and the section a render hands the layout, equal what v12's DB
 * returns for the same site config. v12's side is that `getConfig()`, printed once from 12.2.0
 * (D863, #1614). v12 had no schema section for treemap; its defaults
 * (`defaultConfig.ts:326-337`) are the schema's. Out-of-range values (`TREEMAP_CONFIG_INVALID`,
 * D226) are gated by `packages/mermaid/src/treemap.spec.ts`.
 */
import { treemap } from '@mermaid-js/diagram-treemap';
import { createMermaid } from 'mermaid';
import { describe, expect, it } from 'vitest';

const BODY = 'treemap\n  "a": 1\n';

/** The `treemap` section v13's layout is handed under `site` config. */
async function v13Config(site: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  let seen: Record<string, unknown> | undefined;
  const spy = {
    ...treemap,
    layout: (...args: Parameters<typeof treemap.layout>) => {
      seen = { ...(args[1].config.treemap as Record<string, unknown>) };
      return treemap.layout(...args);
    },
  };
  const m = createMermaid();
  m.initialize({ deterministic: true, ...site });
  await m.registerExternalDiagrams([spy], { lazyLoad: false, replace: true });
  await m.render('cfg', BODY);
  if (!seen) throw new Error('the layout was not called');
  return seen;
}

const keysOf = (old: object, now: Record<string, unknown>): object =>
  Object.fromEntries(Object.keys(old).map((k) => [k, now[k]]));

describe('treemap config against v12 12.2.0 (#514)', () => {
  it('the plugin’s generated defaults are v12’s, key for key', () => {
    expect(treemap.configDefaults).toEqual({
      useMaxWidth: true,
      padding: 10,
      diagramPadding: 8,
      showValues: true,
      nodeWidth: 100,
      nodeHeight: 40,
      borderWidth: 1,
      valueFontSize: 12,
      labelFontSize: 14,
      valueFormat: ',',
    });
  });

  it('gives every key a default, which `config.ts` reads unchecked', () => {
    const keys = ['padding', 'diagramPadding', 'showValues', 'nodeWidth', 'nodeHeight'];
    for (const key of [...keys, 'valueFormat', 'useMaxWidth'])
      expect(treemap.configDefaults[key], key).toBeDefined();
  });

  it('a site treemap config reaches the layout as v12’s DB has it', async () => {
    const site = {
      treemap: {
        padding: 4,
        diagramPadding: 0,
        showValues: false,
        nodeWidth: 80,
        nodeHeight: 0,
        valueFormat: '$0,0',
        useMaxWidth: false,
      },
    };
    const old = {
      useMaxWidth: false,
      padding: 4,
      diagramPadding: 0,
      showValues: false,
      nodeWidth: 80,
      nodeHeight: 0,
      borderWidth: 1,
      valueFontSize: 12,
      labelFontSize: 14,
      valueFormat: '$0,0',
    };
    expect(keysOf(old, await v13Config(site))).toEqual(old);
  });
});
