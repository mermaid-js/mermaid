import packageJson from '../../mermaid/package.json' with { type: 'json' };

/** The oldest major version whose docs are still served, under `/v10/`. */
export const FIRST_LEGACY_MAJOR = 10;

/** Only the GitHub Pages deploy of mermaid.js.org serves the older versions. */
export const LEGACY_DOCS_ORIGIN = 'https://mermaid.js.org/';

/**
 * Every major below the one `version` belongs to, newest first. The publish workflow builds each
 * from its latest release tag (`scripts/resolveLegacyVersions.ts`), so a new major moves the
 * previous one under `/v<major>/` with no change here.
 */
export const legacyMajorsFor = (version: string): number[] => {
  const majors: number[] = [];
  for (let major = Number.parseInt(version, 10) - 1; major >= FIRST_LEGACY_MAJOR; major--) {
    majors.push(major);
  }
  return majors;
};

export const legacyMajors: number[] = legacyMajorsFor(packageJson.version);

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
