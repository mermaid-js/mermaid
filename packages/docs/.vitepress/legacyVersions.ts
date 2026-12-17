import legacyVersions from './legacyVersions.json' with { type: 'json' };

/**
 * An older major version whose docs are built from its latest release tag and served under
 * `/v<major>/` next to the latest docs. `.github/workflows/publish-docs.yml` reads the same
 * file: the tag is the newest `<tagPrefix><major>.x.y` (`mermaid@` unless set), `prepare` runs
 * in that tag's checkout, VitePress then builds `vitepressDir`, and each `copy` entry copies a
 * folder of the tag into the output.
 */
export interface LegacyVersion {
  major: number;
  tagPrefix?: string;
  prepare: string;
  vitepressDir: string;
  copy?: Record<string, string>;
}

/** Only the GitHub Pages deploy of mermaid.js.org serves the older versions. */
export const LEGACY_DOCS_ORIGIN = 'https://mermaid.js.org/';

export const legacyMajors: number[] = (legacyVersions as LegacyVersion[])
  .map(({ major }) => major)
  .sort((a, b) => b - a);

/**
 * Where the older versions live, as seen from a site deployed at `siteUrl`. A build for
 * mermaid.js.org links within its own host, so the links also work when that build is served
 * locally or from a preview. Every other deploy links to mermaid.js.org.
 */
const legacyDocsRoot = (siteUrl: string): string =>
  siteUrl === LEGACY_DOCS_ORIGIN ? new URL(siteUrl).pathname : LEGACY_DOCS_ORIGIN;

export const legacyDocsUrl = (major: number, siteUrl: string, path = ''): string =>
  `${legacyDocsRoot(siteUrl)}v${major}/${path.replace(/^\//, '')}`;

/**
 * The page at `path` (relative to the site base) in an older version, or `undefined` when the
 * path is already inside one of them: GitHub Pages answers every missing page with the root
 * `404.html`, including those under `/v<major>/`.
 */
export const legacyPageUrl = (major: number, siteUrl: string, path: string): string | undefined => {
  const relative = path.replace(/^\//, '');
  if (legacyMajors.some((legacy) => relative.startsWith(`v${legacy}/`))) {
    return undefined;
  }
  return legacyDocsUrl(major, siteUrl, relative);
};
