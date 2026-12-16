import { describe, expect, it } from 'vitest';
import {
  assertReleaseVersion,
  danglingExports,
  inexactWorkspaceRanges,
  missingExportTargets,
  publishManifest,
  sourceMapEntries,
  testSupportEntries,
  workspaceLeaks,
} from './manifest.ts';
import type { PackedManifest } from './manifest.ts';

/** `packages/mermaid/package.json` after `pnpm pack` rewrote its workspace ranges. */
const mermaid = (): PackedManifest => ({
  name: 'mermaid',
  version: '13.0.0-alpha.3',
  license: 'MIT',
  exports: {
    '.': {
      'mermaid-source': './src/index.ts',
      types: './dist/index.d.ts',
      default: './dist/index.js',
    },
  },
  repository: { type: 'git', url: 'https://github.com/mermaid-js/mermaid' },
  dependencies: {
    '@mermaid-js/core': '^0.0.1-alpha.2',
    '@mermaid-js/diagram-flowchart': '^0.0.1-alpha.2',
  },
  devDependencies: { tsx: '^4.20.6', '@mermaid-js/conformance': 'workspace:*' },
});

const flowchart = (): PackedManifest => ({
  name: '@mermaid-js/diagram-flowchart',
  version: '0.0.1-alpha.2',
  peerDependencies: { '@mermaid-js/core': '^0.0.1-alpha.2' },
});

