import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assertNoRelativeLazy,
  buildLazyEsmPair,
  chunkName,
  closureGzip,
  filesOf,
  lazyTargets,
  PACKAGES_DIR,
  writeCdnOutputs,
} from './cdn-esbuild.ts';

const dirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('cdn-esbuild', () => {
  it('names workspace and vendor chunks and rejects files outside packages/', () => {
    const cache = new Map<string, string>();
    expect(chunkName(join(PACKAGES_DIR, 'diagram-info/src/index.ts'), 'chunks', { cache })).toBe(
      'chunks/diagram-info'
    );
    expect(
      chunkName(join(PACKAGES_DIR, 'mermaid-base/src/layered.ts'), 'chunks/esm', { cache })
    ).toBe('chunks/esm/mermaid-base-layered');
    expect(
      chunkName('/tmp/project/node_modules/@scope/pkg/dist/index.mjs', 'chunks', {
        allowVendor: true,
      })
    ).toBe('chunks/vendor-scope-pkg-dist-index');
    expect(() => chunkName('/tmp/outside/file.ts', 'chunks', { label: 'test' })).toThrow(
      'test: lazy import outside the workspace packages'
    );
  });

  it('discovers lazy targets, rewrites diagram imports, writes outputs, and reports closure sizes', async () => {
    const work = makeTempDir('cdn-esbuild-work-');
    const outdir = makeTempDir('cdn-esbuild-out-');
    const entry = join(work, 'entry.ts');
    writeFileSync(
      entry,
      [
        "export const loadInfo = () => import('@mermaid-js/diagram-info');",
        "export const loadLayered = () => import('./layered');",
      ].join('\n'),
      'utf8'
    );
    const resolveFixture = {
      name: 'resolve-fixture',
      setup(b: {
        onResolve: (
          opts: { filter: RegExp },
          cb: (args: { path: string }) => { path: string } | undefined
        ) => void;
      }) {
        b.onResolve({ filter: /^(@mermaid-js\/diagram-info|\.\/layered)$/ }, (args) => ({
          path:
            args.path === './layered'
              ? join(PACKAGES_DIR, 'mermaid-base/src/layered.ts')
              : join(PACKAGES_DIR, 'diagram-info/src/index.ts'),
        }));
      },
    };

    const { targets, importers } = await lazyTargets({
      entry,
      outdir,
      plugins: [resolveFixture],
    });
    expect(targets.length).toBe(2);
    expect(importers.size).toBe(1);

    const minNames = new Map(targets.map((f) => [f, chunkName(f, 'chunks')]));
    const plainNames = new Map(targets.map((f) => [f, chunkName(f, 'chunks/esm')]));
    const [minRes, plainRes] = await buildLazyEsmPair({
      entry,
      minOutFile: 'entry.min.mjs',
      plainOutFile: 'entry.mjs',
      outdir,
      importers,
      minNames,
      plainNames,
      anchorGroups: [],
      pluginName: 'test-cdn',
      label: 'test-cdn',
      extraPlugins: [resolveFixture],
    });

    const written = writeCdnOutputs([minRes, plainRes], outdir, (rel) =>
      rel === 'entry.min.mjs' ? '/* banner */' : undefined
    );
    expect(written.get('entry.min.mjs')?.toString('utf8').startsWith('/* banner */\n')).toBe(true);
    const plainEntry = readFileSync(join(outdir, 'entry.mjs'), 'utf8');
    expect(plainEntry).toContain('chunks/esm/diagram-info.mjs');
    expect(plainEntry).not.toContain('__MERMAID_DIAGRAM_IMPORTS__');

    const files = filesOf(minRes.metafile!, outdir, written);
    expect(() => assertNoRelativeLazy(files, 'test-cdn')).not.toThrow();
    expect(closureGzip(files, 'entry.min.mjs')).toBeGreaterThan(0);
    expect(() =>
      assertNoRelativeLazy(
        [{ path: 'bad.mjs', gzip: 10, imports: [], lazy: ['chunks/a.mjs'] }],
        'test-cdn'
      )
    ).toThrow('test-cdn: relative lazy imports left in bad.mjs');
  });
});
