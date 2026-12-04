/**
 * #497: the `wardley-beta` config section against v12 12.2.0 (D421). v12's DB read
 * `getConfig()['wardley-beta']` (`wardleyDb.ts:16-18`), which only `initialize()` set: the key
 * is not in v12's `defaultConfig`, so its sanitiser dropped it from front matter and `%%{init}`
 * (the spec's Q1). v13 honours the section from every source, as for every other type: the
 * plugin's `configSection` is v12's name, so `configDefaults`, front matter, `%%{init}` and an
 * init `config` key all land in `wardley-beta`, which the layout reads. What v12's DB returned
 * for each source is a literal, printed once from 12.2.0 (D863, #1614). The schema's defaults
 * are v12's renderer defaults (`wardleyRenderer.ts:52-65`). Out-of-range values
 * (`WARDLEY_CONFIG_INVALID`, D424) are gated by `packages/mermaid/src/wardley.spec.ts`.
 */
import { readFileSync } from 'node:fs';
import { wardley } from '@mermaid-js/diagram-wardley';
import { firstPartyFacets } from '@mermaid-js/language-service';
import { createMermaid } from 'mermaid';
import { describe, expect, it } from 'vitest';

const BODY = 'wardley-beta\ncomponent A [0.5, 0.5]\n';
const SECTION = { width: 400, padding: 20, showGrid: true, useMaxWidth: false };
const json = JSON.stringify(SECTION);

/**
 * Each source a document or site can set the section from, as site config and text, with the
 * `getConfig()` 12.2.0's DB returned for it (`undefined` where v12 dropped the section).
 */
const SOURCES: readonly (readonly [string, Record<string, unknown>, string, object | undefined])[] =
  [
    [
      'initialize()',
      { 'wardley-beta': SECTION },
      BODY,
      { width: 400, padding: 20, showGrid: true, useMaxWidth: false },
    ],
    [
      'front matter',
      {},
      `---\nconfig:\n  wardley-beta:\n    width: 400\n    padding: 20\n    showGrid: true\n    useMaxWidth: false\n---\n${BODY}`,
      undefined,
    ],
    ['%%{init} section', {}, `%%{init: {"wardley-beta": ${json}}}%%\n${BODY}`, undefined],
    ['%%{init} config key', {}, `%%{init: {"config": ${json}}}%%\n${BODY}`, undefined],
  ];

/** The `wardley-beta` section v13's layout is handed for `text` under `site` config. */
async function v13Config(
  site: Record<string, unknown>,
  text: string
): Promise<Record<string, unknown>> {
  let seen: Record<string, unknown> | undefined;
  const spy = {
    ...wardley,
    layout: (...args: Parameters<typeof wardley.layout>) => {
      seen = { ...(args[1].config['wardley-beta'] as Record<string, unknown>) };
      return wardley.layout(...args);
    },
  };
  const m = createMermaid();
  m.initialize({ deterministic: true, ...site });
  await m.registerExternalDiagrams([spy], { lazyLoad: false, replace: true });
  await m.render('cfg', text);
  if (!seen) throw new Error('the layout was not called');
  return seen;
}

describe('the wardley-beta config section against v12 12.2.0 (#497, D421)', () => {
  it('names one section in the plugin, the manifest, the facet row and the schema', () => {
    const at = (path: string) => new URL(`../../../${path}`, import.meta.url);
    const pkg = JSON.parse(readFileSync(at('diagram-wardley/package.json'), 'utf8')) as {
      mermaid: { id: string; section: string };
    };
    const schema = readFileSync(at('core/schema/config.schema.yaml'), 'utf8');
    expect(wardley.configSection).toBe('wardley-beta');
    expect(pkg.mermaid).toMatchObject({ id: wardley.id, section: wardley.configSection });
    expect(firstPartyFacets.find((e) => e.type === 'wardley')?.section).toBe(wardley.configSection);
    // The schema's top-level section of that name holds the wardley options.
    expect(schema).toContain(
      `\n  ${wardley.configSection}:\n    $ref: '#/$defs/WardleyDiagramConfig'\n`
    );
  });

  it('the plugin’s generated defaults are v12’s renderer defaults, key for key', async () => {
    expect(wardley.configDefaults).toEqual({
      width: 900,
      height: 600,
      padding: 48,
      nodeRadius: 6,
      nodeLabelOffset: 8,
      axisFontSize: 12,
      labelFontSize: 10,
      showGrid: false,
      useMaxWidth: true,
    });
    expect(await v13Config({}, BODY)).toEqual(wardley.configDefaults);
  });

  it('v12 took the section from initialize() only; front matter and %%{init} were dropped', () => {
    expect(SOURCES.map(([label, , , v12]) => [label, v12 !== undefined])).toEqual([
      ['initialize()', true],
      ['front matter', false],
      ['%%{init} section', false],
      ['%%{init} config key', false],
    ]);
  });

  it.each(SOURCES.map(([label, site, text, v12]) => [label, site, text, v12]))(
    '%s: reaches the layout as v12’s initialize() gave it',
    async (_label, site, text, v12) => {
      const now = await v13Config(site, text);
      expect(now).toEqual({ ...wardley.configDefaults, ...SECTION });
      // Where v12 read the section, v13 hands the layout what v12's DB returned.
      if (v12) expect(now).toMatchObject(v12);
    }
  );
});
