/**
 * Unit tests of the platform e2e harness (e2e/platform/harness): the fixture plugins'
 * manifests, which packages a pack brings along, and the package.json an install uses. The
 * pack, install and browser render themselves run in e2e/platform/pack-smoke.spec.ts.
 */
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readManifest } from '../../packages/core/src/index.ts';
import { diagramPackages } from '../../tools/workspace/diagrams.ts';
import {
  FIXTURE_DIAGRAM,
  appEnv,
  assertLoadedOnly,
  chunkParts,
  FIXTURE_EXTENSION,
  installManifest,
  packageSources,
  partOf,
  packClosure,
  pnpmWorkspaceConfig,
} from '../platform/harness/index.ts';
import type { PackedPackage } from '../platform/harness/index.ts';
import { buildWorkspace, packageBuildStamps, REPO_ROOT } from '../platform/harness/pack.ts';
import type { PackageSource } from '../platform/harness/pack.ts';

const names = (list: readonly { name: string }[]): string[] => list.map((p) => p.name);

describe('fixture plugins', () => {
  it('has a third-party diagram with a valid manifest: detector and entry', () => {
    const { manifest } = packageSources().get(FIXTURE_DIAGRAM)!;
    expect(readManifest(manifest.mermaid)).toEqual({
      plugin: 'diagram',
      id: 'fixturebox',
      formats: ['svg'],
      detector: './detector.js',
      entry: './entry.js',
      export: 'fixturebox',
    });
  });

  it('exports a lazy descriptor whose loader resolves to the plugin entry (D586)', async () => {
    const { dir } = packageSources().get(FIXTURE_DIAGRAM)!;
    const { default: box } = (await import(join(dir, 'index.js'))) as {
      default: {
        id: string;
        detector: (text: string) => boolean;
        loader: () => Promise<{ default: { id: string; parse: unknown; render: unknown } }>;
      };
    };
    expect(box.id).toBe('fixturebox');
    expect(box.detector('fixturebox hi')).toBe(true);
    const entry = await box.loader();
    expect(entry.default.id).toBe('fixturebox');
    expect(typeof entry.default.parse).toBe('function');
    expect(typeof entry.default.render).toBe('function');
  });

  it('has an extension with a valid manifest', () => {
    const { manifest } = packageSources().get(FIXTURE_EXTENSION)!;
    expect(readManifest(manifest.mermaid)).toEqual({
      plugin: 'extension',
      id: 'fixture-mark',
      entry: './index.js',
      export: 'fixtureMark',
    });
  });

  it('ships the files its manifest names, and the detector matches its keyword', async () => {
    const { dir, manifest } = packageSources().get(FIXTURE_DIAGRAM)!;
    expect(manifest.files).toEqual(['index.js', 'detector.js', 'entry.js']);
    const { detector } = (await import(join(dir, 'detector.js'))) as {
      detector: (text: string) => boolean;
    };
    expect(detector('fixturebox hello')).toBe(true);
    expect(detector('flowchart LR')).toBe(false);
  });
});

