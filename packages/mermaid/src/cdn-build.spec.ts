/**
 * The standard CDN build (D912, amending D162; D163): the real esbuild build into a temporary
 * directory. The browser behaviour (standalone IIFE over HTTP & file://, lazy ESM, `cdnBase`,
 * plugin queue) is in e2e/platform/cdn.spec.ts.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  buildCdn,
  closureGzip,
  CORE_FILE,
  ESM_FILE,
  ESM_PLAIN_FILE,
  IIFE_FILE,
  IIFE_PLAIN_FILE,
  type CdnBuild,
} from '../scripts/cdn-build.ts';
import { DETECTORS } from '@mermaid-js/mermaid-base/internal';
import { FIRST_PARTY } from './generated/registry.gen.ts';

const budget = JSON.parse(
  readFileSync(new URL('../size-budget.json', import.meta.url), 'utf8')
) as { core: { gzipBytes: number } };
const ids = [...new Set(DETECTORS.flatMap((d) => (d.id ? [d.id] : [])))];
/** Plugin id → the package directory chunks are named after (`quadrantChart` → `diagram-quadrant`). */
const packageDir = new Map<string, string>();
/** mermaid's own dependencies: the build bundles a `./language` entry of these only. */
const dependencies = new Set(
  Object.keys(
    (
      JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
        dependencies: Record<string, string>;
      }
    ).dependencies
  )
);
/**
 * The plugin ids whose package has a `./language` source entry, as `languageEntries()` in
 * `scripts/cdn-build.ts` finds them: every registered diagram's.
 */
const withLanguage = new Set<string>();
for (const dir of readdirSync(new URL('../../', import.meta.url))) {
  if (!dir.startsWith('diagram-')) continue;
  const pkg = JSON.parse(
    readFileSync(new URL(`../../${dir}/package.json`, import.meta.url), 'utf8')
  ) as {
    name: string;
    mermaid?: { id?: string };
    exports?: Record<string, Record<string, string> | undefined>;
  };
  if (!pkg.mermaid?.id) continue;
  packageDir.set(pkg.mermaid.id, dir);
  if (dependencies.has(pkg.name) && pkg.exports?.['./language']?.['mermaid-source'])
    withLanguage.add(pkg.mermaid.id);
}
const chunk = (id: string) => `chunks/${packageDir.get(id) ?? `diagram-${id}`}`;
let out: CdnBuild;

beforeAll(async () => {
  out = await buildCdn(mkdtempSync(join(tmpdir(), 'mermaid-cdn-')));
  console.log(
    `CDN build: ${ESM_FILE} closure ${out.esmClosureGzip} B gz, ${IIFE_FILE} ${out.iifeGzip} B gz`
  );
}, 60_000);

const file = (path: string) => out.files.find((f) => f.path === path);
const read = (path: string) => readFileSync(join(out.outdir, path), 'utf8');
/** `root` and every file it imports statically, transitively. */
function staticClosure(root: string = ESM_FILE): Set<string> {
  const seen = new Set<string>();
  const visit = (p: string): void => {
    if (seen.has(p)) return;
    seen.add(p);
    for (const i of file(p)?.imports ?? []) visit(i);
  };
  visit(root);
  return seen;
}