describe('published manifests', () => {
  it('keeps names, drops the source export condition and devDependencies', () => {
    expect(publishManifest(mermaid())).toEqual({
      name: 'mermaid',
      version: '13.0.0-alpha.3',
      license: 'MIT',
      exports: { '.': { types: './dist/index.d.ts', default: './dist/index.js' } },
      repository: { type: 'git', url: 'https://github.com/mermaid-js/mermaid' },
      dependencies: {
        '@mermaid-js/core': '^0.0.1-alpha.2',
        '@mermaid-js/diagram-flowchart': '^0.0.1-alpha.2',
      },
    });
  });

  it('finds workspace: ranges that would make a tarball uninstallable', () => {
    expect(workspaceLeaks(flowchart())).toEqual([]);
    expect(
      workspaceLeaks({
        name: 'x',
        version: '1.0.0',
        dependencies: { a: 'workspace:^' },
        peerDependencies: { b: 'npm:b@workspace:*' },
      })
    ).toEqual(['dependencies: a@workspace:^', 'peerDependencies: b@npm:b@workspace:*']);
  });

  it("finds ranges on the set's own packages that are not its exact version", () => {
    const versions = new Map([['@mermaid-js/core', '13.0.0-alpha.2']]);
    expect(
      inexactWorkspaceRanges(
        {
          name: 'mermaid',
          version: '13.0.0-alpha.2',
          dependencies: { '@mermaid-js/core': '13.0.0-alpha.2', other: '^1.0.0' },
        },
        versions
      )
    ).toEqual([]);
    expect(
      inexactWorkspaceRanges(
        {
          name: 'x',
          version: '13.0.0-alpha.2',
          peerDependencies: { '@mermaid-js/core': '^13.0.0-alpha.2' },
        },
        versions
      )
    ).toEqual(['peerDependencies: @mermaid-js/core@^13.0.0-alpha.2 (want exactly 13.0.0-alpha.2)']);
  });

  it('finds exports that point only at src/ and would publish with no target (#174)', () => {
    const manifest = publishManifest({
      name: '@mermaid-js/language-service-monaco',
      version: '13.0.0-alpha.0',
      exports: {
        '.': { 'mermaid-source': './src/index.ts', default: './dist/index.js' },
        './monarch.json': { 'mermaid-source': './grammar/generated/monarch.json' },
        './source-only': './src/index.ts',
      },
    });
    expect(danglingExports(manifest)).toEqual(['./monarch.json', './source-only']);
    expect(danglingExports(publishManifest(mermaid()))).toEqual([]);
  });

  it('drops the workspace-only test subpaths (`./testing`, `./testing/…`) that point only at src/ (#816)', () => {
    const manifest = publishManifest({
      name: '@mermaid-js/diagram-pie',
      version: '13.0.0-alpha.3',
      exports: {
        '.': { 'mermaid-source': './src/index.ts', default: './dist/index.js' },
        './testing': { 'mermaid-source': './src/testing.ts' },
        './testing/layout-invariants': {
          'mermaid-source': './src/testing/layout-invariants.ts',
        },
      },
    });
    expect(manifest.exports).toEqual({ '.': { default: './dist/index.js' } });
    expect(danglingExports(manifest)).toEqual([]);
  });

  it('keeps a test subpath that has a published target, so dropping one is never silent', () => {
    const manifest = publishManifest({
      name: '@mermaid-js/core',
      version: '13.0.0-alpha.3',
      exports: {
        './svg/testing': { 'mermaid-source': './src/svg/testing.ts', default: './dist/x.js' },
        './testing-ish': { 'mermaid-source': './src/testing.ts' },
      },
    });
    expect(manifest.exports).toEqual({
      './svg/testing': { default: './dist/x.js' },
      './testing-ish': {},
    });
    expect(danglingExports(manifest)).toEqual(['./testing-ish']);
  });

  it('keeps a source-only ./testing outside the diagram packages and shared, so it still dangles', () => {
    // language-service publishes `./testing` on purpose (tsconfig.testing.json builds it): a
    // broken one must fail the pack, not vanish.
    const manifest = publishManifest({
      name: '@mermaid-js/language-service',
      version: '13.0.0-alpha.3',
      exports: { './testing': { 'mermaid-source': './src/testing/index.ts' } },
    });
    expect(danglingExports(manifest)).toEqual(['./testing']);
    const shared = publishManifest({
      name: '@mermaid-js/shared',
      version: '13.0.0-alpha.1',
      exports: { './testing/x': { 'mermaid-source': './src/testing/x.ts' } },
    });
    expect(shared.exports).toEqual({});
    for (const name of ['@mermaid-js/plugin-hand-drawn', '@mermaid-js/layout-elk']) {
      const m = publishManifest({
        name,
        version: '13.0.0-beta.5',
        exports: {
          '.': { 'mermaid-source': './src/index.ts', default: './dist/index.js' },
          './testing': { 'mermaid-source': './src/testing.ts' },
        },
      });
      expect(m.exports, name).toEqual({ '.': { default: './dist/index.js' } });
      expect(danglingExports(m), name).toEqual([]);
    }
  });

  it('finds test support in a tarball listing, outside the test subpaths a package publishes (#816)', () => {
    const pie: PackedManifest = {
      name: '@mermaid-js/diagram-pie',
      version: '13.0.0-alpha.3',
      exports: { '.': { types: './dist/index.d.ts', default: './dist/index.js' } },
    };
    expect(
      testSupportEntries(pie, [
        'package.json',
        'README.md',
        'dist/index.js',
        'dist/layout/index.js',
        'dist/layout/metrics.js',
        // what a stale `dist` from before #816 still holds
        'dist/testing.js',
        'dist/testing.d.ts',
        'dist/test-context.js',
        'dist/render/harness.js',
        'dist/layout/invariants.d.ts',
        'dist/layout/fixtures.js',
        'dist/layout/mmd.fixtures.js',
        'dist/v12-specs/adapter.js',
        'dist/layout/swimlane/__tests__/graphs.js',
        'dist/fixtures/basic.js',
        'dist/layout.spec.js',
      ])
    ).toEqual([
      'dist/testing.js',
      'dist/testing.d.ts',
      'dist/test-context.js',
      'dist/render/harness.js',
      'dist/layout/invariants.d.ts',
      'dist/layout/fixtures.js',
      'dist/layout/mmd.fixtures.js',
      'dist/v12-specs/adapter.js',
      'dist/layout/swimlane/__tests__/graphs.js',
      'dist/fixtures/basic.js',
      'dist/layout.spec.js',
    ]);
    // core's `./svg/testing` and language-service's `./testing` are published on purpose.
    const core: PackedManifest = {
      name: '@mermaid-js/core',
      version: '13.0.0-alpha.3',
      exports: { './svg/testing': { default: './dist/svg/testing/index.js' } },
    };
    expect(
      testSupportEntries(core, ['dist/svg/testing/index.js', 'dist/svg/testing/index.d.ts'])
    ).toEqual([]);
  });

  it('finds .map files and sourceMappingURL comments in a tarball listing (mermaid-js/mermaid-v13#1718)', () => {
    const contents: Record<string, string> = {
      'README.md': 'No sourceMappingURL in published bundles.\n',
      'package.json': '{"name":"mermaid"}\n',
      'dist/index.js': 'export const x = 1;\n',
      'dist/index.d.ts': 'export declare const x: number;\n',
      'dist/linked.mjs': 'export const a = 1;\n//# sourceMappingURL=linked.mjs.map\n',
      'dist/inline.cjs':
        'module.exports = 1;\n//# sourceMappingURL=data:application/json;base64,e30=\n',
      'dist/legacy.js': 'export const b = 2;\n//@ sourceMappingURL=legacy.js.map\n',
      'dist/typed.d.ts': 'export type T = string;\n//# sourceMappingURL=typed.d.ts.map\n',
    };
    expect(
      sourceMapEntries(
        [
          'README.md',
          'package.json',
          'dist/index.js',
          'dist/index.d.ts',
          'dist/index.js.map',
          'dist/chunks/diagram-flowchart.mjs.map',
          'dist/linked.mjs',
          'dist/inline.cjs',
          'dist/legacy.js',
          'dist/typed.d.ts',
        ],
        (entry) => contents[entry] ?? ''
      )
    ).toEqual([
      'dist/index.js.map',
      'dist/chunks/diagram-flowchart.mjs.map',
      'dist/linked.mjs (sourceMappingURL)',
      'dist/inline.cjs (sourceMappingURL)',
      'dist/legacy.js (sourceMappingURL)',
      'dist/typed.d.ts (sourceMappingURL)',
    ]);
    expect(
      sourceMapEntries(
        ['README.md', 'package.json', 'dist/index.js', 'dist/index.d.ts'],
        (entry) => contents[entry] ?? ''
      )
    ).toEqual([]);
  });

  it('finds declared exports, main, types and bin targets missing from a tarball', () => {
    const manifest: PackedManifest = {
      name: 'mermaid',
      version: '13.0.0',
      main: './dist/index.js',
      types: './dist/index.d.ts',
      bin: { mermaid: './dist/cli.js' },
      exports: {
        '.': {
          types: './dist/index.d.ts',
          import: { browser: './dist/browser.js', default: './dist/index.js' },
          fallback: ['./dist/index.js', './dist/fallback.js'],
        },
        './fonts/*.json': {
          types: './dist/fonts/font-table.d.ts',
          default: './dist/fonts/*.json',
        },
        './internal/*': null,
        './package.json': './package.json',
      },
    };
    const complete = [
      'package.json',
      'dist/index.js',
      'dist/index.d.ts',
      'dist/browser.js',
      'dist/fallback.js',
      'dist/cli.js',
      'dist/fonts/font-table.d.ts',
      'dist/fonts/sans.json',
    ];
    expect(missingExportTargets(manifest, complete)).toEqual([]);

    // Missing concrete exports target and unmatched wildcard pattern.
    expect(
      missingExportTargets(
        manifest,
        complete.filter((entry) => entry !== 'dist/browser.js' && entry !== 'dist/fonts/sans.json')
      )
    ).toEqual(['dist/browser.js', 'dist/fonts/*.json']);

    // Missing main, types, and string or record bin targets.
    expect(
      missingExportTargets(
        {
          name: '@mermaid-js/cli',
          version: '13.0.0',
          main: 'dist/main.js',
          types: './dist/main.d.ts',
          bin: './dist/bin.js',
        },
        ['package.json']
      )
    ).toEqual(['dist/main.js', 'dist/main.d.ts', 'dist/bin.js']);

    expect(
      missingExportTargets(
        {
          name: '@mermaid-js/multi-wildcard',
          version: '13.0.0',
          exports: { './*/*': './dist/*/*.js' },
        },
        ['package.json', 'dist/a/b.js']
      )
    ).toEqual([]);
    expect(
      missingExportTargets(
        {
          name: '@mermaid-js/multi-wildcard',
          version: '13.0.0',
          exports: { './*/*': './dist/*/*.js' },
        },
        ['package.json', 'dist/flat.js']
      )
    ).toEqual(['dist/*/*.js']);
  });

  it('publishes only release versions, so a prerelease is never tagged latest', () => {
    expect(() => assertReleaseVersion({ name: 'mermaid', version: '13.0.0' })).not.toThrow();
    expect(() => assertReleaseVersion({ name: 'mermaid', version: '13.2.10' })).not.toThrow();
    for (const version of ['13.0.0-beta.5', '13.0.0-alpha.4', '13.0.0-rc.1', '11.16.0-b.4', '13.0'])
      expect(() => assertReleaseVersion({ name: 'mermaid', version }), version).toThrow(
        /not a release version/
      );
  });
});
