import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ROOT } from './diagrams.ts';
import {
  buildLanes,
  computePriorities,
  defaultBuildCacheDir,
  discoverBuildablePackages,
  runBuild,
} from './build.ts';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('workspace build discovery & DAG', () => {
  it('discovers all 58 buildable packages under packages/** with accurate DAG and priorities', () => {
    const pkgs = discoverBuildablePackages(ROOT);
    expect(pkgs.length).toBe(58);
    expect(pkgs.some((p) => p.dir === 'packages/mermaid-max')).toBe(true);
    expect(pkgs.some((p) => p.dir === 'packages/language-service/examples/codemirror')).toBe(true);
    expect(pkgs.some((p) => p.dir === 'packages/language-service/examples/monaco')).toBe(true);
    expect(pkgs.some((p) => p.dir === 'packages/language-server/examples/vscode')).toBe(true);
    expect(pkgs.some((p) => p.dir.startsWith('tools/'))).toBe(false);

    const core = pkgs.find((p) => p.dir === 'packages/core')!;
    const mermaid = pkgs.find((p) => p.dir === 'packages/mermaid')!;
    const bowtie = pkgs.find((p) => p.dir === 'packages/diagram-bowtie')!;
    expect(bowtie.deps).toContain('packages/core');
    expect(mermaid.deps).toContain('packages/diagram-bowtie');
    expect(core.deps).toEqual([]);
    expect(mermaid.deps).toContain('packages/core');
    expect(mermaid.deps).toContain('packages/shared');
    expect(mermaid.bundlesSources).toBe(true);

    const priorities = computePriorities(pkgs, {});
    expect(priorities.get('packages/core')!).toBeGreaterThan(
      priorities.get('packages/diagram-info')!
    );
  });

  it('rejects circular workspace build dependencies', () => {
    const root = makeTempDir('mermaid-cycle-');
    writeFileSync(join(root, 'pnpm-workspace.yaml'), "packages:\n  - 'packages/*'\n");
    mkdirSync(join(root, 'packages/a'), { recursive: true });
    mkdirSync(join(root, 'packages/b'), { recursive: true });
    writeFileSync(
      join(root, 'packages/a/package.json'),
      JSON.stringify({
        name: 'a',
        scripts: { build: 'echo a' },
        dependencies: { b: 'workspace:*' },
      })
    );
    writeFileSync(
      join(root, 'packages/b/package.json'),
      JSON.stringify({
        name: 'b',
        scripts: { build: 'echo b' },
        dependencies: { a: 'workspace:*' },
      })
    );
    expect(() => discoverBuildablePackages(root)).toThrow(/Circular workspace build dependency/);
  });

  it('respects MERMAID_BUILD_LANES and MERMAID_BUILD_CACHE_DIR', () => {
    expect(buildLanes({}, 8)).toBe(8);
    expect(buildLanes({ MERMAID_BUILD_LANES: '3' }, 8)).toBe(3);
    expect(defaultBuildCacheDir('/repo', {})).toBe('/repo/node_modules/.cache/build');
    expect(defaultBuildCacheDir('/repo', { MERMAID_BUILD_CACHE_DIR: '/tmp/bld' })).toBe('/tmp/bld');
  });
});

describe('incremental topological build soundness', () => {
  it('builds in topological order, caches soundly outside dist/, invalidates on dep or dist changes, and skips downstream on failure', async () => {
    const root = makeTempDir('mermaid-bld-');
    const cacheDir = join(root, 'cache');

    writeFileSync(join(root, 'pnpm-workspace.yaml'), "packages:\n  - 'packages/*'\n");
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'root', private: true }));
    writeFileSync(
      join(root, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          target: 'ES2022',
          module: 'nodenext',
          moduleResolution: 'nodenext',
          strict: true,
          skipLibCheck: true,
        },
      })
    );

    const libDir = join(root, 'packages/lib');
    const appDir = join(root, 'packages/app');
    mkdirSync(join(libDir, 'src'), { recursive: true });
    mkdirSync(join(appDir, 'src'), { recursive: true });

    const buildTsconfig = {
      extends: '../../tsconfig.json',
      compilerOptions: { noEmit: false, declaration: true, outDir: 'dist', rootDir: 'src' },
      include: ['src'],
    };

    writeFileSync(
      join(libDir, 'package.json'),
      JSON.stringify({
        name: '@test/lib',
        type: 'module',
        scripts: { build: 'tsc -p tsconfig.build.json' },
      })
    );
    writeFileSync(join(libDir, 'tsconfig.build.json'), JSON.stringify(buildTsconfig));
    writeFileSync(join(libDir, 'src/index.ts'), 'export const answer = (): number => 7;\n');

    writeFileSync(
      join(appDir, 'package.json'),
      JSON.stringify({
        name: '@test/app',
        type: 'module',
        dependencies: { '@test/lib': 'workspace:*' },
        scripts: { build: 'tsc -p tsconfig.build.json' },
      })
    );
    writeFileSync(join(appDir, 'tsconfig.build.json'), JSON.stringify(buildTsconfig));
    writeFileSync(
      join(appDir, 'src/index.ts'),
      "import { answer } from '../../lib/dist/index.js';\nexport const doubled = (): number => answer() * 2;\n"
    );

    // 1. Cold build compiles lib before app and writes cache outside dist/.
    const cold = await runBuild({ root, cacheDir, lanes: 2 });
    expect(cold.ok).toBe(true);
    expect(cold.built).toBe(2);
    expect(cold.cached).toBe(0);
    expect(existsSync(join(libDir, 'dist/index.js'))).toBe(true);
    expect(existsSync(join(appDir, 'dist/index.d.ts'))).toBe(true);
    expect(existsSync(join(libDir, 'dist/.cache'))).toBe(false);

    // 2. Warm build hits cache for both packages.
    const warm = await runBuild({ root, cacheDir, lanes: 2 });
    expect(warm.ok).toBe(true);
    expect(warm.built).toBe(0);
    expect(warm.cached).toBe(2);

    // 3. Deleting a file in dist/ forces that package to rebuild.
    rmSync(join(appDir, 'dist/index.js'));
    const repaired = await runBuild({ root, cacheDir, lanes: 2 });
    expect(repaired.ok).toBe(true);
    expect(repaired.built).toBe(1);
    expect(repaired.cached).toBe(1);
    expect(existsSync(join(appDir, 'dist/index.js'))).toBe(true);

    // 4. Editing lib rebuilds lib and cascades to app.
    writeFileSync(join(libDir, 'src/index.ts'), 'export const answer = (): number => 9;\n');
    const cascaded = await runBuild({ root, cacheDir, lanes: 2 });
    expect(cascaded.ok).toBe(true);
    expect(cascaded.built).toBe(2);
    expect(cascaded.cached).toBe(0);
    expect(readFileSync(join(libDir, 'dist/index.js'), 'utf8')).toContain('9');

    // 5. Force bypasses cache for all packages.
    const forced = await runBuild({ root, cacheDir, lanes: 2, force: true });
    expect(forced.ok).toBe(true);
    expect(forced.built).toBe(2);
    expect(forced.cached).toBe(0);

    // 6. Upstream failure skips downstream dependents cleanly.
    writeFileSync(join(libDir, 'src/index.ts'), 'export const answer: number = "bad";\n');
    const failed = await runBuild({ root, cacheDir, lanes: 2 });
    expect(failed.ok).toBe(false);
    expect(failed.failed).toBe(1);
    expect(failed.skipped).toBe(1);
  }, 30_000);
});
