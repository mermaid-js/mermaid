import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { diagramPackages } from '../../workspace/diagrams.ts';
import { danglingExports } from './manifest.ts';
import type { PackedManifest } from './manifest.ts';
import { REGISTRIES, findUnpublished, packAll, publishAll, publishWaves } from './publish.ts';
import type { Exec, PackedTarball } from './publish.ts';

const root = join(import.meta.dirname, '..', '..', '..');
const manifestOf = (tarball: string) =>
  JSON.parse(
    execFileSync('tar', ['-xzOf', tarball, 'package/package.json'], { encoding: 'utf8' })
  ) as PackedManifest;

describe('packAll (this workspace)', () => {
  it('packs the published packages, dependencies first, with private-registry manifests', async () => {
    const outDir = mkdtempSync(join(tmpdir(), 'release-pack-'));
    // The workspace is not versioned to a beta until `changeset version` runs in CI.
    const packed = await packAll(root, { target: 'private', outDir, requirePrerelease: false });
    const names = packed.map((p) => p.name);
    // Every published diagram package, found from its manifest (so a new port joins unchanged),
    // under its private-registry name, in name order.
    const diagrams = diagramPackages(root)
      .filter((p) => !p.private)
      .map((p) => p.name.replace(/^@mermaid-js\//, '@mermaid-chart/'))
      .sort();
    expect(diagrams.length).toBeGreaterThan(20);
    expect(names).toEqual([
      '@mermaid-chart/core',
      '@mermaid-chart/shared',
      ...diagrams,
      '@mermaid-chart/examples',
      '@mermaid-chart/language-service',
      // A dependency of the language server: before it.
      '@mermaid-chart/plugin-autoload',
      '@mermaid-chart/language-server',
      '@mermaid-chart/language-service-codemirror',
      '@mermaid-chart/language-service-monaco',
      '@mermaid-chart/layout-elk',
      '@mermaid-chart/layout-grid',
      '@mermaid-chart/layout-tidy-tree',
      '@mermaid-chart/mermaid-base',
      '@mermaid-chart/plugin-hand-drawn',
      '@mermaid-chart/plugin-html-labels',
      '@mermaid-chart/plugin-icons',
      '@mermaid-chart/plugin-interactions',
      '@mermaid-chart/plugin-math',
      // `mermaid` sorts after every `@mermaid-js/` dependency; `mermaid-max` depends on `mermaid`
      // and the eight plugin/layout packages, so it comes last.
      '@mermaid-chart/mermaid',
      '@mermaid-chart/mermaid-max',
    ]);
    const mermaid = manifestOf(packed.find((p) => p.name === '@mermaid-chart/mermaid')!.tarball);
    expect(mermaid.name).toBe('@mermaid-chart/mermaid');
    // Exact: a pinned beta must not float its own packages to a newer beta.
    expect(mermaid.dependencies?.['@mermaid-js/core']).toBe(
      `npm:@mermaid-chart/core@${packed[0]!.version}`
    );
    const files = execFileSync('tar', ['-tzf', packed[4]!.tarball], { encoding: 'utf8' });
    expect(files.split('\n')).toContain('package/LICENSE');
    expect(JSON.stringify(mermaid)).not.toContain('workspace:');
    expect(JSON.stringify(mermaid)).not.toContain('mermaid-source');
    for (const p of packed) expect(danglingExports(manifestOf(p.tarball)), p.name).toEqual([]);
  }, 60_000);

  it('refuses to pack a version that is not a beta prerelease', async () => {
    const fake = mkdtempSync(join(tmpdir(), 'release-root-'));
    mkdirSync(join(fake, 'packages', 'x'), { recursive: true });
    writeFileSync(
      join(fake, 'packages', 'x', 'package.json'),
      JSON.stringify({ name: 'x', version: '1.0.0' })
    );
    const outDir = mkdtempSync(join(tmpdir(), 'release-pack-'));
    await expect(packAll(fake, { target: 'public', outDir })).rejects.toThrow(
      /not a beta prerelease/
    );
  });

  it('refuses a tarball with test support in it, as a stale dist from an older build has (#816)', async () => {
    const fake = mkdtempSync(join(tmpdir(), 'release-root-'));
    const dir = join(fake, 'packages', 'diagram-x');
    mkdirSync(join(dir, 'dist', 'layout'), { recursive: true });
    writeFileSync(join(fake, 'LICENSE'), 'MIT\n');
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        name: '@mermaid-js/diagram-x',
        version: '13.0.0-beta.1',
        files: ['dist'],
        exports: { '.': './dist/index.js', './testing': { 'mermaid-source': './src/testing.ts' } },
      })
    );
    writeFileSync(join(dir, 'dist', 'index.js'), 'export {};\n');
    writeFileSync(join(dir, 'dist', 'layout', 'index.js'), 'export {};\n');
    const outDir = mkdtempSync(join(tmpdir(), 'release-pack-'));
    expect((await packAll(fake, { target: 'public', outDir })).map((p) => p.name)).toEqual([
      '@mermaid-js/diagram-x',
    ]);
    writeFileSync(join(dir, 'dist', 'layout', 'invariants.js'), 'export {};\n');
    writeFileSync(join(dir, 'dist', 'testing.js'), 'export {};\n');
    await expect(packAll(fake, { target: 'public', outDir })).rejects.toThrow(
      /TEST SUPPORT in @mermaid-js\/diagram-x.*\n(?:.*\n)*.*dist\/layout\/invariants\.js/
    );
  });

  it('refuses a tarball with a .map file or a sourceMappingURL comment (mermaid-js/mermaid-v13#1718)', async () => {
    const fake = mkdtempSync(join(tmpdir(), 'release-root-'));
    const dir = join(fake, 'packages', 'pkg-x');
    mkdirSync(join(dir, 'dist'), { recursive: true });
    writeFileSync(join(fake, 'LICENSE'), 'MIT\n');
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        name: '@mermaid-js/pkg-x',
        version: '13.0.0-beta.1',
        files: ['dist'],
        exports: { '.': './dist/index.js' },
      })
    );
    writeFileSync(join(dir, 'dist', 'index.js'), 'export {};\n');
    const outDir = mkdtempSync(join(tmpdir(), 'release-pack-'));
    expect((await packAll(fake, { target: 'public', outDir })).map((p) => p.name)).toEqual([
      '@mermaid-js/pkg-x',
    ]);

    writeFileSync(join(dir, 'dist', 'index.js.map'), '{"version":3,"sources":[]}\n');
    await expect(packAll(fake, { target: 'public', outDir })).rejects.toThrow(
      /SOURCE MAP in @mermaid-js\/pkg-x.*\n.*dist\/index\.js\.map/
    );

    const fakeComment = mkdtempSync(join(tmpdir(), 'release-root-'));
    const dirComment = join(fakeComment, 'packages', 'pkg-y');
    mkdirSync(join(dirComment, 'dist'), { recursive: true });
    writeFileSync(join(fakeComment, 'LICENSE'), 'MIT\n');
    writeFileSync(
      join(dirComment, 'package.json'),
      JSON.stringify({
        name: '@mermaid-js/pkg-y',
        version: '13.0.0-beta.1',
        files: ['dist'],
        exports: { '.': './dist/index.mjs' },
      })
    );
    writeFileSync(
      join(dirComment, 'dist', 'index.mjs'),
      'export {};\n//# sourceMappingURL=index.mjs.map\n'
    );
    await expect(packAll(fakeComment, { target: 'public', outDir })).rejects.toThrow(
      /SOURCE MAP in @mermaid-js\/pkg-y.*\n.*dist\/index\.mjs \(sourceMappingURL\)/
    );
  });
});

