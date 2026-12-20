/**
 * `packages/mermaid/src/version.ts` and `packages/mermaid-base/src/version.ts` hold the package
 * version that the error image, `data-mermaid-version`, the `info` diagram and `mermaid --version`
 * report, and `packages/docs/public/v13-demo/site-data.json` holds the published v13 version that
 * the `/v13/` comparison demo loads from CDN. `changeset version` bumps only package.json, so the
 * release workflow runs `pnpm release:sync-version` right after it (`parity.spec`, `index.spec`
 * and `version-file.spec` check they agree).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const COMMENT =
  '/** The package version, written as `data-mermaid-version`. Keep in step with package.json. */';

export const VERSION_PACKAGES = ['mermaid', 'mermaid-base'] as const;
export const DOCS_DEMO_DATA_PATH = 'packages/docs/public/v13-demo/site-data.json';

const DOCS_V13_VERSION_RE = /("versions"\s*:\s*\{[^}]*"v13"\s*:\s*")[^"]+(")/;

export const versionSource = (version: string): string =>
  `${COMMENT}\nexport const VERSION = '${version}';\n`;

/** Replaces `versions.v13` in `site-data.json` without reformatting the rest of the file. */
export function updateDocsDemoVersion(content: string, version: string): string {
  // Strip build metadata (e.g. Netlify's `+sha` from scripts/editor.bash): the CDN iframe loads
  // published npm versions, which never carry `+` suffixes.
  const releaseVersion = version.split('+')[0]!;
  if (!DOCS_V13_VERSION_RE.test(content)) {
    throw new Error(`Could not find versions.v13 in ${DOCS_DEMO_DATA_PATH}`);
  }
  return content.replace(DOCS_V13_VERSION_RE, `$1${releaseVersion}$2`);
}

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

/** Updates `versions.v13` in `packages/docs/public/v13-demo/site-data.json` from `mermaid`. */
export function syncDocsDemoVersion(root: string): SyncedVersion | undefined {
  const file = join(root, DOCS_DEMO_DATA_PATH);
  if (!existsSync(file)) return undefined;
  const { version } = JSON.parse(
    readFileSync(join(root, 'packages', 'mermaid', 'package.json'), 'utf8')
  ) as { version: string };
  const releaseVersion = version.split('+')[0]!;
  const current = readFileSync(file, 'utf8');
  const want = updateDocsDemoVersion(current, releaseVersion);
  if (current === want) return { pkg: 'docs', version: releaseVersion, changed: false };
  writeFileSync(file, want);
  return { pkg: 'docs', version: releaseVersion, changed: true };
}
