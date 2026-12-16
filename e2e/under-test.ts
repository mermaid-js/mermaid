/**
 * What an e2e suite of the test plan (mermaid-js/mermaid-v13#1636) tests: the repository's
 * source (the default), or the published packages installed in a folder named by
 * `MERMAID_UNDER_TEST`, for example `MERMAID_UNDER_TEST=~/mermaid-v13-beta-test` after
 * `npm install mermaid@v13-beta` there. Used by `e2e/plugins-absent/`, `e2e/api-compat/` and
 * `e2e/dynamic-features/`.
 * Each target writes its own report folder, so the results of the two never mix.
 */
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Plugin } from 'esbuild';

const raw = process.env.MERMAID_UNDER_TEST?.trim();

/** The folder whose `node_modules` holds the packages under test, or undefined for the source. */
export const INSTALLED_DIR = raw ? resolve(raw.replace(/^~(?=\/|$)/, homedir())) : undefined;

/**
 * The version of each of `packages` installed in `INSTALLED_DIR`, or undefined when the suite
 * tests the source. Fails when one is missing, naming the npm install that adds it.
 */
export function installedVersions(
  packages: readonly string[]
): Readonly<Record<string, string>> | undefined {
  if (!INSTALLED_DIR) return undefined;
  const versions: Record<string, string> = {};
  const missing: string[] = [];
  for (const name of packages) {
    const file = join(INSTALLED_DIR, 'node_modules', name, 'package.json');
    if (existsSync(file))
      versions[name] = (JSON.parse(readFileSync(file, 'utf8')) as { version: string }).version;
    else missing.push(name);
  }
  if (missing.length > 0)
    throw new Error(
      `MERMAID_UNDER_TEST=${INSTALLED_DIR}: not installed there: ${missing.join(', ')}. ` +
        `Install them with npm, for example \`npm install --save-exact ${missing.map((m) => `${m}@v13-beta`).join(' ')}\`.`
    );
  return versions;
}

const git = (args: string): string =>
  execSync(`git ${args}`, { cwd: import.meta.dirname })
    .toString()
    .trim();

/** One line naming what was tested, for a report. */
export function targetLabel(versions: Readonly<Record<string, string>> | undefined): string {
  return versions
    ? `mermaid@${versions.mermaid} from npm`
    : `source, ${git('rev-parse --abbrev-ref HEAD')}@${git('rev-parse --short HEAD')}`;
}

/** A suite's report folder: `report/` for the source, `report-<mermaid version>/` for installed packages. */
export function reportDir(
  suiteDir: string,
  versions: Readonly<Record<string, string>> | undefined
): string {
  return join(suiteDir, versions ? `report-${versions.mermaid}` : 'report');
}

/**
 * The npm package that ships each source entry a suite's page imports, by the entry's path
 * from the repository root.
 */
export const SOURCE_TO_PACKAGE: Readonly<Record<string, string>> = {
  'packages/mermaid/src/index.ts': 'mermaid',
  'packages/layout-elk/src/index.ts': '@mermaid-js/layout-elk',
  'packages/layout-grid/src/index.ts': '@mermaid-js/layout-grid',
  'packages/layout-tidy-tree/src/index.ts': '@mermaid-js/layout-tidy-tree',
  'packages/plugin-hand-drawn/src/index.ts': '@mermaid-js/plugin-hand-drawn',
  'packages/plugin-html-labels/src/index.ts': '@mermaid-js/plugin-html-labels',
  'packages/plugin-icons/src/index.ts': '@mermaid-js/plugin-icons',
  'packages/plugin-interactions/src/index.ts': '@mermaid-js/plugin-interactions',
  'packages/plugin-math/src/index.ts': '@mermaid-js/plugin-math',
};

/**
 * esbuild options that bundle a page's source imports from the target: the source through
 * each workspace package's `mermaid-source` export, or, with `MERMAID_UNDER_TEST`, the
 * published package installed there in place of each entry of `SOURCE_TO_PACKAGE`.
 */
export function pageBuildOptions(): { conditions: string[]; plugins: Plugin[] } {
  const dir = INSTALLED_DIR;
  if (!dir) return { conditions: ['mermaid-source'], plugins: [] };
  const plugin: Plugin = {
    name: 'installed-packages',
    setup(build) {
      build.onResolve({ filter: /\/packages\/[^/]+\/src\/index\.ts$/ }, async (args) => {
        const key = Object.keys(SOURCE_TO_PACKAGE).find((k) => args.path.endsWith(k));
        if (!key) return undefined;
        const found = await build.resolve(SOURCE_TO_PACKAGE[key], {
          resolveDir: dir,
          kind: args.kind,
        });
        if (found.errors.length > 0) return { errors: found.errors };
        return { path: found.path };
      });
    },
  };
  return { conditions: [], plugins: [plugin] };
}