describe('publishAll', () => {
  const tarballs: PackedTarball[] = [
    { name: '@mermaid-js/core', version: '0.0.1-alpha.2', tarball: '/t/core.tgz' },
    { name: 'mermaid', version: '13.0.0-alpha.3', tarball: '/t/mermaid.tgz' },
  ];

  /** Records npm calls; `npm view` finds only the versions in `published`. */
  function fakeNpm(published: string[]) {
    const calls: string[][] = [];
    const exec: Exec = (args) => {
      calls.push(args);
      if (args[0] === 'view') {
        if (published.includes(args[1]!)) return args[1]!.split('@').pop()!;
        throw new Error('E404');
      }
      return '';
    };
    return { calls, exec };
  }

  it('publishes each new version with the v13-beta tag, and skips versions already published', async () => {
    const npm = fakeNpm(['@mermaid-js/core@0.0.1-alpha.2']);
    const result = await publishAll(tarballs, { registry: REGISTRIES.public, exec: npm.exec });
    expect(result).toEqual({
      published: ['mermaid@13.0.0-alpha.3'],
      skipped: ['@mermaid-js/core@0.0.1-alpha.2'],
    });
    expect(npm.calls.filter((c) => c[0] === 'publish')).toEqual([
      [
        'publish',
        '/t/mermaid.tgz',
        '--tag',
        'v13-beta',
        '--registry',
        'https://registry.npmjs.org/',
        '--access',
        'public',
        '--provenance',
      ],
    ]);
  });

  it('publishes to GitHub Packages without provenance', async () => {
    const npm = fakeNpm([]);
    await publishAll(tarballs.slice(0, 1), { registry: REGISTRIES.private, exec: npm.exec });
    expect(npm.calls.at(-1)).toEqual([
      'publish',
      '/t/core.tgz',
      '--tag',
      'v13-beta',
      '--registry',
      'https://npm.pkg.github.com/',
    ]);
  });

  it('leaves provenance off and passes the OTP for a manual publish', async () => {
    const npm = fakeNpm([]);
    const local = { target: 'public', url: 'http://localhost:4873/' } as const;
    await publishAll(tarballs.slice(0, 1), {
      registry: local,
      exec: npm.exec,
      provenance: false,
      otp: '123456',
    });
    expect(npm.calls.at(-1)).toEqual([
      'publish',
      '/t/core.tgz',
      '--tag',
      'v13-beta',
      '--registry',
      'http://localhost:4873/',
      '--access',
      'public',
      '--otp',
      '123456',
    ]);
  });

  it('counts a version npm says is already published as skipped, for a re-run on a stale cache', async () => {
    const exec: Exec = (args) => {
      if (args[0] === 'view') throw new Error('E404');
      throw Object.assign(new Error('Command failed: npm publish'), {
        stderr:
          'npm error code E403\nnpm error 403 You cannot publish over the previously published versions: 13.0.0-alpha.3.',
      });
    };
    expect(await publishAll(tarballs.slice(1), { registry: REGISTRIES.public, exec })).toEqual({
      published: [],
      skipped: ['mermaid@13.0.0-alpha.3'],
    });
  });

  it('still fails on any other publish error, and hands npm output to the log', async () => {
    const logged: string[] = [];
    const fail: Exec = (args) => {
      if (args[0] === 'view') throw new Error('E404');
      throw Object.assign(new Error('Command failed'), {
        stderr: 'npm error code E403\nForbidden',
      });
    };
    await expect(
      publishAll(tarballs, { registry: REGISTRIES.public, exec: fail })
    ).rejects.toThrow();
    const ok: Exec = (args) => {
      if (args[0] === 'view') throw new Error('E404');
      return '+ mermaid@13.0.0-alpha.3\n';
    };
    await publishAll(tarballs.slice(1), {
      registry: REGISTRIES.public,
      exec: ok,
      log: (o) => logged.push(o),
    });
    expect(logged).toEqual(['+ mermaid@13.0.0-alpha.3\n']);
  });

  it('dry run: looks nothing up and publishes nothing', async () => {
    const npm = fakeNpm([]);
    const result = await publishAll(tarballs, {
      registry: REGISTRIES.private,
      exec: npm.exec,
      dryRun: true,
    });
    expect(npm.calls).toEqual([]);
    expect(result.published).toEqual(['@mermaid-js/core@0.0.1-alpha.2', 'mermaid@13.0.0-alpha.3']);
  });

  it('groups independent packages into topological waves and stops before dependents on error', async () => {
    const dag: PackedTarball[] = [
      { name: '@mermaid-js/core', version: '13.0.0-beta.1', tarball: '/t/core.tgz', deps: [] },
      {
        name: '@mermaid-js/diagram-a',
        version: '13.0.0-beta.1',
        tarball: '/t/a.tgz',
        deps: ['@mermaid-js/core'],
      },
      {
        name: '@mermaid-js/diagram-b',
        version: '13.0.0-beta.1',
        tarball: '/t/b.tgz',
        deps: ['@mermaid-js/core'],
      },
      {
        name: 'mermaid',
        version: '13.0.0-beta.1',
        tarball: '/t/mermaid.tgz',
        deps: ['@mermaid-js/core', '@mermaid-js/diagram-a', '@mermaid-js/diagram-b'],
      },
    ];
    expect(publishWaves(dag).map((w) => w.map((t) => t.name))).toEqual([
      ['@mermaid-js/core'],
      ['@mermaid-js/diagram-a', '@mermaid-js/diagram-b'],
      ['mermaid'],
    ]);

    const published: string[] = [];
    const exec: Exec = (args) => {
      if (args[0] === 'view') throw new Error('E404');
      if (args[1] === '/t/a.tgz') throw new Error('E403 Forbidden A');
      if (args[1] === '/t/b.tgz') throw new Error('E403 Forbidden B');
      published.push(args[1]!);
      return '';
    };
    await expect(
      publishAll(dag, { registry: REGISTRIES.public, exec, concurrency: 2 })
    ).rejects.toThrow(/2 packages failed.*E403 Forbidden A.*E403 Forbidden B/s);
    expect(published).not.toContain('/t/mermaid.tgz');
  });

  it('findUnpublished checks a public registry over HTTP in parallel', async () => {
    const server = createServer((req, res) => {
      if (req.url === '/%40mermaid-js%2Fcore') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ versions: { '13.0.0-beta.1': {} } }));
        return;
      }
      if (req.url === '/mermaid') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ versions: { '13.0.0-beta.1': {} } }));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    try {
      const missing = await findUnpublished(
        [
          { name: '@mermaid-js/core', version: '13.0.0-beta.1' },
          { name: 'mermaid', version: '13.0.0-beta.2' },
          { name: '@mermaid-js/new-pkg', version: '13.0.0-beta.1' },
        ],
        { target: 'public', url: `http://127.0.0.1:${port}/` }
      );
      expect(missing).toEqual(['mermaid@13.0.0-beta.2', '@mermaid-js/new-pkg@13.0.0-beta.1']);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    }
  });
});

