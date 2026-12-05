/**
 * #577: the `treeView` config section against v12 12.2.0's `db.getConfig()`
 * (`cleanAndMerge(defaultConfig, getConfig().treeView)`, `db.ts:48-50`): the plugin's generated
 * defaults, and the section a render hands the layout, equal what v12's DB returns for the same
 * site config. v12's side is that `getConfig()`, printed once from 12.2.0 (D863, #1614).
 * Out-of-range values (`TREEVIEW_CONFIG_INVALID`, D226) are gated by
 * `packages/mermaid/src/treeView.spec.ts`.
 */
import { treeView } from '@mermaid-js/diagram-treeview';
import { createMermaid } from 'mermaid';
import { describe, expect, it } from 'vitest';

const BODY = 'treeView-beta\n  a\n';

/** The `treeView` section v13's layout is handed under `site` config. */
async function v13Config(site: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  let seen: Record<string, unknown> | undefined;
  const spy = {
    ...treeView,
    layout: (...args: Parameters<typeof treeView.layout>) => {
      seen = { ...(args[1].config.treeView as Record<string, unknown>) };
      return treeView.layout(...args);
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

describe('treeView config against v12 12.2.0 (#577)', () => {
  it('the plugin’s generated defaults are v12’s, key for key', () => {
    expect(treeView.configDefaults).toEqual({
      useMaxWidth: true,
      rowIndent: 10,
      paddingX: 5,
      paddingY: 5,
      lineThickness: 1,
      showIcons: false,
      defaultIconPack: '',
      filenameIcons: {},
      extensionIcons: {},
    });
  });

  it('a site treeView config reaches the layout as v12’s DB has it', async () => {
    const site = {
      treeView: {
        rowIndent: 4,
        paddingX: 0,
        paddingY: 9,
        lineThickness: 3,
        showIcons: true,
        defaultIconPack: 'fa',
        filenameIcons: { Dockerfile: 'logos:docker' },
        extensionIcons: { '.ts': 'none' },
        useMaxWidth: false,
      },
    };
    const old = {
      useMaxWidth: false,
      rowIndent: 4,
      paddingX: 0,
      paddingY: 9,
      lineThickness: 3,
      showIcons: true,
      defaultIconPack: 'fa',
      filenameIcons: { Dockerfile: 'logos:docker' },
      extensionIcons: { '.ts': 'none' },
    };
    expect(keysOf(old, await v13Config(site))).toEqual(old);
  });
});
