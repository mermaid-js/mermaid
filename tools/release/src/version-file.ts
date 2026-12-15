/**
 * `packages/mermaid/src/version.ts` and `packages/mermaid-base/src/version.ts` hold the package
 * version that the error image, `data-mermaid-version`, the `info` diagram and `mermaid --version`
 * report. `changeset version` bumps only package.json, so the release workflow runs
 * `pnpm release:sync-version` right after it (`parity.spec` and `index.spec` check they agree).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const COMMENT =
  '/** The package version, written as `data-mermaid-version`. Keep in step with package.json. */';

export const VERSION_PACKAGES = ['mermaid', 'mermaid-base'] as const;

export const versionSource = (version: string): string =>
  `${COMMENT}\nexport const VERSION = '${version}';\n`;

export interface SyncedVersion {
  readonly pkg: string;
  readonly version: string;
  readonly changed: boolean;
}

/** Writes `src/version.ts` from `package.json` for `dir` under `packages/`. */
export function syncPackageVersion(root: string, dir: string): SyncedVersion {
  const pkg = join(root, 'packages', dir);
  const { version } = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8')) as {
    version: string;
  };
  const file = join(pkg, 'src', 'version.ts');
  const want = versionSource(version);
  if (readFileSync(file, 'utf8') === want) return { pkg: dir, version, changed: false };
  writeFileSync(file, want);
  return { pkg: dir, version, changed: true };
}

/** Writes every `version.ts` in {@link VERSION_PACKAGES} from its `package.json`. */
export function syncVersionFiles(root: string): SyncedVersion[] {
  return VERSION_PACKAGES.map((dir) => syncPackageVersion(root, dir));
}
