import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { diagramPackages } from '../../workspace/diagrams.ts';
import { danglingExports } from './manifest.ts';
import type { PackedManifest } from './manifest.ts';
import { packAll } from './publish.ts';

const root = join(import.meta.dirname, '..', '..', '..');
const manifestOf = (tarball: string) =>
  JSON.parse(
    execFileSync('tar', ['-xzOf', tarball, 'package/package.json'], { encoding: 'utf8' })
  ) as PackedManifest;

describe('packAll (this workspace)', () => {
  it('packs the published packages, dependencies first, with published manifests', async () => {
    const outDir = mkdtempSync(join(tmpdir(), 'release-pack-'));
    // The workspace holds beta versions until the first release is versioned, and `pnpm test` runs
    // without a build so `dist/` may not exist yet.
    const packed = await packAll(root, {
      outDir,
      requireRelease: false,
      requireExportTargets: false,
    });
    const names = packed.map((p) => p.name);
    // Every published diagram package, found from its manifest (so a new port joins unchanged),
    // in name order.
    const diagrams = diagramPackages(root)
      .filter((p) => !p.private)
      .map((p) => p.name)
      .sort();
    expect(diagrams.length).toBeGreaterThan(20);
    expect(names).toEqual([
      '@mermaid-js/core',
      '@mermaid-js/shared',
      ...diagrams,
      '@mermaid-js/examples',
      '@mermaid-js/language-service',
      // A dependency of the language server: before it.
      '@mermaid-js/plugin-autoload',
      '@mermaid-js/language-server',
      '@mermaid-js/language-service-codemirror',
      '@mermaid-js/language-service-monaco',
      '@mermaid-js/layout-elk',
      '@mermaid-js/layout-grid',
      '@mermaid-js/layout-tidy-tree',
      '@mermaid-js/mermaid-base',
      '@mermaid-js/plugin-hand-drawn',
      '@mermaid-js/plugin-html-labels',
      '@mermaid-js/plugin-icons',
      '@mermaid-js/plugin-interactions',
      '@mermaid-js/plugin-math',
      // `mermaid` sorts after every `@mermaid-js/` dependency; `mermaid-max` depends on `mermaid`
      // and the eight plugin/layout packages, so it comes last.
      'mermaid',
      '@mermaid-js/mermaid-max',
    ]);
    const mermaid = manifestOf(packed.find((p) => p.name === 'mermaid')!.tarball);
    // Exact: a pinned release must not float its own packages to a newer one.
    expect(mermaid.dependencies?.['@mermaid-js/core']).toBe(packed[0]!.version);
    const files = execFileSync('tar', ['-tzf', packed[4]!.tarball], { encoding: 'utf8' });
    expect(files.split('\n')).toContain('package/LICENSE');
    expect(JSON.stringify(mermaid)).not.toContain('workspace:');
    expect(JSON.stringify(mermaid)).not.toContain('mermaid-source');
    for (const p of packed) expect(danglingExports(manifestOf(p.tarball)), p.name).toEqual([]);
  }, 60_000);

  it('refuses to pack a version that is not a release', async () => {
    const fake = mkdtempSync(join(tmpdir(), 'release-root-'));
    mkdirSync(join(fake, 'packages', 'x'), { recursive: true });
    writeFileSync(
      join(fake, 'packages', 'x', 'package.json'),
      JSON.stringify({ name: 'x', version: '13.0.0-beta.7' })
    );
    const outDir = mkdtempSync(join(tmpdir(), 'release-pack-'));
    await expect(packAll(fake, { outDir })).rejects.toThrow(/not a release version/);
  });

  it('refuses a tarball with test support in it, as a stale dist from an older build has (#816)', async () => {
    const fake = mkdtempSync(join(tmpdir(), 'release-root-'));
    const dir = join(fake, 'packages', 'diagram-x');
    mkdirSync(join(dir, 'dist', 'layout'), { recursive: true });
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        name: '@mermaid-js/diagram-x',
        version: '13.0.0',
        files: ['dist'],
        exports: { '.': './dist/index.js', './testing': { 'mermaid-source': './src/testing.ts' } },
      })
    );
    // The workspace's hook, as `pnpm pack` finds it in a package of this repository.
    writeFileSync(
      join(dir, '.pnpmfile.cjs'),
      `module.exports = require(${JSON.stringify(join(root, '.pnpmfile.cjs'))});\n`
    );
    writeFileSync(join(dir, 'dist', 'index.js'), 'export {};\n');
    writeFileSync(join(dir, 'dist', 'layout', 'index.js'), 'export {};\n');
    const outDir = mkdtempSync(join(tmpdir(), 'release-pack-'));
    expect((await packAll(fake, { outDir })).map((p) => p.name)).toEqual(['@mermaid-js/diagram-x']);
    writeFileSync(join(dir, 'dist', 'layout', 'invariants.js'), 'export {};\n');
    writeFileSync(join(dir, 'dist', 'testing.js'), 'export {};\n');
    await expect(packAll(fake, { outDir })).rejects.toThrow(
      /TEST SUPPORT in @mermaid-js\/diagram-x.*\n(?:.*\n)*.*dist\/layout\/invariants\.js/
    );
  });

  it('refuses a tarball with a .map file or a sourceMappingURL comment (mermaid-js/mermaid-v13#1718)', async () => {
    const fake = mkdtempSync(join(tmpdir(), 'release-root-'));
    const dir = join(fake, 'packages', 'pkg-x');
    mkdirSync(join(dir, 'dist'), { recursive: true });
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        name: '@mermaid-js/pkg-x',
        version: '13.0.0',
        files: ['dist'],
        exports: { '.': './dist/index.js' },
      })
    );
    writeFileSync(join(dir, 'dist', 'index.js'), 'export {};\n');
    const outDir = mkdtempSync(join(tmpdir(), 'release-pack-'));
    expect((await packAll(fake, { outDir })).map((p) => p.name)).toEqual(['@mermaid-js/pkg-x']);

    writeFileSync(join(dir, 'dist', 'index.js.map'), '{"version":3,"sources":[]}\n');
    await expect(packAll(fake, { outDir })).rejects.toThrow(
      /SOURCE MAP in @mermaid-js\/pkg-x.*\n.*dist\/index\.js\.map/
    );

    const fakeComment = mkdtempSync(join(tmpdir(), 'release-root-'));
    const dirComment = join(fakeComment, 'packages', 'pkg-y');
    mkdirSync(join(dirComment, 'dist'), { recursive: true });
    writeFileSync(
      join(dirComment, 'package.json'),
      JSON.stringify({
        name: '@mermaid-js/pkg-y',
        version: '13.0.0',
        files: ['dist'],
        exports: { '.': './dist/index.mjs' },
      })
    );
    writeFileSync(
      join(dirComment, 'dist', 'index.mjs'),
      'export {};\n//# sourceMappingURL=index.mjs.map\n'
    );
    await expect(packAll(fakeComment, { outDir })).rejects.toThrow(
      /SOURCE MAP in @mermaid-js\/pkg-y.*\n.*dist\/index\.mjs \(sourceMappingURL\)/
    );
  });

  it('refuses a tarball whose declared export, main, types or bin targets are missing', async () => {
    const fake = mkdtempSync(join(tmpdir(), 'release-root-'));
    const dir = join(fake, 'packages', 'pkg-z');
    mkdirSync(join(dir, 'dist'), { recursive: true });
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        name: '@mermaid-js/pkg-z',
        version: '13.0.0',
        files: ['dist'],
        main: './dist/index.js',
        types: './dist/index.d.ts',
        bin: { 'pkg-z': './dist/cli.js' },
        exports: {
          '.': { types: './dist/index.d.ts', default: './dist/index.js' },
          './fonts/*.json': './dist/fonts/*.json',
        },
      })
    );
    writeFileSync(join(dir, 'dist', 'index.js'), 'export {};\n');
    const outDir = mkdtempSync(join(tmpdir(), 'release-pack-'));
    await expect(packAll(fake, { outDir })).rejects.toThrow(
      /MISSING EXPORT TARGET in @mermaid-js\/pkg-z.*\ndist\/index\.d\.ts\ndist\/fonts\/\*\.json\ndist\/cli\.js/
    );
  });
});