describe('the CDN build (D912, amending D162)', () => {
  it('emits all five v12 CDN filenames', () => {
    for (const name of [IIFE_PLAIN_FILE, IIFE_FILE, ESM_PLAIN_FILE, ESM_FILE, CORE_FILE]) {
      expect(existsSync(join(out.outdir, name)), name).toBe(true);
      expect(file(name), name).toBeDefined();
    }
  });

  it('gives every first-party diagram, its ascii and language entries a stable chunk', () => {
    for (const id of ids) {
      expect(file(`${chunk(id)}.mjs`), id).toBeDefined();
      expect(file(`chunks/esm/${packageDir.get(id) ?? `diagram-${id}`}.mjs`), id).toBeDefined();
      if (withLanguage.has(id)) expect(file(`${chunk(id)}-language.mjs`), id).toBeDefined();
    }
    // Every registered diagram except zenuml (SVG-only) exports `./language`.
    expect(ids.filter((id) => !withLanguage.has(id))).toEqual(['zenuml']);
    for (const id of DETECTORS.filter((d) => d.formats?.includes('ascii')).map((d) => d.id))
      expect(file(`${chunk(id!)}-ascii.mjs`), id).toBeDefined();
    expect(file('chunks/core-theme-specs-dark.mjs')).toBeDefined();
  });

  it('keeps diagrams, text output and other themes out of the ESM entries static closures', () => {
    const seenMin = staticClosure(ESM_FILE);
    expect(
      [...seenMin].filter((p) => !/^(?:mermaid\.esm\.min\.mjs|chunks\/chunk-)/.test(p))
    ).toEqual([]);
    const entriesMin = new Set([...seenMin].map((p) => file(p)?.entryPoint).filter(Boolean));
    expect(entriesMin).toEqual(new Set(['packages/mermaid/src/cdn.ts']));

    const seenPlain = staticClosure(ESM_PLAIN_FILE);
    expect(
      [...seenPlain].filter((p) => !/^(?:mermaid\.esm\.mjs|chunks\/esm\/chunk-)/.test(p))
    ).toEqual([]);
    const entriesPlain = new Set([...seenPlain].map((p) => file(p)?.entryPoint).filter(Boolean));
    expect(entriesPlain).toEqual(new Set(['packages/mermaid/src/cdn.ts']));
    expect(read(ESM_PLAIN_FILE).length).toBeGreaterThan(read(ESM_FILE).length);
  });

  it('loads source-preserving tag styling with the treeView text renderer', () => {
    const hasScanner = (entry: string) =>
      [...staticClosure(entry)].some((path) =>
        read(path).includes('// core/src/text/label-tags.ts')
      );
    expect(hasScanner(ESM_PLAIN_FILE)).toBe(false);
    expect(hasScanner('chunks/esm/diagram-treeview.mjs')).toBe(false);
    expect(hasScanner('chunks/esm/diagram-treeview-ascii.mjs')).toBe(true);
  });

  it.each([
    [ESM_FILE, 'chunks/'],
    [ESM_PLAIN_FILE, 'chunks/esm/'],
  ])('starts exactly each diagram’s static dependencies with its entry in %s', (entry, dir) => {
    const initial = staticClosure(entry);
    const code = read(entry);
    for (const id of ids) {
      const root = dir + packageDir.get(id)! + '.mjs';
      const deps = [...staticClosure(root)]
        .filter((p) => p !== root && !initial.has(p))
        .map((p) => p.slice(dir.length));
      // Every list belongs to its own loader. An optional backend or a theme must stay lazy.
      expect(deps.length, id).toBeGreaterThan(0);
      const loader = code.slice(code.indexOf(JSON.stringify(root)));
      expect(loader.split(']', 1)[0] + ']', id).toContain(JSON.stringify(deps));
    }
  });

  it.each([
    [ESM_FILE, 'chunks/'],
    [ESM_PLAIN_FILE, 'chunks/esm/'],
  ])('starts the stable mirror fallback only for graph plugins in %s', async (entry, dir) => {
    const code = read(entry);
    const fallback = 'mermaid-base-layered.mjs';
    expect(file(dir + fallback)).toBeDefined();
    for (const { id, load } of FIRST_PARTY) {
      if (!id || !load) continue;
      const root = dir + packageDir.get(id)! + '.mjs';
      const loader = code.slice(code.indexOf(JSON.stringify(root)));
      const afterDeps = loader.slice(loader.indexOf(']') + 1);
      expect(afterDeps.startsWith(`,${JSON.stringify([fallback])}`), id).toBe(
        (await load()).layoutKind === 'graph'
      );
    }
  });

  it('loads every lazy chunk from cdnBase, never relative to the importing file', () => {
    expect(out.files.filter((f) => f.lazy.length > 0)).toEqual([]);
    const entryMin = [...new Set([ESM_FILE, ...(file(ESM_FILE)?.imports ?? [])])]
      .map(read)
      .join('');
    expect(entryMin).toContain('"chunks/diagram-flowchart.mjs"');
    // The base lives in the build (cdn-base.ts), never on the page.
    expect(entryMin).not.toContain('Symbol.for(');
    const entryPlain = [...new Set([ESM_PLAIN_FILE, ...(file(ESM_PLAIN_FILE)?.imports ?? [])])]
      .map(read)
      .join('');
    expect(entryPlain).toContain('"chunks/esm/diagram-flowchart.mjs"');
    const manifest = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8')
    ) as Record<string, string>;
    // A bare package URL (unpkg, jsDelivr) serves the classic single-file bundle, as in v12.
    expect([manifest.unpkg, manifest.jsdelivr]).toEqual([
      `./dist/${IIFE_FILE}`,
      `./dist/${IIFE_FILE}`,
    ]);
  });

  // A browser cannot use the Node-only autoloader (D589, D590): the unsupported-diagram hint
  // names only registerPlugins, and the Node clause is compiled out.
  it('names only registerPlugins in the unsupported-diagram hint', () => {
    const closure = [...staticClosure()].map(read).join('');
    expect(closure).toContain('register it with registerPlugins.`');
    expect(closure).not.toContain('plugin-autoload');
  });

  it('ships self-contained classic IIFE files with third-party notices and no external loads (D912)', () => {
    for (const name of [IIFE_PLAIN_FILE, IIFE_FILE]) {
      expect(file(name), name).toMatchObject({ imports: [], lazy: [] });
      const text = read(name);
      const bannerEnd = text.indexOf('*/');
      expect(bannerEnd, `${name} should start with a legal notice banner`).toBeGreaterThan(0);
      const banner = text.slice(0, bannerEnd + 2);
      const code = text.slice(bannerEnd + 2);
      expect(code.includes(ESM_FILE), `${name} code must not reference ${ESM_FILE}`).toBe(false);
      expect(code.includes('chunks/diagram-'), `${name} code must not reference chunks/`).toBe(
        false
      );
      expect(/\bimport\s*\(/.test(code), `${name} code must have no dynamic import()`).toBe(false);
      // Third-party notices stay inside the standalone classic bundles.
      for (const notice of [
        'd3-sankey',
        'd3-hierarchy',
        'venn.js',
        '@braintree/sanitize-url',
        'BSD 3-Clause License',
        'ISC License',
      ]) {
        expect(banner.includes(notice), `${name} banner should credit ${notice}`).toBe(true);
      }
    }
    expect(read(IIFE_PLAIN_FILE).length).toBeGreaterThan(read(IIFE_FILE).length);
  });

  it('ships mermaid.core.mjs as a thin ESM re-export of ./index.js', () => {
    const coreText = read(CORE_FILE);
    expect(coreText).toContain("export * from './index.js';");
    expect(coreText).toContain("export { default } from './index.js';");
  });

  it('keeps the ESM entry and its static imports within the core budget (R-PERF-8)', () => {
    expect(out.esmClosureGzip).toBe(closureGzip(out.files, ESM_FILE));
    expect(out.esmClosureGzip).toBeLessThanOrEqual(budget.core.gzipBytes);
  });

  it('ships no .map files and no sourceMappingURL comments (mermaid-js/mermaid-v13#1718)', () => {
    const written = filesUnder(out.outdir);
    expect(written.length).toBeGreaterThan(0);
    expect(written.filter((p) => p.endsWith('.map'))).toEqual([]);
    expect(written.filter((p) => read(p).includes('sourceMappingURL'))).toEqual([]);
  });

  // The theme vocabulary inventory (`THEME_VARIABLES`, with its `usedBy` lists) is for tools and
  // specs; the runtime reads the generated alias table. Any spread or side effect in it pulls
  // the whole inventory back into core (R-PERF-8).
  it('keeps the theme vocabulary inventory out of the ESM entry static closure', () => {
    const seen = staticClosure();
    for (const p of seen) expect(read(p), p).not.toMatch(/\busedBy\b/);
  });

  // The diagram packages' own theme variables (spec #414, D331) load with their diagram chunk.
  // Core's sources never name one (`tools/gen-config/src/theme-direction.spec.ts`); this checks
  // the built closure, so a name that reaches core through a dependency, a generated file or a
  // re-export fails too (R-PERF-8).
  it('keeps every diagram package theme variable out of the ESM entry static closure', async () => {
    const names = await packageThemeNames();
    expect(new Set(names.values()).size).toBeGreaterThanOrEqual(12);
    const closure = [...staticClosure()].map((p) => [p, read(p)] as const);
    const found = (owners: ReadonlyMap<string, string>) =>
      closure.flatMap(([p, text]) =>
        namesIn(text, [...owners.keys()]).map((n) => `${p}: ${n} (${owners.get(n)})`)
      );
    expect(found(names)).toEqual([]);
    // Planted: `arrowheadGap` is a shared row (flowchart and state read it), so it is in core.
    const planted = found(new Map([...names, ['arrowheadGap', 'planted']]));
    expect(planted.length).toBeGreaterThan(0);
    for (const f of planted) expect(f).toMatch(/: arrowheadGap \(planted\)$/);
  });
});

/** Every name in a diagram package's `src/theme/vocabulary.ts`, with the package owning it. */
async function packageThemeNames(): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const packages = fileURLToPath(new URL('../../', import.meta.url));
  for (const dir of readdirSync(packages).filter((d) => d.startsWith('diagram-'))) {
    const path = join(packages, dir, 'src/theme/vocabulary.ts');
    if (!existsSync(path)) continue;
    const { THEME_VARIABLES } = (await import(path)) as {
      THEME_VARIABLES: Readonly<Record<string, unknown>>;
    };
    for (const name of Object.keys(THEME_VARIABLES)) names.set(name, dir);
  }
  return names;
}

/** Every file under `dir`, relative to it, with `/` separators. */
function filesUnder(dir: string, prefix = ''): string[] {
  return readdirSync(join(dir, prefix), { withFileTypes: true }).flatMap((entry) => {
    const path = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    return entry.isDirectory() ? filesUnder(dir, path) : [path];
  });
}

/** The names that occur in `text` as a whole word, in the order given. */
function namesIn(text: string, names: readonly string[]): string[] {
  return names.filter((n) => new RegExp(`(?<![\\w$])${n}(?![\\w$])`).test(text));
}
