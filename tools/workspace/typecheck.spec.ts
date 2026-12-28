import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ROOT } from './diagrams.ts';
import {
  defaultTypecheckCacheDir,
  discoverTypecheckSteps,
  discoverWorkspacePackages,
  orderTypecheckSteps,
  runTypecheck,
  typecheckLanes,
  type TypecheckStep,
} from './typecheck.ts';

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

describe('workspace typecheck discovery & config', () => {
  it('discovers all 66 typechecked workspace packages and 73 total tsc steps', () => {
    const pkgs = discoverWorkspacePackages(ROOT);
    expect(pkgs).toHaveLength(66);
    expect(pkgs.some((p) => p.dir === 'packages/diagram-bowtie')).toBe(true);
    expect(pkgs.some((p) => p.dir === 'packages/docs')).toBe(false);
    expect(pkgs.some((p) => p.dir === 'packages/mermaid-max')).toBe(true);
    expect(pkgs.some((p) => p.dir === 'packages/language-service/examples/codemirror')).toBe(true);
    expect(pkgs.some((p) => p.dir === 'packages/language-server/examples/vscode')).toBe(true);

    const steps = discoverTypecheckSteps(ROOT);
    expect(steps.length).toBe(73);
    expect(steps.every((s) => s.kind === 'tsc')).toBe(true);
    expect(steps.filter((s) => s.cwd === 'packages/diagram-bowtie')).toHaveLength(1);

    const buildInfos = steps.map((s) => (s.kind === 'tsc' ? s.buildInfo : s.label));
    expect(new Set(buildInfos).size).toBe(73);
    for (const name of buildInfos) {
      expect(name).not.toContain('/');
      expect(name).not.toContain('..');
    }
  });

  it('bounds default lanes at 12 and respects MERMAID_TYPECHECK_LANES', () => {
    expect(typecheckLanes({}, 4)).toBe(4);
    expect(typecheckLanes({}, 16)).toBe(12);
    expect(typecheckLanes({ MERMAID_TYPECHECK_LANES: '6' }, 16)).toBe(6);
    expect(typecheckLanes({ MERMAID_TYPECHECK_LANES: 'invalid' }, 8)).toBe(8);
  });

  it('resolves default cache dir and respects MERMAID_TYPECHECK_CACHE_DIR', () => {
    expect(defaultTypecheckCacheDir('/repo', {})).toBe('/repo/node_modules/.cache/tsc');
    expect(defaultTypecheckCacheDir('/repo', { MERMAID_TYPECHECK_CACHE_DIR: '/tmp/tsc' })).toBe(
      '/tmp/tsc'
    );
  });

  it('orders steps longest-first using cached timings', () => {
    const steps: TypecheckStep[] = [
      { kind: 'tsc', cwd: 'packages/a', project: 'tsconfig.json', buildInfo: 'a', label: 'a' },
      { kind: 'tsc', cwd: 'packages/b', project: 'tsconfig.json', buildInfo: 'b', label: 'b' },
      { kind: 'tsc', cwd: 'packages/c', project: 'tsconfig.json', buildInfo: 'c', label: 'c' },
    ];
    const ordered = orderTypecheckSteps(steps, ROOT, { a: 100, b: 900, c: 400 });
    expect(ordered.map((s) => s.label)).toEqual(['b', 'c', 'a']);
  });
});

describe('incremental pooled typecheck soundness', () => {
  it('writes only .tsbuildinfo, catches cross-project errors on incremental runs, and runs fallback commands', async () => {
    const root = makeTempDir('mermaid-tc-');
    const cacheDir = join(root, 'cache');

    writeFileSync(join(root, 'pnpm-workspace.yaml'), "packages:\n  - 'packages/*'\n");
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'root', private: true }));

    const baseTsconfig = {
      compilerOptions: {
        target: 'ES2022',
        module: 'nodenext',
        moduleResolution: 'nodenext',
        strict: true,
        noEmit: false,
        declaration: true,
        allowImportingTsExtensions: true,
        skipLibCheck: true,
      },
    };

    const libDir = join(root, 'packages/lib');
    const appDir = join(root, 'packages/app');
    mkdirSync(join(libDir, 'src'), { recursive: true });
    mkdirSync(join(appDir, 'src'), { recursive: true });

    writeFileSync(
      join(libDir, 'package.json'),
      JSON.stringify({ name: '@test/lib', scripts: { typecheck: 'tsc -p tsconfig.json' } })
    );
    writeFileSync(
      join(libDir, 'tsconfig.json'),
      JSON.stringify({ ...baseTsconfig, include: ['src'] })
    );
    writeFileSync(join(libDir, 'src/index.ts'), 'export const value = (): number => 42;\n');

    writeFileSync(
      join(appDir, 'package.json'),
      JSON.stringify({
        name: '@test/app',
        scripts: { typecheck: 'tsc -p tsconfig.json && node -e "process.exit(0)"' },
      })
    );
    writeFileSync(
      join(appDir, 'tsconfig.json'),
      JSON.stringify({ ...baseTsconfig, include: ['src'] })
    );
    writeFileSync(
      join(appDir, 'src/index.ts'),
      "import { value } from '../../lib/src/index.ts';\nexport const doubled: number = value() * 2;\n"
    );

    // 1. Cold run passes, writes .tsbuildinfo, emits ZERO .js/.d.ts into packages/.
    const cold = await runTypecheck({ root, cacheDir, lanes: 2, rootProjects: [] });
    expect(cold.ok).toBe(true);
    expect(cold.total).toBe(3);
    expect(readdirSync(cacheDir).filter((f) => f.endsWith('.tsbuildinfo')).length).toBe(2);
    expect(readdirSync(join(libDir, 'src'))).toEqual(['index.ts']);
    expect(readdirSync(join(appDir, 'src'))).toEqual(['index.ts']);
    expect(existsSync(join(libDir, 'dist'))).toBe(false);

    // 2. Warm run passes.
    const warm = await runTypecheck({ root, cacheDir, lanes: 2, rootProjects: [] });
    expect(warm.ok).toBe(true);

    // 3. Breaking change in imported file is caught incrementally in app.
    writeFileSync(join(libDir, 'src/index.ts'), "export const value = (): string => 'oops';\n");
    const broken = await runTypecheck({ root, cacheDir, lanes: 2, rootProjects: [] });
    expect(broken.ok).toBe(false);
    const appFailure = broken.results.find((r) => r.step.cwd === 'packages/app' && !r.ok);
    expect(appFailure?.output).toContain('TS2362');

    // 4. Warm re-run still reports the cached error.
    const stillBroken = await runTypecheck({ root, cacheDir, lanes: 2, rootProjects: [] });
    expect(stillBroken.ok).toBe(false);

    // 5. Reverting fixes it cleanly.
    writeFileSync(join(libDir, 'src/index.ts'), 'export const value = (): number => 42;\n');
    const fixed = await runTypecheck({ root, cacheDir, lanes: 2, rootProjects: [] });
    expect(fixed.ok).toBe(true);
  }, 30_000);
});