describe('packClosure', () => {
  it('brings every workspace package `mermaid` depends on, each before its dependents', () => {
    const list = names(packClosure(['mermaid']));
    // Every published diagram package (found from its manifest, so a new port joins unchanged).
    const diagrams = diagramPackages()
      .filter((p) => !p.private)
      .map((p) => p.name);
    expect(diagrams.length).toBeGreaterThan(20);
    expect([...list].sort()).toEqual(
      [
        '@mermaid-js/core',
        '@mermaid-js/mermaid-base',
        '@mermaid-js/shared',
        ...diagrams,
        'mermaid',
      ].sort()
    );
    expect(list[0]).toBe('@mermaid-js/core');
    expect(list.at(-1)).toBe('mermaid');
  });

  it('packs only core and mermaid-base for @mermaid-js/mermaid-base', () => {
    expect(names(packClosure(['@mermaid-js/mermaid-base']))).toEqual([
      '@mermaid-js/core',
      '@mermaid-js/mermaid-base',
    ]);
  });

  it('packs mermaid, all five plugins and all three layout engines for @mermaid-js/mermaid-max', () => {
    const list = names(packClosure(['@mermaid-js/mermaid-max']));
    expect(list).toEqual(
      expect.arrayContaining([
        '@mermaid-js/core',
        '@mermaid-js/mermaid-base',
        'mermaid',
        '@mermaid-js/plugin-hand-drawn',
        '@mermaid-js/plugin-html-labels',
        '@mermaid-js/plugin-icons',
        '@mermaid-js/plugin-interactions',
        '@mermaid-js/plugin-math',
        '@mermaid-js/layout-elk',
        '@mermaid-js/layout-grid',
        '@mermaid-js/layout-tidy-tree',
        '@mermaid-js/mermaid-max',
      ])
    );
    expect(list.at(-1)).toBe('@mermaid-js/mermaid-max');
  });

  it('follows peer dependencies and leaves out devDependencies', () => {
    // plugin-interactions has `mermaid` as a devDependency only.
    expect(names(packClosure(['@mermaid-js/plugin-interactions']))).toEqual([
      '@mermaid-js/core',
      '@mermaid-js/plugin-interactions',
    ]);
  });

  it('packs fixtures, which depend on nothing', () => {
    expect(names(packClosure([FIXTURE_DIAGRAM, FIXTURE_EXTENSION]))).toEqual([
      FIXTURE_DIAGRAM,
      FIXTURE_EXTENSION,
    ]);
  });

  it('refuses a package it cannot pack', () => {
    expect(() => packClosure(['@mermaid-js/dev'])).toThrow(/Not a packable package/);
  });
});

describe('installManifest', () => {
  const packed: PackedPackage[] = [
    { name: '@mermaid-js/core', version: '1.0.0', tarball: '/t/core.tgz', hash: 'a' },
    { name: 'mermaid', version: '1.0.0', tarball: '/t/mermaid.tgz', hash: 'b' },
  ];
  const app = {
    name: 'app',
    version: '0.0.0',
    dependencies: { mermaid: '13.0.0-alpha.0', other: '^1.0.0' },
  };

  it('points listed packages at their tarballs and the rest through npm overrides', () => {
    const m = installManifest(app, packed, 'npm');
    expect(m.dependencies).toEqual({ mermaid: 'file:/t/mermaid.tgz', other: '^1.0.0' });
    expect(m.overrides).toEqual({ '@mermaid-js/core': 'file:/t/core.tgz', mermaid: '$mermaid' });
  });

  it('leaves pnpm overrides out of package.json (pnpm reads pnpm-workspace.yaml)', () => {
    const m = installManifest(app, packed, 'pnpm');
    expect(m.dependencies).toEqual({ mermaid: 'file:/t/mermaid.tgz', other: '^1.0.0' });
    expect(m.overrides).toBeUndefined();
  });

  it('writes pnpm overrides and lets esbuild run its install script (pnpm 11+ fail otherwise)', () => {
    const local = packed.map((p) => ({ ...p, tarball: `./tarballs/${p.name}.tgz` }));
    const config = pnpmWorkspaceConfig({ overrides: { x: '1.0.0' } }, local);
    expect(config.overrides).toEqual({
      x: '1.0.0',
      '@mermaid-js/core': 'file:./tarballs/@mermaid-js/core.tgz',
      mermaid: 'file:./tarballs/mermaid.tgz',
    });
    expect(config.allowBuilds).toEqual({ esbuild: true });
  });
});