describe('release:publish CLI', () => {
  const cli = join(import.meta.dirname, 'publish-cli.ts');
  const runCli = (args: string[]) =>
    spawnSync(process.execPath, ['--import', 'tsx', cli, ...args], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_STEP_SUMMARY: '' },
    });

  it('refuses a public publish without a bench report', () => {
    const out = runCli(['--target', 'public', '--dry-run']);
    expect(out.status).toBe(1);
    expect(out.stderr).toContain('Public publish refused');
  });

  it('publishes without the gate only when the release master says why', () => {
    const out = runCli([
      '--target',
      'public',
      '--skip-gate',
      'manual beta, bench run nightly',
      '--no-bench-report',
      '--no-provenance',
      '--dry-run',
      '--out',
      mkdtempSync(join(tmpdir(), 'release-cli-')),
    ]);
    expect(out.stdout).toContain('SKIPPED by the release master: manual beta, bench run nightly');
    expect(out.stdout).toContain('No bench report found');
    // From the switch to beta (D886) until the first beta is versioned, the workspace holds
    // alpha versions, which the version check refuses once the gate has been printed.
    const { version } = JSON.parse(
      readFileSync(join(root, 'packages', 'mermaid', 'package.json'), 'utf8')
    ) as { version: string };
    if (/-beta\.\d+$/.test(version)) {
      expect(out.stdout).toContain('would publish: mermaid@');
      expect(out.status).toBe(0);
    } else {
      expect(out.stderr).toMatch(/@13\.0\.0-alpha\.\d+ is not a beta prerelease/);
      expect(out.status).toBe(1);
    }
  }, 60_000);

  it('refuses a public publish while a R-PERF gate fails, before packing anything', () => {
    const dir = mkdtempSync(join(tmpdir(), 'release-cli-'));
    const report = join(dir, 'latest.json');
    writeFileSync(
      report,
      JSON.stringify({
        schema: 1,
        createdAt: '2026-11-02T00:00:00Z',
        runner: 'test',
        options: {},
        pipeline: { present: true, reason: 'ok' },
        renderers: [],
      })
    );
    const out = runCli([
      '--target',
      'public',
      '--gate',
      report,
      '--out',
      join(dir, 'out'),
      '--dry-run',
    ]);
    expect(out.status).toBe(1);
    expect(out.stdout).toContain('Public beta publish refused');
    expect(out.stdout).not.toContain('packed');
    expect(existsSync(join(dir, 'out'))).toBe(false);
  });
});
