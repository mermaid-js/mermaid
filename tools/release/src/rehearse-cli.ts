/**
 * Local end-to-end rehearsal of the public beta, before anything goes to npm:
 *
 *   pnpm release:rehearse [--nodes /path/to/node20,/path/to/node22] [--keep] [--port 4873]
 *
 * 1. Copies the working tree (tracked and untracked, not ignored) to a temp dir and runs what
 *    a release runs (v13/docs/RELEASING.md): `changeset version` and sync-version when changesets
 *    are pending (with none, the current versions are what ships), build, then `packAll` for npm
 *    with every publish gate except the bench (R-PERF needs CI's runner).
 * 2. Starts Verdaccio, proxying npmjs, and publishes the tarballs with `publishAll` and tag
 *    `v13-beta` (`DIST_TAG`), so `mermaid@latest` stays the real v12 and only `v13-beta` moves, as on npm.
 * 3. Installs as a user would, from fixtures/rehearsal, in fresh directories:
 *    - everything: `npm install mermaid@v13-beta --save-exact`, the guide's snippets on each Node,
 *      the `mermaid` bin and `npx mermaid@v13-beta`, an esbuild browser bundle;
 *    - base tier: `@mermaid-js/mermaid-base` + `@mermaid-js/diagram-flowchart`, verifying only
 *      base/core/shared/flowchart install, rendering, bundle size and published types;
 *    - pick your diagrams: `mermaid/slim` + `@mermaid-js/diagram-flowchart`, the same checks,
 *      a bundle smaller than the full one, and the published types under `nodenext`;
 *    - layout-grid: `mermaid` + `@mermaid-js/layout-grid`, verifying fallback warning without it
 *      and clean `layout: grid` rendering once registered;
 *    - max tier: `@mermaid-js/mermaid-max`, verifying every pre-registered plugin and layout,
 *      isolation from `mermaid`'s default instance, lazy browser bundle and published types;
 *    - editor adapters: `@mermaid-js/language-service-codemirror` and `-monaco`, imported in
 *      Node with every per-type grammar loaded, their types, and a bundle that keeps each
 *      grammar in a lazy chunk of its own (`adapterChecks`, also `adapters-pack-cli.ts`).
 * 4. Releases again after a flowchart-only changeset: only flowchart and its dependents (including
 *    `mermaid` and `@mermaid-js/mermaid-max`) publish, and upgrading the "everything" and "max"
 *    installs picks up the bumped packages while keeping core, mermaid-base and layout-grid.
 * Nothing in the repository changes; the temp dir is removed unless `--keep`.
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { parseArgs } from '../../../packages/bench/src/cli/args.ts';
import { staticClosure } from '../../../packages/bench/src/stable-chunks.ts';
import { ADAPTER_FIXTURES, ADAPTERS, adapterChecks, FACET_PEERS } from './adapters-check.ts';
import { pendingChangesets } from './changesets.ts';
import { DIST_TAG } from './manifest.ts';
import { withDependents } from './preflight.ts';
import { packAll, publishAll, publishedPackages, type PackedTarball } from './publish.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const FIXTURES = join(import.meta.dirname, '..', 'fixtures', 'rehearsal');
const VERDACCIO = 'verdaccio@6.1.6';

const args = parseArgs(process.argv.slice(2));
const port = Number(args.get('port') ?? '4873');
const registry = `http://localhost:${port}/`;
const nodes = (args.get('nodes') ?? process.execPath).split(',').filter(Boolean);
const work = mkdtempSync(join(tmpdir(), 'mermaid-rehearsal-'));
const failures: string[] = [];
let verdaccio: ChildProcess | undefined;

const log = (s: string) => process.stdout.write(`${s}\n`);
const step = (s: string) => log(`\n▶ ${s}`);

/** Runs a command, returns stdout; output goes to the log only on failure. */
function run(cmd: string, argv: string[], cwd: string, env: NodeJS.ProcessEnv = {}): string {
  try {
    return execFileSync(cmd, argv, {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string };
    throw new Error(
      `${cmd} ${argv.join(' ')} (in ${cwd}) failed:\n${err.stdout ?? ''}${err.stderr ?? ''}`
    );
  }
}

/** Records a failed check and carries on, so one run reports every problem. */
function check(name: string, f: () => string | void): void {
  try {
    const detail = f();
    log(`  ✔ ${name}${detail ? `: ${detail}` : ''}`);
  } catch (e) {
    failures.push(name);
    log(`  ✘ ${name}\n${(e as Error).message.replace(/^/gm, '    ')}`);
  }
}

async function checkAsync(name: string, f: () => Promise<string | void>): Promise<void> {
  try {
    const detail = await f();
    log(`  ✔ ${name}${detail ? `: ${detail}` : ''}`);
  } catch (e) {
    failures.push(name);
    log(`  ✘ ${name}\n${(e as Error).message.replace(/^/gm, '    ')}`);
  }
}

function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

/** The working tree as git sees it, without ignored files (node_modules, dist). */
function copyWorkingTree(to: string): void {
  const files = run('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], ROOT)
    .split('\0')
    .filter(Boolean);
  for (const f of files) {
    try {
      mkdirSync(dirname(join(to, f)), { recursive: true });
      cpSync(join(ROOT, f), join(to, f));
    } catch (e) {
      // A tracked file deleted in the working tree is not part of it.
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
  }
}

async function startVerdaccio(dir: string): Promise<string> {
  mkdirSync(dir, { recursive: true });
  const config = join(dir, 'config.yaml');
  writeFileSync(
    config,
    [
      `storage: ${join(dir, 'storage')}`,
      'auth:',
      '  htpasswd:',
      `    file: ${join(dir, 'htpasswd')}`,
      'uplinks:',
      '  npmjs:',
      '    url: https://registry.npmjs.org/',
      'packages:',
      "  '**':",
      '    access: $all',
      '    publish: $authenticated',
      '    proxy: npmjs',
      'log: { type: stdout, format: pretty, level: error }',
      '',
    ].join('\n')
  );
  verdaccio = spawn('npx', ['--yes', VERDACCIO, '--config', config, '--listen', String(port)], {
    stdio: 'ignore',
    detached: true,
  });
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${registry}-/ping`)).ok) break;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
    if (i === 119) throw new Error(`Verdaccio did not start on ${registry}`);
  }
  const res = await fetch(`${registry}-/user/org.couchdb.user:rehearsal`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'rehearsal', password: 'rehearsal' }),
  });
  const { token } = (await res.json()) as { token?: string };
  assert(token, `Verdaccio gave no token (${res.status})`);
  return token;
}

function stopVerdaccio(): void {
  if (verdaccio?.pid !== undefined) {
    try {
      process.kill(-verdaccio.pid);
    } catch {
      // already gone
    }
  }
}

/** A fresh consumer directory whose npm talks only to the rehearsal registry. */
function consumer(name: string, npmrc: string): string {
  const dir = join(work, 'consumers', name);
  mkdirSync(dir, { recursive: true });
  cpSync(FIXTURES, dir, { recursive: true });
  writeFileSync(join(dir, '.npmrc'), npmrc);
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({ name: `rehearsal-${name}`, private: true, type: 'module' }, null, 2)
  );
  return dir;
}

async function bundleSize(dir: string, entry: string): Promise<{ initial: number; lazy: number }> {
  const outdir = join(dir, 'out', entry.replace(/\.mjs$/, ''));
  const result = await build({
    absWorkingDir: dir,
    entryPoints: [entry],
    bundle: true,
    splitting: true,
    format: 'esm',
    platform: 'browser',
    minify: true,
    outdir,
    metafile: true,
    logLevel: 'silent',
  });
  const outputs = result.metafile.outputs;
  // Every dynamic-import target is an entry point too; the page's own is the one named `entry`.
  const entryOut = Object.keys(outputs).find((k) => outputs[k]!.entryPoint === entry)!;
  const eager = new Set(staticClosure(result.metafile, entryOut));
  let initial = 0;
  let lazy = 0;
  for (const file of Object.keys(outputs)) {
    if (!file.endsWith('.js')) continue;
    const gz = gzipSync(readFileSync(join(dir, file))).length;
    if (eager.has(file)) initial += gz;
    else lazy += gz;
  }
  return { initial, lazy };
}

const kb = (n: number) => `${(n / 1024).toFixed(1)} KB gz`;

/** What the phases of the rehearsal hand to each other. */
interface Packed {
  repo: string;
  version: string;
  tarballs: PackedTarball[];
}
interface LocalRegistry {
  npmrc: string;
  npmEnv: Record<string, string>;
}
interface Install {
  full: string;
  fullSize: { initial: number; lazy: number };
}

/** A copy of the working tree, versioned and built as a release does. */
function buildCopy(): { repo: string; version: string } {
  const repo = join(work, 'repo');
  copyWorkingTree(repo);
  run('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], repo);
  const pending = pendingChangesets(repo);
  if (pending.length > 0) {
    log(`  versioning ${pending.length} pending changeset(s): ${pending.join(', ')}`);
    run('pnpm', ['exec', 'changeset', 'version'], repo);
    log(run('pnpm', ['-s', 'release:sync-version'], repo).trim());
  } else log('  no pending changesets: rehearsing the current versions');
  run('pnpm', ['build'], repo);
  const version = (
    JSON.parse(readFileSync(join(repo, 'packages/mermaid/package.json'), 'utf8')) as {
      version: string;
    }
  ).version;
  log(`  mermaid under test: ${version}`);
  return { repo, version };
}

/** Pack for npm; the tarballs, after the checks on them. */
function packCopy(repo: string, version: string): PackedTarball[] {
  const tarballs = packAll(repo, { target: 'public', outDir: join(work, 'tarballs') });
  for (const t of tarballs) log(`  packed ${t.name}@${t.version}`);
  check('every tarball has README.md and LICENSE', () => {
    for (const t of tarballs) {
      const files = run('tar', ['-tzf', t.tarball], work).split('\n');
      for (const f of ['package/README.md', 'package/LICENSE'])
        assert(files.includes(f), `${t.name} has no ${f.slice(8)}`);
    }
  });
  check('mermaid --version matches package.json', () => {
    const out = run('node', [join(repo, 'packages/mermaid/dist/cli.js'), '--version'], repo).trim();
    assert(out === version, `bin says ${out}`);
  });
  return tarballs;
}

/** Start Verdaccio and publish the tarballs to it. */
async function publishLocal(tarballs: PackedTarball[]): Promise<LocalRegistry> {
  const token = await startVerdaccio(join(work, 'verdaccio'));
  const host = registry.replace(/^https?:/, '');
  const npmrc = `registry=${registry}\n${host}:_authToken=${token}\n`;
  const userconfig = join(work, 'npmrc');
  writeFileSync(userconfig, npmrc);
  // pnpm exports `npm_config_registry` (the repo's npmjs) to scripts, which beats any .npmrc.
  const npmEnv = {
    NPM_CONFIG_USERCONFIG: userconfig,
    npm_config_registry: registry,
    npm_config_cache: join(work, 'npm-cache'),
  };
  Object.assign(process.env, npmEnv);
  const { published } = publishAll(tarballs, {
    registry: { target: 'public', url: registry },
    provenance: false,
  });
  for (const p of published) log(`  published ${p}`);
  return { npmrc, npmEnv };
}

/** Registry state after the first publish. */
function checkRegistry({ version, tarballs }: Packed, { npmEnv }: LocalRegistry): void {
  const tagsOf = (name: string) =>
    JSON.parse(
      run('npm', ['view', name, 'dist-tags', '--json', '--registry', registry], work, npmEnv)
    ) as Partial<Record<string, string>>;
  check(`mermaid@${DIST_TAG} is the new build`, () => {
    const tags = tagsOf('mermaid');
    assert(tags[DIST_TAG] === version, `${DIST_TAG} → ${tags[DIST_TAG]}`);
    return `${DIST_TAG} → ${tags[DIST_TAG]}`;
  });
  check('mermaid@latest is untouched (still v12)', () => {
    const tags = tagsOf('mermaid');
    assert(tags.latest?.startsWith('12.'), `latest → ${tags.latest}`);
    return `latest → ${tags.latest}`;
  });
  for (const t of tarballs.filter((p) => p.name !== 'mermaid'))
    check(`${t.name} tags`, () => {
      const tags = tagsOf(t.name);
      assert(
        tags[DIST_TAG] === t.version,
        `${DIST_TAG} → ${tags[DIST_TAG]}, released ${t.version}`
      );
      return JSON.stringify(tags);
    });
}

/** The "everything" scenario: `npm install mermaid@next`. */
async function scenarioEverything(
  { version, tarballs }: Packed,
  { npmrc, npmEnv }: LocalRegistry
): Promise<Install> {
  const full = consumer('full', npmrc);
  run(
    'npm',
    ['install', `mermaid@${DIST_TAG}`, '--save-exact', '--no-audit', '--no-fund'],
    full,
    npmEnv
  );
  check('package.json pins the exact build', () => {
    const pkg = JSON.parse(readFileSync(join(full, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    assert(pkg.dependencies.mermaid === version, `mermaid: ${pkg.dependencies.mermaid}`);
  });
  check('mermaid installs exactly the package versions just released', () => {
    const tree = JSON.parse(run('npm', ['ls', '--all', '--json'], full, npmEnv)) as {
      dependencies: Record<
        string,
        { version: string; dependencies?: Record<string, { version: string }> }
      >;
    };
    const packed = new Map(tarballs.map((t) => [t.name, t.version]));
    const found = Object.entries(tree.dependencies.mermaid?.dependencies ?? {});
    assert(found.length > 0, 'mermaid has no dependencies in npm ls');
    for (const [name, d] of found)
      assert(d.version === packed.get(name), `${name}@${d.version}, released ${packed.get(name)}`);
    return found.map(([n, d]) => `${n}@${d.version}`).join(', ');
  });
  check('no third-party runtime dependencies installed', () => {
    const pkgs = run('npm', ['ls', '--all', '--parseable'], full, npmEnv)
      .split('\n')
      .filter((p) => p.includes('node_modules'))
      .map((p) => p.slice(p.lastIndexOf('node_modules/') + 13));
    const other = pkgs.filter((p) => p !== 'mermaid' && !p.startsWith('@mermaid-js/'));
    assert(other.length === 0, `also installed: ${other.join(', ')}`);
  });
  for (const node of nodes)
    check(`guide snippets on ${node}`, () => run(node, ['full.mjs'], full).trim());
  check('mermaid bin: --format ascii', () => {
    const out = run('npx', ['mermaid', 'render', 'diagram.mmd', '--format', 'ascii'], full, npmEnv);
    assert(out.includes('Ship it'), out);
  });
  check('mermaid bin: --format svg', () => {
    const out = run('npx', ['mermaid', 'render', 'diagram.mmd', '--format', 'svg'], full, npmEnv);
    assert(out.startsWith('<svg'), out.slice(0, 200));
  });
  check(`npx mermaid@${DIST_TAG} without an install`, () => {
    const empty = join(work, 'consumers', 'npx');
    mkdirSync(empty, { recursive: true });
    cpSync(join(FIXTURES, 'diagram.mmd'), join(empty, 'diagram.mmd'));
    const out = run(
      'npx',
      ['--yes', `mermaid@${DIST_TAG}`, 'render', 'diagram.mmd', '--format', 'ascii'],
      empty,
      npmEnv
    );
    assert(out.includes('Ship it'), out);
  });
  let fullSize = { initial: 0, lazy: 0 };
  await checkAsync('browser bundle (esbuild, code split)', async () => {
    fullSize = await bundleSize(full, 'bundle-full.mjs');
    return `initial ${kb(fullSize.initial)}, lazy chunks ${kb(fullSize.lazy)}`;
  });
  return { full, fullSize };
}

/** Installed package names under `dir/node_modules`, sorted and deduplicated. */
function installedNames(dir: string, npmEnv: Record<string, string>): string[] {
  const pkgs = run('npm', ['ls', '--all', '--parseable'], dir, npmEnv)
    .split('\n')
    .filter((p) => p.includes('node_modules'))
    .map((p) => p.slice(p.lastIndexOf('node_modules/') + 13));
  return [...new Set(pkgs)].sort();
}

/** The "base tier" scenario: `@mermaid-js/mermaid-base` + `@mermaid-js/diagram-flowchart`. */
async function scenarioBase(
  { npmrc, npmEnv }: LocalRegistry,
  { fullSize }: Install
): Promise<void> {
  const base = consumer('base', npmrc);
  run(
    'npm',
    [
      'install',
      `@mermaid-js/mermaid-base@${DIST_TAG}`,
      `@mermaid-js/diagram-flowchart@${DIST_TAG}`,
      '--save-exact',
      '--no-audit',
      '--no-fund',
    ],
    base,
    npmEnv
  );
  check('mermaid-base installs only base, core, shared and the requested diagram', () => {
    const pkgs = installedNames(base, npmEnv);
    const want = [
      '@mermaid-js/core',
      '@mermaid-js/diagram-flowchart',
      '@mermaid-js/mermaid-base',
      '@mermaid-js/shared',
    ];
    assert(JSON.stringify(pkgs) === JSON.stringify(want), `installed: ${pkgs.join(', ')}`);
    return pkgs.join(', ');
  });
  for (const node of nodes)
    check(`base snippets on ${node}`, () => run(node, ['base.mjs'], base).trim());
  await checkAsync('base browser bundle is smaller than full', async () => {
    const baseSize = await bundleSize(base, 'bundle-base.mjs');
    const total = (s: { initial: number; lazy: number }) => s.initial + s.lazy;
    assert(
      total(baseSize) <= total(fullSize),
      `base + flowchart (${kb(total(baseSize))}) is bigger than full (${kb(total(fullSize))})`
    );
    return `base + flowchart ${kb(total(baseSize))}, full ${kb(total(fullSize))}`;
  });
  check('mermaid-base published types compile (nodenext, skipLibCheck off)', () => {
    run(
      process.execPath,
      [join(ROOT, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig-base.json'],
      base
    );
  });
}

/** The "layout-grid" scenario: `mermaid` + `@mermaid-js/layout-grid` registered on demand. */
function scenarioGrid({ npmrc, npmEnv }: LocalRegistry): void {
  const grid = consumer('grid', npmrc);
  run(
    'npm',
    [
      'install',
      `mermaid@${DIST_TAG}`,
      `@mermaid-js/layout-grid@${DIST_TAG}`,
      '--save-exact',
      '--no-audit',
      '--no-fund',
    ],
    grid,
    npmEnv
  );
  check('layout-grid brings no third-party runtime dependencies', () => {
    const other = installedNames(grid, npmEnv).filter(
      (p) => p !== 'mermaid' && !p.startsWith('@mermaid-js/')
    );
    assert(other.length === 0, `also installed: ${other.join(', ')}`);
  });
  for (const node of nodes)
    check(`layout-grid snippets on ${node}`, () => run(node, ['grid.mjs'], grid).trim());
}

/** The "max tier" scenario: `npm install @mermaid-js/mermaid-max@v13-beta`. */
async function scenarioMax(
  { tarballs }: Packed,
  { npmrc, npmEnv }: LocalRegistry
): Promise<string> {
  const max = consumer('max', npmrc);
  const packed = new Map(tarballs.map((t) => [t.name, t.version]));
  const maxVersion = packed.get('@mermaid-js/mermaid-max')!;
  run(
    'npm',
    ['install', `@mermaid-js/mermaid-max@${DIST_TAG}`, '--save-exact', '--no-audit', '--no-fund'],
    max,
    npmEnv
  );
  check('package.json pins the exact mermaid-max build', () => {
    const pkg = JSON.parse(readFileSync(join(max, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    assert(
      pkg.dependencies['@mermaid-js/mermaid-max'] === maxVersion,
      `mermaid-max: ${pkg.dependencies['@mermaid-js/mermaid-max']}`
    );
  });
  check('mermaid-max installs exact workspace package versions just released', () => {
    const tree = JSON.parse(run('npm', ['ls', '--all', '--json'], max, npmEnv)) as {
      dependencies: Record<
        string,
        { version: string; dependencies?: Record<string, { version: string }> }
      >;
    };
    const found = Object.entries(tree.dependencies['@mermaid-js/mermaid-max']?.dependencies ?? {});
    assert(found.length > 0, 'mermaid-max has no dependencies in npm ls');
    for (const [name, d] of found) {
      const want = packed.get(name);
      if (want !== undefined) assert(d.version === want, `${name}@${d.version}, released ${want}`);
    }
    return found.map(([n, d]) => `${n}@${d.version}`).join(', ');
  });
  for (const node of nodes)
    check(`max snippets on ${node}`, () => run(node, ['max.mjs'], max).trim());
  await checkAsync('max browser bundle keeps plugins and layouts lazy', async () => {
    const size = await bundleSize(max, 'bundle-max.mjs');
    assert(size.lazy > 0, 'expected lazy plugin/layout/diagram chunks');
    return `initial ${kb(size.initial)}, lazy chunks ${kb(size.lazy)}`;
  });
  check('mermaid-max and layout-grid published types compile (nodenext, skipLibCheck off)', () => {
    run(
      process.execPath,
      [join(ROOT, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig-max.json'],
      max
    );
  });
  return max;
}

/** The "pick your diagrams" scenario: `mermaid/slim` and the flowchart package. */
async function scenarioSlim(
  { npmrc, npmEnv }: LocalRegistry,
  { fullSize }: Install
): Promise<void> {
  const slim = consumer('slim', npmrc);
  run(
    'npm',
    [
      'install',
      `mermaid@${DIST_TAG}`,
      `@mermaid-js/diagram-flowchart@${DIST_TAG}`,
      '--save-exact',
      '--no-audit',
      '--no-fund',
    ],
    slim,
    npmEnv
  );
  for (const node of nodes)
    check(`slim snippets on ${node}`, () => run(node, ['slim.mjs'], slim).trim());
  await checkAsync('browser bundle holds only the diagrams passed in', async () => {
    const withFlow = await bundleSize(slim, 'bundle-slim.mjs');
    const apiOnly = await bundleSize(slim, 'bundle-api-only.mjs');
    const total = (s: { initial: number; lazy: number }) => s.initial + s.lazy;
    assert(
      total(apiOnly) < total(withFlow),
      `API alone (${kb(total(apiOnly))}) is not smaller than API + flowchart (${kb(total(withFlow))})`
    );
    assert(
      total(withFlow) <= total(fullSize),
      `slim + flowchart (${kb(total(withFlow))}) is bigger than full (${kb(total(fullSize))})`
    );
    return `API only ${kb(total(apiOnly))}, API + flowchart ${kb(total(withFlow))}, full ${kb(total(fullSize))}`;
  });
  check('published types compile (nodenext, skipLibCheck off)', () => {
    run(
      process.execPath,
      [join(ROOT, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json'],
      slim
    );
  });
}

/** The "editor adapters" scenario (#174). */
async function scenarioAdapters(
  { tarballs }: Packed,
  { npmrc, npmEnv }: LocalRegistry
): Promise<void> {
  const editors = consumer('adapters', npmrc);
  cpSync(ADAPTER_FIXTURES, editors, { recursive: true });
  run(
    'npm',
    [
      'install',
      ...ADAPTERS.map((a) => `${a}@${DIST_TAG}`),
      // The service's optional facet peers: a bundle needs each one it may import.
      ...FACET_PEERS.map((name) => `${name}@${DIST_TAG}`),
      '--save-exact',
      '--no-audit',
      '--no-fund',
    ],
    editors,
    npmEnv
  );
  for (const c of adapterChecks(editors, {
    tarballs: new Map(tarballs.map((t) => [t.name, t.tarball])),
    tsc: join(ROOT, 'node_modules/typescript/bin/tsc'),
  }))
    await checkAsync(c.name, async () => c.run());
}

/** The second release: a flowchart-only changeset, and an upgrade of the "everything" and "max" installs. */
function secondRelease(
  { repo, tarballs }: Packed,
  { npmEnv }: LocalRegistry,
  { full }: Install,
  max: string
): void {
  const before = new Map(tarballs.map((t) => [t.name, t.version]));
  writeFileSync(
    join(repo, '.changeset', 'rehearsal-flowchart.md'),
    "---\n'@mermaid-js/diagram-flowchart': patch\n---\n\nRehearsal: a flowchart fix\n"
  );
  run('pnpm', ['exec', 'changeset', 'version'], repo);
  run('pnpm', ['-s', 'release:sync-version'], repo);
  run('pnpm', ['build'], repo);
  const second = packAll(repo, { target: 'public', outDir: join(work, 'tarballs-2') });
  const result = publishAll(second, {
    registry: { target: 'public', url: registry },
    provenance: false,
  });
  check('publishes only the bumped packages', () => {
    const names = (specs: string[]) => specs.map((s) => s.slice(0, s.lastIndexOf('@'))).sort();
    // flowchart and everything pinned to it (RELEASING.md §2): mermaid, mermaid-max, the language
    // server, the language service and its adapters. Every other package keeps its version.
    const want = withDependents(
      publishedPackages(repo).map((p) => p.manifest),
      '@mermaid-js/diagram-flowchart'
    );
    const kept = tarballs
      .map((t) => t.name)
      .filter((n) => !want.includes(n))
      .sort();
    assert(
      JSON.stringify(names(result.published)) === JSON.stringify(want),
      `published ${result.published.join(', ')}`
    );
    assert(
      JSON.stringify(names(result.skipped)) === JSON.stringify(kept),
      `skipped ${result.skipped.join(', ')}`
    );
    return `published ${result.published.join(', ')}; skipped ${result.skipped.join(', ')}`;
  });
  const installed = (dir: string, name: string) =>
    (
      JSON.parse(readFileSync(join(dir, 'node_modules', name, 'package.json'), 'utf8')) as {
        version: string;
      }
    ).version;
  const now = new Map(second.map((t) => [t.name, t.version]));
  check('an upgrade picks up the new flowchart and keeps core and mermaid-base', () => {
    run(
      'npm',
      ['install', `mermaid@${DIST_TAG}`, '--save-exact', '--no-audit', '--no-fund'],
      full,
      npmEnv
    );
    for (const name of [
      'mermaid',
      '@mermaid-js/diagram-flowchart',
      '@mermaid-js/core',
      '@mermaid-js/mermaid-base',
    ])
      assert(
        installed(full, name) === now.get(name),
        `${name}@${installed(full, name)}, want ${now.get(name)}`
      );
    assert(now.get('@mermaid-js/core') === before.get('@mermaid-js/core'), 'core moved');
    assert(
      now.get('@mermaid-js/mermaid-base') === before.get('@mermaid-js/mermaid-base'),
      'mermaid-base moved'
    );
    return [
      'mermaid',
      '@mermaid-js/diagram-flowchart',
      '@mermaid-js/core',
      '@mermaid-js/mermaid-base',
    ]
      .map((n) => `${n} ${before.get(n)} → ${installed(full, n)}`)
      .join(', ');
  });
  check('guide snippets after the upgrade', () => run(nodes[0]!, ['full.mjs'], full).trim());
  check(
    'a mermaid-max upgrade picks up the new flowchart and keeps core, base and layout-grid',
    () => {
      run(
        'npm',
        [
          'install',
          `@mermaid-js/mermaid-max@${DIST_TAG}`,
          '--save-exact',
          '--no-audit',
          '--no-fund',
        ],
        max,
        npmEnv
      );
      for (const name of [
        '@mermaid-js/mermaid-max',
        'mermaid',
        '@mermaid-js/diagram-flowchart',
        '@mermaid-js/core',
        '@mermaid-js/mermaid-base',
        '@mermaid-js/layout-grid',
      ])
        assert(
          installed(max, name) === now.get(name),
          `${name}@${installed(max, name)}, want ${now.get(name)}`
        );
      assert(
        now.get('@mermaid-js/layout-grid') === before.get('@mermaid-js/layout-grid'),
        'layout-grid moved'
      );
      return [
        '@mermaid-js/mermaid-max',
        'mermaid',
        '@mermaid-js/diagram-flowchart',
        '@mermaid-js/layout-grid',
      ]
        .map((n) => `${n} ${before.get(n)} → ${installed(max, n)}`)
        .join(', ');
    }
  );
  check('max snippets after the upgrade', () => run(nodes[0]!, ['max.mjs'], max).trim());
}

async function main(): Promise<void> {
  log(`Rehearsal in ${work}`);

  step('Version and build a copy of the working tree, as a release does');
  const { repo, version } = buildCopy();

  step('Pack for npm (beta-version, exact-range and workspace-leak gates)');
  const packed: Packed = { repo, version, tarballs: packCopy(repo, version) };

  step(`Publish to a local Verdaccio (${registry}), tag ${DIST_TAG}`);
  const local = await publishLocal(packed.tarballs);

  step('Registry state');
  checkRegistry(packed, local);

  step(`Scenario "everything": npm install mermaid@${DIST_TAG}`);
  const install = await scenarioEverything(packed, local);

  step(`Scenario "base tier": @mermaid-js/mermaid-base + @mermaid-js/diagram-flowchart`);
  await scenarioBase(local, install);

  step('Scenario "pick your diagrams": mermaid/slim + @mermaid-js/diagram-flowchart');
  await scenarioSlim(local, install);

  step('Scenario "layout-grid": mermaid + @mermaid-js/layout-grid');
  scenarioGrid(local);

  step(`Scenario "max tier": npm install @mermaid-js/mermaid-max@${DIST_TAG}`);
  const max = await scenarioMax(packed, local);

  step('Scenario "editor adapters": the CodeMirror and Monaco adapters (#174)');
  await scenarioAdapters(packed, local);

  step(
    'Second release: a flowchart-only changeset ships flowchart and its dependents (mermaid, mermaid-max, language-*), nothing else'
  );
  secondRelease(packed, local, install, max);
}

try {
  await main();
} catch (e) {
  failures.push('rehearsal aborted');
  log(`\n✘ ${(e as Error).message}`);
} finally {
  stopVerdaccio();
  if (args.flag('keep')) log(`\nKept ${work}`);
  else rmSync(work, { recursive: true, force: true });
}

if (failures.length > 0) {
  log(`\n${failures.length} check(s) failed: ${failures.join('; ')}`);
  process.exit(1);
}
log('\nAll checks passed. Nothing was published to npm.');