describe('appEnv', () => {
  it('runs the monorepo esbuild without the pnpm shim and its NODE_PATH', () => {
    const env = appEnv();
    expect(env.NODE_PATH).toBeUndefined();
    const out = execFileSync('sh', ['-c', 'command -v esbuild; echo "NODE_PATH=$NODE_PATH"'], {
      env,
      encoding: 'utf8',
    });
    const [path] = out.trim().split('\n');
    // The first esbuild is the real executable (a symlink to it), not the shell shim.
    expect(path).not.toContain(join('node_modules', '.bin'));
    expect(readFileSync(path, 'latin1')).not.toContain('export NODE_PATH');
    expect(out).toContain('NODE_PATH=\n');
  });

  describe('with a stale esbuild link in the cache', () => {
    const realEsbuild = realpathSync(join(REPO_ROOT, 'node_modules', 'esbuild', 'bin', 'esbuild'));
    const saved = process.env.MERMAID_PLATFORM_CACHE;
    let cache: string;
    beforeEach(() => {
      cache = mkdtempSync(join(tmpdir(), 'mermaid-platform-cache-'));
      process.env.MERMAID_PLATFORM_CACHE = cache;
    });
    afterEach(() => {
      if (saved === undefined) delete process.env.MERMAID_PLATFORM_CACHE;
      else process.env.MERMAID_PLATFORM_CACHE = saved;
      rmSync(cache, { recursive: true, force: true });
    });

    const firstEsbuild = (): string =>
      execFileSync('sh', ['-c', 'command -v esbuild'], { env: appEnv(), encoding: 'utf8' }).trim();
    /** Points this checkout's cached link at `target`, as another run may have left it. */
    const replaceLink = (target: string): void => {
      const link = join(appEnv().PATH!.split(delimiter)[0], 'esbuild');
      expect(realpathSync(link)).toBe(realEsbuild);
      unlinkSync(link);
      symlinkSync(target, link);
    };

    it('replaces a dangling link (its worktree was deleted)', () => {
      replaceLink(join(cache, 'deleted-worktree', 'node_modules', 'esbuild', 'bin', 'esbuild'));
      const path = firstEsbuild();
      expect(path.startsWith(cache)).toBe(true);
      expect(readlinkSync(path)).toBe(realEsbuild);
    });

    it('replaces a link to some other esbuild', () => {
      replaceLink(realpathSync(process.execPath));
      expect(readlinkSync(firstEsbuild())).toBe(realEsbuild);
    });
  });
});

describe('chunk parts (bundle spec)', () => {
  it('maps the source paths of each bundler and package manager to a part', () => {
    const pnpm = 'node_modules/.pnpm/@mermaid-js+diagram-class@file+tarballs+x.tgz/node_modules';
    expect(
      [
        '../../node_modules/mermaid/dist/index.js',
        '../../node_modules/mermaid/dist/ascii.js',
        `webpack://app/./${pnpm}/@mermaid-js/diagram-class/dist/index.js`,
        `../${pnpm}/@mermaid-js/core/dist/ascii/draw.js`,
        '../node_modules/@mermaid-js/diagram-er/dist/ascii.js',
        '../node_modules/@mermaid-js/diagram-state/dist/language.js',
        '../node_modules/@mermaid-js/language-service/dist/index.js',
        '../node_modules/@mermaid-js/diagram-flowchart/dist/testing.js',
        '../node_modules/@mermaid-js/core/dist/layout/index.js',
        '../node_modules/@mermaid-js/mermaid-base/dist/index.js',
        '../node_modules/@mermaid-js/mermaid-max/dist/index.js',
        '../node_modules/@mermaid-js/plugin-hand-drawn/dist/index.js',
        '../node_modules/@mermaid-js/layout-grid/dist/engine.js',
        '../node_modules/d3/src/index.js',
        'webpack://app/webpack/runtime/load script',
        '\0vite/preload-helper.js',
        '../../src/flowchart.js',
      ].map(partOf)
    ).toEqual([
      'core',
      'ascii',
      'diagram:class',
      'ascii',
      'ascii',
      'language',
      'language',
      'testing',
      'core',
      'core',
      'core',
      'package:@mermaid-js/plugin-hand-drawn',
      'package:@mermaid-js/layout-grid',
      'package:d3',
      'app',
      'app',
      'app',
    ]);
  });
});

