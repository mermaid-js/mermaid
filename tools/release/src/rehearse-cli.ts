/**
 * Local end-to-end rehearsal of a release, before anything goes to npm:
 *
 *   pnpm release:rehearse [--nodes /path/to/node20,/path/to/node22] [--reuse-build] [--keep] [--port 4873]
 *
 * 1. Copies the working tree (tracked and untracked, not ignored) to a temp dir and runs what
 *    a release runs (v13/docs/RELEASING.md): `changeset version` and sync-version when changesets
 *    are pending (with none, the current versions are what ships), build, then `packAll` for npm
 *    with every publish gate except the bench (R-PERF needs CI's runner). With `--reuse-build`
 *    and no pending changesets, packs directly from the already-built working tree and prepares
 *    the isolated copy (with warm build cache) in parallel for the second-release check.
 * 2. Starts Verdaccio, proxying npmjs, and publishes to it with `changeset publish`, as the
 *    release does (D944): every version not on the registry yet, under `latest` (`DIST_TAG`).
 * 3. Installs as a user would, from fixtures/rehearsal, in fresh directories (in parallel):
 *    - everything (`mermaid`), base tier (`@mermaid-js/mermaid-base` + flowchart),
 *      pick your diagrams (`mermaid/slim` + flowchart), layout-grid (`mermaid` + layout-grid),
 *      max tier (`@mermaid-js/mermaid-max`), and editor adapters (`codemirror` and `monaco`).
 * 4. Releases again after a flowchart-only changeset: only flowchart and its dependents publish,
 *    and upgrading the "everything" and "max" installs picks up the bumped packages while keeping
 *    core, mermaid-base and layout-grid.
 * Nothing in the repository changes; the temp dir is removed unless `--keep`.
 */
import type { ChildProcess } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from '../../../packages/bench/src/cli/args.ts';
import { pool } from '../../workspace/parallel.ts';
import { ADAPTER_FIXTURES, ADAPTERS, adapterChecks, FACET_PEERS } from './adapters-check.ts';
import { pendingChangesets } from './changesets.ts';
import { DIST_TAG } from './manifest.ts';
import { withDependents } from './dependents.ts';
import { packAll, publishedPackages, type PackedTarball } from './publish.ts';
import {
  allSettledOrThrow,
  assert,
  bundleSize,
  copyBuildOutputs,
  copyWorkingTree,
  createRecorder,
  fetchDistTagsSafe,
  kb,
  log,
  runAsync,
  startVerdaccio,
  step,
  stopVerdaccio,
  unwrapTags,
  type BundleMetrics,
  type Recorder,
} from './rehearse-helpers.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const FIXTURES = join(import.meta.dirname, '..', 'fixtures', 'rehearsal');

const args = parseArgs(process.argv.slice(2));
const port = Number(args.get('port') ?? '4873');
const reuseBuild = args.flag('reuse-build');
const registry = `http://localhost:${port}/`;
const nodes = (args.get('nodes') ?? process.execPath).split(',').filter(Boolean);
const work = mkdtempSync(join(tmpdir(), 'mermaid-rehearsal-'));
const failures: string[] = [];
let verdaccio: ChildProcess | undefined;
let bgWork: Promise<unknown> = Promise.resolve();

const directRec = createRecorder(failures, true);

/** A fresh consumer directory whose npm talks only to the rehearsal registry. */
function consumer(
  name: string,
  { npmrc, npmEnv }: LocalRegistry
): { dir: string; env: Record<string, string> } {
  const dir = join(work, 'consumers', name);
  mkdirSync(dir, { recursive: true });
  cpSync(FIXTURES, dir, { recursive: true });
  writeFileSync(join(dir, '.npmrc'), npmrc);
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({ name: `rehearsal-${name}`, private: true, type: 'module' }, null, 2)
  );
  return { dir, env: { ...npmEnv, npm_config_cache: join(work, 'npm-cache', name) } };
}

/** What the phases of the rehearsal hand to each other. */
interface Packed {
  secondRepoPromise: Promise<string>;
  version: string;
  tarballs: PackedTarball[];
}
interface LocalRegistry {
  npmrc: string;
  npmEnv: Record<string, string>;
}

