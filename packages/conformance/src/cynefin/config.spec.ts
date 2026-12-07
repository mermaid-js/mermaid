/**
 * #469: the `cynefin` config section against v12 12.2.0's `cynefinDb.getConfig()`
 * (`cleanAndMerge(DEFAULT_CONFIG.cynefin, getConfig().cynefin)`, `cynefinDb.ts:71-76`): the
 * plugin's generated defaults, and the section a render resolves from site config, an
 * `%%{init}%%` directive and front matter, equal what v12's DB returns for the same config.
 * v13's side is the `ctx.config.cynefin` the plugin's layout is handed. v12's side is the
 * `getConfig()` of each case, printed once from 12.2.0 with the case's config given through
 * `initialize` (D863, #1614). v12's `render` merges a directive or front matter the same way,
 * and reading them is core's preprocess, shared by every type and gated in `preprocess.spec.ts`.
 */
import { cynefin } from '@mermaid-js/diagram-cynefin';
import { createMermaid } from 'mermaid';
import { describe, expect, it } from 'vitest';

/** The `cynefin` section v13's layout is handed for `text` under `site` config. */
async function v13Config(text: string, site: Record<string, unknown> = {}): Promise<object> {
  let seen: object | undefined;
  const spy = {
    ...cynefin,
    layout: (...args: Parameters<typeof cynefin.layout>) => {
      seen = { ...(args[1].config.cynefin as object) };
      return cynefin.layout(...args);
    },
  };
  const m = createMermaid();
  m.initialize({ deterministic: true, ...site });
  await m.registerExternalDiagrams([spy], { lazyLoad: false, replace: true });
  await m.render('cfg', text);
  if (!seen) throw new Error('the layout was not called');
  return seen;
}

/** The keys v12's DB reports, from v13's section (v13 also carries `look`, `theme`, … if set). */
const keysOf = (old: object, now: object): object =>
  Object.fromEntries(Object.keys(old).map((k) => [k, (now as Record<string, unknown>)[k]]));

const BODY = 'cynefin-beta\n  complex\n    "a"\n';

type Config = Record<string, unknown>;

/** v12 12.2.0's `cynefinDb.getConfig()` with no config. */
const V12_DEFAULTS: Config = {
  useMaxWidth: true,
  width: 800,
  height: 600,
  padding: 40,
  showDomainDescriptions: true,
  boundaryAmplitude: 8,
  seed: 0,
};

/** `[name, v13 text, v13 site config, v12's getConfig() for the same config]`. */
const CASES: readonly [name: string, text: string, site: Config, v12: Config][] = [
  ['no config', BODY, {}, V12_DEFAULTS],
  [
    'site config',
    BODY,
    { cynefin: { width: 1000, seed: 42, showDomainDescriptions: false } },
    {
      useMaxWidth: true,
      width: 1000,
      height: 600,
      padding: 40,
      showDomainDescriptions: false,
      boundaryAmplitude: 8,
      seed: 42,
    },
  ],
  [
    'an init directive',
    '%%{init: {"cynefin": {"height": 300, "padding": 0, "boundaryAmplitude": 15}}}%%\n' + BODY,
    {},
    {
      useMaxWidth: true,
      width: 800,
      height: 300,
      padding: 0,
      showDomainDescriptions: true,
      boundaryAmplitude: 15,
      seed: 0,
    },
  ],
  [
    'front matter',
    '---\nconfig:\n  cynefin:\n    useMaxWidth: false\n    seed: 7\n---\n' + BODY,
    {},
    {
      useMaxWidth: false,
      width: 800,
      height: 600,
      padding: 40,
      showDomainDescriptions: true,
      boundaryAmplitude: 8,
      seed: 7,
    },
  ],
  [
    'front matter over site config',
    '---\nconfig:\n  cynefin:\n    width: 640\n---\n' + BODY,
    { cynefin: { width: 1000, height: 500 } },
    {
      useMaxWidth: true,
      width: 640,
      height: 500,
      padding: 40,
      showDomainDescriptions: true,
      boundaryAmplitude: 8,
      seed: 0,
    },
  ],
];

describe('cynefin config against v12 12.2.0 (#469)', () => {
  it('generated defaults are v12’s getConfig() with no config', () => {
    expect(cynefin.configDefaults).toEqual(V12_DEFAULTS);
  });

  it.each(CASES)('%s: the layout gets v12’s getConfig()', async (_name, text, site, old) => {
    expect(keysOf(old, await v13Config(text, site))).toEqual(old);
  });
});