describe('assertLoadedOnly and @mermaid-js/shared (D559)', () => {
  let dist: string;
  /** Writes `name` into `dist` as a built file whose source map lists `sources`. */
  const chunk = (name: string, sources: readonly string[]): string => {
    writeFileSync(join(dist, name), `export {};\n//# sourceMappingURL=${name}.map\n`);
    writeFileSync(join(dist, `${name}.map`), JSON.stringify({ version: 3, sources }));
    return `/${name}`;
  };
  const shared = (file: string) => `../node_modules/@mermaid-js/shared/${file}`;
  const flowchart = '../node_modules/@mermaid-js/diagram-flowchart/dist/index.js';

  beforeEach(() => {
    dist = mkdtempSync(join(tmpdir(), 'loaded-only-'));
  });
  afterEach(() => rmSync(dist, { recursive: true, force: true }));

  it("allows the shared modules an allowed diagram imports, built or as the CDN's sources", () => {
    const paths = [
      chunk('a.js', [flowchart, shared('dist/parser/flow-lexer.js')]),
      chunk('b.js', [shared('dist/shapes/basic.js'), shared('dist/layout/graph.js')]),
      chunk('c.js', ['node_modules/@mermaid-js/shared/src/parser/state-lexer.ts']),
    ];
    expect(() => assertLoadedOnly(dist, paths, { diagrams: ['flowchart'] })).not.toThrow();
  });

  it.each(['\0rolldown/runtime.js', '\0vite/preload-helper.js'])(
    'identifies an unmapped bundler helper %s from the complete chunk module list',
    (id) => {
      const file = 'runtime.js';
      writeFileSync(join(dist, file), 'const runtime = {}; export { runtime };');
      const parts = () => chunkParts(dist, '/' + file);
      expect(parts).toThrow('has no source map');
      const modules = join(dist, file + '.modules.json');
      writeFileSync(modules, '[]');
      expect(parts).toThrow('has no source map');
      writeFileSync(modules, JSON.stringify([id]));
      expect(parts()).toEqual(new Set(['app']));
      writeFileSync(modules, JSON.stringify([id, flowchart]));
      expect(parts).toThrow('has no source map');
    }
  );

  it('refuses shared code when no diagram is allowed', () => {
    const paths = [chunk('a.js', [shared('dist/svg/document.js')])];
    expect(() => assertLoadedOnly(dist, paths, { diagrams: [] })).toThrow(
      'Loaded parts that should not load: shared:svg/document'
    );
  });

  it('refuses a shared module that only another diagram imports', () => {
    // parser/v12-text is class's, not flowchart's.
    const paths = [chunk('a.js', [flowchart, shared('dist/parser/v12-text.js')])];
    expect(() => assertLoadedOnly(dist, paths, { diagrams: ['flowchart'] })).toThrow(
      'Loaded parts that should not load: shared:parser/v12-text'
    );
    expect(() => assertLoadedOnly(dist, paths, { diagrams: ['flowchart', 'class'] })).not.toThrow();
  });

  it("keeps shared's text drawing out, as any `ascii` part", () => {
    const paths = [chunk('a.js', [flowchart, shared('dist/ascii/index.js')])];
    expect(() => assertLoadedOnly(dist, paths, { diagrams: ['flowchart'] })).toThrow(
      'Loaded parts that should not load: ascii'
    );
  });
});

