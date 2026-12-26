/** D313: lazy diagram groups in the production bundle and with a standalone editor entry. */
import { fileURLToPath } from 'node:url';
import { build, type BuildOptions, type Metafile } from 'esbuild';
import { beforeAll, describe, expect, it } from 'vitest';
import { benchDefine } from './build.ts';
import { stableCorePlan, stableCorePlugin, staticClosure } from './stable-chunks.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const ENTRY = 'packages/mermaid/src/cdn.ts';
const FLOW = 'packages/diagram-flowchart/src/';
const LANGUAGE = FLOW + 'language.ts';
const PAINT = 'packages/shared/src/svg/node-paint.ts';
const PARSER = 'packages/shared/src/parser/flow.ts';

async function diagramBundle(editor: boolean): Promise<Metafile> {
  const options = {
    absWorkingDir: ROOT,
    entryPoints: editor ? [ENTRY, LANGUAGE] : [ENTRY],
    outdir: 'out',
    write: false,
    bundle: true,
    splitting: true,
    format: 'esm',
    minify: true,
    logLevel: 'silent',
    metafile: true,
    conditions: ['mermaid-source'],
    define: benchDefine(false),
  } satisfies BuildOptions;
  const { metafile } = await build(options);
  const lazy = Object.values(metafile.outputs)
    .map((o) => o.entryPoint)
    .filter((e): e is string => e !== undefined && e !== ENTRY && e !== LANGUAGE);
  const plan = stableCorePlan(metafile, ROOT, ROOT + ENTRY, editor ? [lazy, [LANGUAGE]] : [lazy]);
  return (await build({ ...options, plugins: [stableCorePlugin(plan)] })).metafile;
}

function output(meta: Metafile, entry: string): string {
  const path = Object.keys(meta.outputs).find((p) => meta.outputs[p]!.entryPoint === entry);
  if (!path) throw new Error(`No output for ${entry}`);
  return path;
}

describe('lazy diagram groups (D313)', () => {
  let prod: Metafile;
  beforeAll(async () => {
    prod = await diagramBundle(false);
  }, 60_000);

  it('keeps flow paint with its parser and the state lexer with its re-export', () => {
    const chunks = Object.values(prod.outputs).map((o) => Object.keys(o.inputs));
    expect(chunks).toContainEqual(expect.arrayContaining([PAINT, PARSER]));
    expect(chunks).toContainEqual(
      expect.arrayContaining([
        'packages/shared/src/parser/state.ts',
        'packages/shared/src/parser/state-lexer.ts',
      ])
    );
  });

  it('keeps shared flowchart layout with its plugin without a further import round', () => {
    const plugin = output(prod, FLOW + 'index.ts');
    const parts = staticClosure(prod, plugin);
    const initial = new Set(staticClosure(prod, output(prod, ENTRY)));
    const direct = new Set(prod.outputs[plugin]!.imports.map((i) => i.path));
    expect(parts.slice(1).filter((p) => !direct.has(p) && !initial.has(p))).toEqual([]);
    const modules = parts.map((p) => Object.keys(prod.outputs[p]!.inputs));
    expect(modules).toContainEqual(
      expect.arrayContaining([FLOW + 'plugin.ts', FLOW + 'render/render.ts'])
    );
    expect(modules.flat()).not.toContain(FLOW + 'ascii.ts');
  });

  it('keeps flow paint and the plugin out of the standalone language entry (R-LANG-8)', async () => {
    const cdn = await diagramBundle(true);
    const inputs = staticClosure(cdn, output(cdn, LANGUAGE)).flatMap((p) =>
      Object.keys(cdn.outputs[p]!.inputs)
    );
    expect(inputs).toContain(PARSER);
    expect(inputs).not.toContain(PAINT);
    expect(inputs).not.toContain(FLOW + 'plugin.ts');
  }, 60_000);
});