function readMermaidVersion(repo: string): string {
  return (
    JSON.parse(readFileSync(join(repo, 'packages/mermaid/package.json'), 'utf8')) as {
      version: string;
    }
  ).version;
}

async function copyAndInstallRepo(withBuildOutputs: boolean): Promise<string> {
  const repo = join(work, 'repo');
  await copyWorkingTree(ROOT, repo);
  await runAsync('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], repo);
  if (withBuildOutputs) copyBuildOutputs(ROOT, repo);
  return repo;
}

function canReuseExistingBuild(pending: readonly string[]): boolean {
  return (
    reuseBuild && pending.length === 0 && existsSync(join(ROOT, 'packages/mermaid/dist/cli.js'))
  );
}

/** Prepares the source repo for first release and an isolated copy for the second release. */
async function prepareRepos(): Promise<{
  sourceRepo: string;
  secondRepoPromise: Promise<string>;
  version: string;
}> {
  const pending = pendingChangesets(ROOT);
  if (canReuseExistingBuild(pending)) {
    log('  reusing existing build (--reuse-build, no pending changesets)');
    const version = readMermaidVersion(ROOT);
    log(`  mermaid under test: ${version}`);
    return { sourceRepo: ROOT, secondRepoPromise: copyAndInstallRepo(true), version };
  }

  const repo = await copyAndInstallRepo(false);
  if (pending.length > 0) {
    log(`  versioning ${pending.length} pending changeset(s): ${pending.join(', ')}`);
    await runAsync('pnpm', ['exec', 'changeset', 'version'], repo);
    log((await runAsync('pnpm', ['-s', 'release:sync-version'], repo)).trim());
  } else log('  no pending changesets: rehearsing the current versions');
  await runAsync('pnpm', ['build'], repo);
  const version = readMermaidVersion(repo);
  log(`  mermaid under test: ${version}`);
  return { sourceRepo: repo, secondRepoPromise: Promise.resolve(repo), version };
}

/** Pack for npm; the tarballs, after the checks on them. */
async function packCopy(repo: string, version: string): Promise<PackedTarball[]> {
  const tarballs = await packAll(repo, { outDir: join(work, 'tarballs') });
  for (const t of tarballs) log(`  packed ${t.name}@${t.version}`);
  await directRec.checkAsync('every tarball has README.md and LICENSE', async () => {
    await pool(tarballs, 8, async (t) => {
      const files = (await runAsync('tar', ['-tzf', t.tarball], work)).split('\n');
      for (const f of ['package/README.md', 'package/LICENSE'])
        assert(files.includes(f), `${t.name} has no ${f.slice(8)}`);
    });
  });
  await directRec.checkAsync('mermaid --version matches package.json', async () => {
    const out = (
      await runAsync('node', [join(repo, 'packages/mermaid/dist/cli.js'), '--version'], repo)
    ).trim();
    assert(out === version, `bin says ${out}`);
  });
  return tarballs;
}

/**
 * `changeset publish` in `repo`, as `pnpm changeset:publish` runs it after the build, against the
 * rehearsal registry: no git tags (the copy is not a repository) and no provenance (no OIDC).
 */
async function changesetPublish(repo: string, npmEnv: Record<string, string>): Promise<void> {
  // A rehearsal must never reach npm: ask pnpm where it would publish before anything is sent.
  const probe = await runAsync(
    'pnpm',
    ['publish', '--dry-run', '--no-git-checks'],
    join(repo, 'packages', 'core'),
    npmEnv
  );
  assert(
    probe.includes(`→ ${registry}`) && !probe.includes('registry.npmjs.org'),
    `pnpm would not publish to ${registry}:\n${probe}`
  );
  const out = await runAsync('pnpm', ['exec', 'changeset', 'publish', '--no-git-tag'], repo, {
    ...npmEnv,
    // Changesets asks npm whether the account needs a one-time password unless it runs in CI.
    CI: 'true',
  });
  const published = out.split('\n').filter((line) => /^🦋 {2}\S+@\d\S*$/.test(line));
  log(`  changeset publish published ${published.length} package(s)`);
}

/** Finish starting Verdaccio and publish the copy's packages to it. */
async function publishLocal(repo: string, tokenPromise: Promise<string>): Promise<LocalRegistry> {
  const token = await tokenPromise;
  const host = registry.replace(/^https?:/, '');
  const npmrc = `registry=${registry}\n${host}:_authToken=${token}\n`;
  const userconfig = join(work, 'npmrc');
  writeFileSync(userconfig, npmrc);
  // pnpm exports `npm_config_registry` (the repo's npmjs) to scripts, which beats any .npmrc.
  // `pnpm publish` reads none of npm's variables: it takes the registry and the file with the
  // token from `pnpm_config_registry` and `pnpm_config_userconfig`.
  const npmEnv = {
    NPM_CONFIG_USERCONFIG: userconfig,
    npm_config_registry: registry,
    pnpm_config_registry: registry,
    pnpm_config_userconfig: userconfig,
    npm_config_cache: join(work, 'npm-cache', 'publish'),
  };
  await changesetPublish(repo, npmEnv);
  return { npmrc, npmEnv };
}

/** Registry state after the first publish (parallel HTTP lookups against Verdaccio). */
async function checkRegistry({ version, tarballs }: Packed): Promise<void> {
  const allNames = ['mermaid', ...tarballs.filter((p) => p.name !== 'mermaid').map((p) => p.name)];
  const tagResults = await pool(allNames, 16, async (name) => ({
    name,
    lookup: await fetchDistTagsSafe(registry, name),
  }));
  const byName = new Map(tagResults.map((r) => [r.name, r.lookup]));

  directRec.check(`mermaid@${DIST_TAG} is the new build`, () => {
    const tags = unwrapTags(byName.get('mermaid')!);
    assert(tags[DIST_TAG] === version, `${DIST_TAG} → ${tags[DIST_TAG]}`);
    return `${DIST_TAG} → ${tags[DIST_TAG]}`;
  });
  for (const t of tarballs.filter((p) => p.name !== 'mermaid'))
    directRec.check(`${t.name} tags`, () => {
      const tags = unwrapTags(byName.get(t.name)!);
      assert(
        tags[DIST_TAG] === t.version,
        `${DIST_TAG} → ${tags[DIST_TAG]}, released ${t.version}`
      );
      return JSON.stringify(tags);
    });
}

/** Installed package names under `dir/node_modules`, sorted and deduplicated. */
async function installedNames(dir: string, npmEnv: Record<string, string>): Promise<string[]> {
  const pkgs = (await runAsync('npm', ['ls', '--all', '--parseable'], dir, npmEnv))
    .split('\n')
    .filter((p) => p.includes('node_modules'))
    .map((p) => p.slice(p.lastIndexOf('node_modules/') + 13));
  return [...new Set(pkgs)].sort();
}

/** Asserts that `dir` installed only `mermaid` and `@mermaid-js/*` packages. */
async function assertNoThirdPartyDeps(dir: string, npmEnv: Record<string, string>): Promise<void> {
  const other = (await installedNames(dir, npmEnv)).filter(
    (p) => p !== 'mermaid' && !p.startsWith('@mermaid-js/')
  );
  assert(other.length === 0, `also installed: ${other.join(', ')}`);
}

/** The "everything" scenario: `npm install mermaid@latest`. */
async function scenarioEverything(
  { version, tarballs }: Packed,
  local: LocalRegistry,
  onFullSize: (size: BundleMetrics) => void
): Promise<{ full: string; rec: Recorder }> {
  const rec = createRecorder(failures);
  const { dir: full, env } = consumer('full', local);
  let fullSize: BundleMetrics = { initial: 0, lazy: 0 };
  try {
    await runAsync(
      'npm',
      ['install', `mermaid@${DIST_TAG}`, '--save-exact', '--no-audit', '--no-fund'],
      full,
      env
    );
    rec.check('package.json pins the exact build', () => {
      const pkg = JSON.parse(readFileSync(join(full, 'package.json'), 'utf8')) as {
        dependencies: Record<string, string>;
      };
      assert(pkg.dependencies.mermaid === version, `mermaid: ${pkg.dependencies.mermaid}`);
    });
    await rec.checkAsync(
      'mermaid installs exactly the package versions just released',
      async () => {
        const tree = JSON.parse(await runAsync('npm', ['ls', '--all', '--json'], full, env)) as {
          dependencies: Record<
            string,
            { version: string; dependencies?: Record<string, { version: string }> }
          >;
        };
        const packed = new Map(tarballs.map((t) => [t.name, t.version]));
        const found = Object.entries(tree.dependencies.mermaid?.dependencies ?? {});
        assert(found.length > 0, 'mermaid has no dependencies in npm ls');
        for (const [name, d] of found)
          assert(
            d.version === packed.get(name),
            `${name}@${d.version}, released ${packed.get(name)}`
          );
        return found.map(([n, d]) => `${n}@${d.version}`).join(', ');
      }
    );
    await rec.checkAsync('no third-party runtime dependencies installed', () =>
      assertNoThirdPartyDeps(full, env)
    );
    for (const node of nodes)
      await rec.checkAsync(`guide snippets on ${node}`, async () =>
        (await runAsync(node, ['full.mjs'], full)).trim()
      );
    await rec.checkAsync('mermaid bin: --format ascii', async () => {
      const out = await runAsync(
        'npx',
        ['mermaid', 'render', 'diagram.mmd', '--format', 'ascii'],
        full,
        env
      );
      assert(out.includes('Ship it'), out);
    });
    await rec.checkAsync('mermaid bin: --format svg', async () => {
      const out = await runAsync(
        'npx',
        ['mermaid', 'render', 'diagram.mmd', '--format', 'svg'],
        full,
        env
      );
      assert(out.startsWith('<svg'), out.slice(0, 200));
    });
    await rec.checkAsync(`npx mermaid@${DIST_TAG} without an install`, async () => {
      const empty = join(work, 'consumers', 'npx');
      mkdirSync(empty, { recursive: true });
      cpSync(join(FIXTURES, 'diagram.mmd'), join(empty, 'diagram.mmd'));
      const out = await runAsync(
        'npx',
        ['--yes', `mermaid@${DIST_TAG}`, 'render', 'diagram.mmd', '--format', 'ascii'],
        empty,
        { ...local.npmEnv, npm_config_cache: join(work, 'npm-cache', 'npx') }
      );
      assert(out.includes('Ship it'), out);
    });
    await rec.checkAsync('browser bundle (esbuild, code split)', async () => {
      fullSize = await bundleSize(full, 'bundle-full.mjs');
      return `initial ${kb(fullSize.initial)}, lazy chunks ${kb(fullSize.lazy)}`;
    });
  } finally {
    onFullSize(fullSize);
  }
  return { full, rec };
}

/** The "base tier" scenario: `@mermaid-js/mermaid-base` + `@mermaid-js/diagram-flowchart`. */
async function scenarioBase(
  local: LocalRegistry,
  fullSizePromise: Promise<BundleMetrics>
): Promise<Recorder> {
  const rec = createRecorder(failures);
  const { dir: base, env } = consumer('base', local);
  await runAsync(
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
    env
  );
  await rec.checkAsync(
    'mermaid-base installs only base, core, shared and the requested diagram',
    async () => {
      const pkgs = await installedNames(base, env);
      const want = [
        '@mermaid-js/core',
        '@mermaid-js/diagram-flowchart',
        '@mermaid-js/mermaid-base',
        '@mermaid-js/shared',
      ];
      assert(JSON.stringify(pkgs) === JSON.stringify(want), `installed: ${pkgs.join(', ')}`);
      return pkgs.join(', ');
    }
  );
  for (const node of nodes)
    await rec.checkAsync(`base snippets on ${node}`, async () =>
      (await runAsync(node, ['base.mjs'], base)).trim()
    );
  const baseSizePromise = bundleSize(base, 'bundle-base.mjs');
  await rec.checkAsync('base browser bundle is smaller than full', async () => {
    const [baseSize, fullSize] = await Promise.all([baseSizePromise, fullSizePromise]);
    const total = (s: BundleMetrics) => s.initial + s.lazy;
    assert(
      total(baseSize) <= total(fullSize),
      `base + flowchart (${kb(total(baseSize))}) is bigger than full (${kb(total(fullSize))})`
    );
    return `base + flowchart ${kb(total(baseSize))}, full ${kb(total(fullSize))}`;
  });
  await rec.checkAsync(
    'mermaid-base published types compile (nodenext, skipLibCheck off)',
    async () => {
      await runAsync(
        process.execPath,
        [join(ROOT, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig-base.json'],
        base
      );
    }
  );
  return rec;
}

/** The "layout-grid" scenario: `mermaid` + `@mermaid-js/layout-grid` registered on demand. */
async function scenarioGrid(local: LocalRegistry): Promise<Recorder> {
  const rec = createRecorder(failures);
  const { dir: grid, env } = consumer('grid', local);
  await runAsync(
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
    env
  );
  await rec.checkAsync('layout-grid brings no third-party runtime dependencies', () =>
    assertNoThirdPartyDeps(grid, env)
  );
  for (const node of nodes)
    await rec.checkAsync(`layout-grid snippets on ${node}`, async () =>
      (await runAsync(node, ['grid.mjs'], grid)).trim()
    );
  return rec;
}

function assertWorkspaceVersionsMatch(
  found: readonly [string, { version: string }][],
  packed: ReadonlyMap<string, string>
): string {
  assert(found.length > 0, 'mermaid-max has no dependencies in npm ls');
  for (const [name, d] of found) {
    const want = packed.get(name);
    if (want !== undefined) assert(d.version === want, `${name}@${d.version}, released ${want}`);
  }
  return found.map(([n, d]) => `${n}@${d.version}`).join(', ');
}

/** The "max tier" scenario: `npm install @mermaid-js/mermaid-max@latest`. */
async function scenarioMax(
  { tarballs }: Packed,
  local: LocalRegistry
): Promise<{ max: string; rec: Recorder }> {
  const rec = createRecorder(failures);
  const { dir: max, env } = consumer('max', local);
  const packed = new Map(tarballs.map((t) => [t.name, t.version]));
  const maxVersion = packed.get('@mermaid-js/mermaid-max')!;
  await runAsync(
    'npm',
    ['install', `@mermaid-js/mermaid-max@${DIST_TAG}`, '--save-exact', '--no-audit', '--no-fund'],
    max,
    env
  );
  rec.check('package.json pins the exact mermaid-max build', () => {
    const pkg = JSON.parse(readFileSync(join(max, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    assert(
      pkg.dependencies['@mermaid-js/mermaid-max'] === maxVersion,
      `mermaid-max: ${pkg.dependencies['@mermaid-js/mermaid-max']}`
    );
  });
  await rec.checkAsync(
    'mermaid-max installs exact workspace package versions just released',
    async () => {
      const tree = JSON.parse(await runAsync('npm', ['ls', '--all', '--json'], max, env)) as {
        dependencies: Record<
          string,
          { version: string; dependencies?: Record<string, { version: string }> }
        >;
      };
      const found = Object.entries(
        tree.dependencies['@mermaid-js/mermaid-max']?.dependencies ?? {}
      );
      return assertWorkspaceVersionsMatch(found, packed);
    }
  );
  for (const node of nodes)
    await rec.checkAsync(`max snippets on ${node}`, async () =>
      (await runAsync(node, ['max.mjs'], max)).trim()
    );
  await rec.checkAsync('max browser bundle keeps plugins and layouts lazy', async () => {
    const size = await bundleSize(max, 'bundle-max.mjs');
    assert(size.lazy > 0, 'expected lazy plugin/layout/diagram chunks');
    return `initial ${kb(size.initial)}, lazy chunks ${kb(size.lazy)}`;
  });
  await rec.checkAsync(
    'mermaid-max and layout-grid published types compile (nodenext, skipLibCheck off)',
    async () => {
      await runAsync(
        process.execPath,
        [join(ROOT, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig-max.json'],
        max
      );
    }
  );
  return { max, rec };
}

/** The "pick your diagrams" scenario: `mermaid/slim` and the flowchart package. */
async function scenarioSlim(
  local: LocalRegistry,
  fullSizePromise: Promise<BundleMetrics>
): Promise<Recorder> {
  const rec = createRecorder(failures);
  const { dir: slim, env } = consumer('slim', local);
  await runAsync(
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
    env
  );
  for (const node of nodes)
    await rec.checkAsync(`slim snippets on ${node}`, async () =>
      (await runAsync(node, ['slim.mjs'], slim)).trim()
    );
  const slimBundlesPromise = Promise.all([
    bundleSize(slim, 'bundle-slim.mjs'),
    bundleSize(slim, 'bundle-api-only.mjs'),
  ]);
  await rec.checkAsync('browser bundle holds only the diagrams passed in', async () => {
    const [[withFlow, apiOnly], fullSize] = await Promise.all([
      slimBundlesPromise,
      fullSizePromise,
    ]);
    const total = (s: BundleMetrics) => s.initial + s.lazy;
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
  await rec.checkAsync('published types compile (nodenext, skipLibCheck off)', async () => {
    await runAsync(
      process.execPath,
      [join(ROOT, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json'],
      slim
    );
  });
  return rec;
}

/** The "editor adapters" scenario (#174). */
async function scenarioAdapters({ tarballs }: Packed, local: LocalRegistry): Promise<Recorder> {
  const rec = createRecorder(failures);
  const { dir: editors, env } = consumer('adapters', local);
  cpSync(ADAPTER_FIXTURES, editors, { recursive: true });
  await runAsync(
    'npm',
    [
      'install',
      ...ADAPTERS.map((a) => `${a}@${DIST_TAG}`),
      ...FACET_PEERS.map((name) => `${name}@${DIST_TAG}`),
      '--save-exact',
      '--no-audit',
      '--no-fund',
    ],
    editors,
    env
  );
  for (const c of adapterChecks(editors, {
    tarballs: new Map(tarballs.map((t) => [t.name, t.tarball])),
    tsc: join(ROOT, 'node_modules/typescript/bin/tsc'),
  }))
    await rec.checkAsync(c.name, async () => c.run());
  return rec;
}

/** The second release: a flowchart-only changeset, and an upgrade of the "everything" and "max" installs. */
async function secondRelease(
  { secondRepoPromise, tarballs }: Packed,
  { npmEnv }: LocalRegistry,
  full: string,
  max: string
): Promise<void> {
  const repo = await secondRepoPromise;
  const before = new Map(tarballs.map((t) => [t.name, t.version]));
  writeFileSync(
    join(repo, '.changeset', 'rehearsal-flowchart.md'),
    "---\n'@mermaid-js/diagram-flowchart': patch\n---\n\nRehearsal: a flowchart fix\n"
  );
  await runAsync('pnpm', ['exec', 'changeset', 'version'], repo);
  await runAsync('pnpm', ['-s', 'release:sync-version'], repo);
  await runAsync('pnpm', ['build'], repo);
  const second = await packAll(repo, { outDir: join(work, 'tarballs-2') });
  await changesetPublish(repo, npmEnv);
  const tags = await pool(second, 16, async (t) => ({
    ...t,
    latest: unwrapTags(await fetchDistTagsSafe(registry, t.name))[DIST_TAG],
  }));
  directRec.check('versions and publishes only the bumped packages', () => {
    const want = withDependents(
      publishedPackages(repo).map((p) => p.manifest),
      '@mermaid-js/diagram-flowchart'
    );
    const bumped = second.filter((t) => before.get(t.name) !== t.version).map((t) => t.name);
    assert(
      JSON.stringify([...bumped].sort((a, b) => a.localeCompare(b))) === JSON.stringify(want),
      `bumped ${bumped.join(', ')}`
    );
    for (const t of tags)
      assert(t.latest === t.version, `${t.name}: ${DIST_TAG} → ${t.latest}, want ${t.version}`);
    const kept = second.length - bumped.length;
    return `published ${bumped.map((n) => `${n}@${second.find((t) => t.name === n)!.version}`).join(', ')}; ${kept} unchanged`;
  });

  const installed = (dir: string, name: string) =>
    (
      JSON.parse(readFileSync(join(dir, 'node_modules', name, 'package.json'), 'utf8')) as {
        version: string;
      }
    ).version;
  const now = new Map(second.map((t) => [t.name, t.version]));

  const fullUpgrade = createRecorder(failures);
  const maxUpgrade = createRecorder(failures);
  await Promise.all([
    (async () => {
      await fullUpgrade.checkAsync(
        'an upgrade picks up the new flowchart and keeps core and mermaid-base',
        async () => {
          await runAsync(
            'npm',
            ['install', `mermaid@${DIST_TAG}`, '--save-exact', '--no-audit', '--no-fund'],
            full,
            { ...npmEnv, npm_config_cache: join(work, 'npm-cache', 'full') }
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
        }
      );
      await fullUpgrade.checkAsync('guide snippets after the upgrade', async () =>
        (await runAsync(nodes[0]!, ['full.mjs'], full)).trim()
      );
    })(),
    (async () => {
      await maxUpgrade.checkAsync(
        'a mermaid-max upgrade picks up the new flowchart and keeps core, base and layout-grid',
        async () => {
          await runAsync(
            'npm',
            [
              'install',
              `@mermaid-js/mermaid-max@${DIST_TAG}`,
              '--save-exact',
              '--no-audit',
              '--no-fund',
            ],
            max,
            { ...npmEnv, npm_config_cache: join(work, 'npm-cache', 'max') }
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
      await maxUpgrade.checkAsync('max snippets after the upgrade', async () =>
        (await runAsync(nodes[0]!, ['max.mjs'], max)).trim()
      );
    })(),
  ]);
  fullUpgrade.flush();
  maxUpgrade.flush();
}

async function main(): Promise<void> {
  log(`Rehearsal in ${work}`);
  // Start Verdaccio right away so its startup overlaps with build/pack; capture `proc` before any await.
  const started = startVerdaccio(join(work, 'verdaccio'), port, registry);
  verdaccio = started.proc;
  started.ready.catch(() => undefined);

  step('Version and build a copy of the working tree, as a release does');
  const { sourceRepo, secondRepoPromise, version } = await prepareRepos();
  bgWork = secondRepoPromise.catch(() => undefined);

  step('Pack for npm (release-version, exact-range and workspace-leak gates)');
  const packed: Packed = {
    secondRepoPromise,
    version,
    tarballs: await packCopy(sourceRepo, version),
  };

  step(`Publish to a local Verdaccio (${registry}), tag ${DIST_TAG}`);
  const local = await publishLocal(sourceRepo, started.ready);

  step('Registry state');
  await checkRegistry(packed);

  let resolveFullSize!: (size: BundleMetrics) => void;
  const fullSizePromise = new Promise<BundleMetrics>((r) => {
    resolveFullSize = r;
  });

  const [everything, baseRec, slimRec, gridRec, maxRes, adaptersRec] = await allSettledOrThrow([
    scenarioEverything(packed, local, resolveFullSize),
    scenarioBase(local, fullSizePromise),
    scenarioSlim(local, fullSizePromise),
    scenarioGrid(local),
    scenarioMax(packed, local),
    scenarioAdapters(packed, local),
  ]);

  everything.rec.flush(`Scenario "everything": npm install mermaid@${DIST_TAG}`);
  baseRec.flush('Scenario "base tier": @mermaid-js/mermaid-base + @mermaid-js/diagram-flowchart');
  slimRec.flush('Scenario "pick your diagrams": mermaid/slim + @mermaid-js/diagram-flowchart');
  gridRec.flush('Scenario "layout-grid": mermaid + @mermaid-js/layout-grid');
  maxRes.rec.flush(`Scenario "max tier": npm install @mermaid-js/mermaid-max@${DIST_TAG}`);
  adaptersRec.flush('Scenario "editor adapters": the CodeMirror and Monaco adapters (#174)');

  step(
    'Second release: a flowchart-only changeset ships flowchart and its dependents (mermaid, mermaid-max, language-*), nothing else'
  );
  await secondRelease(packed, local, everything.full, maxRes.max);
}

try {
  await main();
} catch (e) {
  failures.push('rehearsal aborted');
  log(`\n✘ ${(e as Error).message}`);
} finally {
  stopVerdaccio(verdaccio);
  await bgWork;
  if (args.flag('keep')) log(`\nKept ${work}`);
  else rmSync(work, { recursive: true, force: true });
}

if (failures.length > 0) {
  log(`\n${failures.length} check(s) failed: ${failures.join('; ')}`);
  process.exit(1);
}
log('\nAll checks passed. Nothing was published to npm.');