describe('buildWorkspace per-package caching', () => {
  const saved = process.env.MERMAID_PLATFORM_CACHE;
  let root: string;
  let cache: string;

  const makePkg = (
    name: string,
    code: string,
    deps: Record<string, string> = {}
  ): PackageSource => {
    const dir = join(root, name.replace(/^@[^/]+\//, ''));
    mkdirSync(join(dir, 'src'), { recursive: true });
    const manifest = { name, version: '1.0.0', dependencies: deps };
    writeFileSync(join(dir, 'package.json'), JSON.stringify(manifest));
    writeFileSync(join(dir, 'src', 'index.ts'), code);
    return { name, dir, manifest, workspace: true };
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'pack-build-src-'));
    cache = mkdtempSync(join(tmpdir(), 'pack-build-cache-'));
    process.env.MERMAID_PLATFORM_CACHE = cache;
  });

  afterEach(() => {
    if (saved === undefined) delete process.env.MERMAID_PLATFORM_CACHE;
    else process.env.MERMAID_PLATFORM_CACHE = saved;
    rmSync(root, { recursive: true, force: true });
    rmSync(cache, { recursive: true, force: true });
  });

  const createBuildRecorder = (): {
    built: string[][];
    fakeBuild: (pkgs: readonly PackageSource[]) => void;
  } => {
    const built: string[][] = [];
    const fakeBuild = (pkgs: readonly PackageSource[]): void => {
      built.push(pkgs.map((p) => p.name));
      for (const pkg of pkgs) {
        mkdirSync(join(pkg.dir, 'dist'), { recursive: true });
        writeFileSync(join(pkg.dir, 'dist', 'index.js'), 'export {};\n');
      }
    };
    return { built, fakeBuild };
  };

  it('skips already-built packages when a superset closure is requested', () => {
    const core = makePkg('@mermaid-js/core', 'export const a = 1;\n');
    const pie = makePkg('@mermaid-js/diagram-pie', 'export const b = 2;\n', {
      '@mermaid-js/core': 'workspace:*',
    });
    const plugin = makePkg('@mermaid-js/plugin-extra', 'export const c = 3;\n', {
      '@mermaid-js/core': 'workspace:*',
    });
    const { built, fakeBuild } = createBuildRecorder();

    buildWorkspace([core, pie], fakeBuild);
    buildWorkspace([core, pie, plugin], fakeBuild);
    buildWorkspace([core, pie, plugin], fakeBuild);

    expect(built).toEqual([
      ['@mermaid-js/core', '@mermaid-js/diagram-pie'],
      ['@mermaid-js/plugin-extra'],
    ]);
  });

  it('rebuilds a package and its dependents when upstream sources change or dist is missing', () => {
    const core = makePkg('@mermaid-js/core', 'export const a = 1;\n');
    const pie = makePkg('@mermaid-js/diagram-pie', 'export const b = 2;\n', {
      '@mermaid-js/core': 'workspace:*',
    });
    const { built, fakeBuild } = createBuildRecorder();

    const stampsBefore = packageBuildStamps([core, pie], root);
    buildWorkspace([core, pie], fakeBuild);

    // Deleting `dist` rebuilds only the missing package.
    rmSync(join(pie.dir, 'dist'), { recursive: true, force: true });
    buildWorkspace([core, pie], fakeBuild);

    // Editing upstream `core` invalidates both `core` and dependent `pie`.
    writeFileSync(join(core.dir, 'src', 'index.ts'), 'export const a = 2;\n');
    const stampsAfter = packageBuildStamps([core, pie], root);
    expect(stampsAfter.get('@mermaid-js/core')).not.toBe(stampsBefore.get('@mermaid-js/core'));
    expect(stampsAfter.get('@mermaid-js/diagram-pie')).not.toBe(
      stampsBefore.get('@mermaid-js/diagram-pie')
    );
    buildWorkspace([core, pie], fakeBuild);

    expect(built).toEqual([
      ['@mermaid-js/core', '@mermaid-js/diagram-pie'],
      ['@mermaid-js/diagram-pie'],
      ['@mermaid-js/core', '@mermaid-js/diagram-pie'],
    ]);
  });

  it('rebuilds when sources are edited and reverted back to a previously built version', () => {
    const srcA = 'export const a = 1;\n';
    const srcB = 'export const a = 2;\n';
    const core = makePkg('@mermaid-js/core', srcA);
    const pie = makePkg('@mermaid-js/diagram-pie', 'export const b = 1;\n', {
      '@mermaid-js/core': 'workspace:*',
    });
    const { built, fakeBuild } = createBuildRecorder();

    // Build core at A, edit to B and build, then revert to A and request [core, pie].
    buildWorkspace([core], fakeBuild);
    writeFileSync(join(core.dir, 'src', 'index.ts'), srcB);
    buildWorkspace([core], fakeBuild);
    writeFileSync(join(core.dir, 'src', 'index.ts'), srcA);
    buildWorkspace([core, pie], fakeBuild);

    expect(built).toEqual([
      ['@mermaid-js/core'],
      ['@mermaid-js/core'],
      ['@mermaid-js/core', '@mermaid-js/diagram-pie'],
    ]);
  });
});
