import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

export const MERMAID_JS_ORG_ORIGIN = 'https://mermaid.js.org';
export const MIN_ARCHIVED_MAJOR = 10;
export const POST_PROCESS_VERSION = '1';

const STABLE_TAG_RE = /^(mermaid@|v)(\d+)\.(\d+)\.(\d+)$/;

/**
 * Extracts the integer major version from a semver string (including prereleases, build metadata, or leading `v`).
 * @param {string} version
 * @returns {number}
 */
export function parseMajorVersion(version) {
  const match = /^v?(\d+)\.\d+\.\d+(?:[-+].*)?$/.exec(version.trim());
  if (!match) {
    throw new Error(`Invalid version string: "${version}"`);
  }
  return Number(match[1]);
}

/**
 * Lists all archived major versions below `currentVersion` down to `minMajor`, newest first.
 * @param {string} currentVersion
 * @param {number} [minMajor]
 * @returns {number[]}
 */
export function getArchivedMajors(currentVersion, minMajor = MIN_ARCHIVED_MAJOR) {
  const currentMajor = parseMajorVersion(currentVersion);
  /** @type {number[]} */
  const majors = [];
  for (let major = currentMajor - 1; major >= minMajor; major -= 1) {
    majors.push(major);
  }
  return majors;
}

/**
 * Finds the highest stable release tag for a given major version across both `mermaid@X.Y.Z` and `vX.Y.Z` tag conventions.
 * @param {readonly string[]} tags
 * @param {number} major
 * @returns {{ tag: string; version: string } | undefined}
 */
export function resolveLatestTagForMajor(tags, major) {
  /** @type {{ tag: string; version: string; minor: number; patch: number; prefixRank: number } | undefined} */
  let best;

  for (const rawTag of tags) {
    const tag = rawTag.trim();
    const match = STABLE_TAG_RE.exec(tag);
    if (!match) continue;
    const [, prefix, majorStr, minorStr, patchStr] = match;
    if (Number(majorStr) !== major) continue;

    const minor = Number(minorStr);
    const patch = Number(patchStr);
    const prefixRank = prefix === 'mermaid@' ? 1 : 0;

    if (
      !best ||
      minor > best.minor ||
      (minor === best.minor && patch > best.patch) ||
      (minor === best.minor && patch === best.patch && prefixRank > best.prefixRank)
    ) {
      best = {
        tag,
        version: `${major}.${minor}.${patch}`,
        minor,
        patch,
        prefixRank,
      };
    }
  }

  return best ? { tag: best.tag, version: best.version } : undefined;
}

/**
 * Resolves archived version descriptors for all majors below `currentVersion` that have a stable git tag.
 * @param {readonly string[]} tags
 * @param {string} currentVersion
 * @param {number} [minMajor]
 */
export function resolveArchivedVersions(tags, currentVersion, minMajor = MIN_ARCHIVED_MAJOR) {
  const majors = getArchivedMajors(currentVersion, minMajor);
  return majors.flatMap((major) => {
    const resolved = resolveLatestTagForMajor(tags, major);
    if (!resolved) return [];
    const path = `/v${major}/`;
    return [
      {
        major,
        version: resolved.version,
        tag: resolved.tag,
        path,
        url: `${MERMAID_JS_ORG_ORIGIN}${path}`,
      },
    ];
  });
}

/**
 * Determines the origin prefix for archived docs links: uses `siteUrl` when deployed at root `/`
 * on `mermaid.js.org` or localhost, and falls back to `https://mermaid.js.org/` for subpath preview deploys.
 * @param {string} siteUrl
 * @returns {string}
 */
function resolveVersionLinkBase(siteUrl) {
  try {
    const parsed = new URL(siteUrl);
    const isDirectRootHost =
      parsed.pathname === '/' &&
      (parsed.hostname === 'mermaid.js.org' ||
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1');
    if (isDirectRootHost) {
      return parsed.href.endsWith('/') ? parsed.href : `${parsed.href}/`;
    }
  } catch {
    // Fall back to canonical mermaid.js.org root
  }
  return `${MERMAID_JS_ORG_ORIGIN}/`;
}

/**
 * Builds top-navbar dropdown items for previous major versions (enabled strictly on `mermaid.js.org`).
 * @param {string} currentVersion
 * @param {string} hostname
 * @param {string} [siteUrl]
 */
export function getArchivedVersionNavItems(
  currentVersion,
  hostname,
  siteUrl = `${MERMAID_JS_ORG_ORIGIN}/`
) {
  if (hostname !== 'mermaid.js.org') {
    return [];
  }
  const base = resolveVersionLinkBase(siteUrl);
  return getArchivedMajors(currentVersion).map((major) => ({
    text: `v${major} Docs`,
    link: `${base}v${major}/`,
    target: '_self',
    noIcon: true,
  }));
}

/**
 * Builds sidebar items for previous major versions under Releases (enabled strictly on `mermaid.js.org`).
 * @param {string} currentVersion
 * @param {string} hostname
 * @param {string} [siteUrl]
 */
export function getArchivedVersionSidebarItems(
  currentVersion,
  hostname,
  siteUrl = `${MERMAID_JS_ORG_ORIGIN}/`
) {
  if (hostname !== 'mermaid.js.org') {
    return [];
  }
  const base = resolveVersionLinkBase(siteUrl);
  return getArchivedMajors(currentVersion).map((major) => ({
    text: `v${major} Docs`,
    link: `${base}v${major}/`,
    target: '_self',
  }));
}

/**
 * Patches legacy VitePress `config.ts` (v10/v11, before `siteUrl.ts` existed) to build under `/v<major>/`.
 * @param {string} configSource
 * @param {number} major
 * @returns {string}
 */
export function patchLegacyVitepressConfig(configSource, major) {
  const basePath = `/v${major}/`;
  return configSource
    .replace(/\bbase:\s*['"]\/['"]/, `base: '${basePath}'`)
    .replace(/href:\s*['"]\/favicon\.ico['"]/, `href: '${basePath}favicon.ico'`);
}

/**
 * Patches `headerDomainRules.ts` in archived builds so clicking the Mermaid header logo stays in `/v<major>/`.
 * @param {string} source
 * @param {number} major
 * @returns {string}
 */
export function patchLegacyHeaderDomainRules(source, major) {
  const basePath = `/v${major}/`;
  return source.replace(
    /isMermaidJsOrgHostname\(hostname\)\s*\?\s*['"]\/['"]\s*:/,
    `isMermaidJsOrgHostname(hostname) ? '${basePath}' :`
  );
}

/**
 * Rewrites unprefixed `/icons/` and `/user-avatars/` string literals to `/v<major>/...` without double-prefixing.
 * @param {string} content
 * @param {number} major
 * @returns {string}
 */
function rewriteLegacyAssetPaths(content, major) {
  return content.replace(
    /(["'])\/(icons|user-avatars)\//g,
    (_match, quote, folder) => `${quote}/v${major}/${folder}/`
  );
}

/**
 * Post-processes an archived VitePress HTML file:
 * - rewrites legacy `/icons/` and `/user-avatars/` paths
 * - adds `<meta name="robots" content="noindex">` if not present
 * - injects `/archived-version-banner.js` before `</body>`
 * @param {string} html
 * @param {{ major: number; version: string }} info
 * @returns {string}
 */
export function postProcessArchivedHtml(html, { major, version }) {
  let result = rewriteLegacyAssetPaths(html, major);

  if (!/<meta\s[^>]*name=["']robots["'][^>]*>/i.test(result)) {
    const noindexTag = '<meta name="robots" content="noindex">';
    if (result.includes('</head>')) {
      result = result.replace('</head>', `${noindexTag}</head>`);
    }
  }

  const bannerMarker = '/archived-version-banner.js';
  if (!result.includes(bannerMarker) && result.includes('</body>')) {
    const scriptTag = `<script src="${bannerMarker}" data-mermaid-major="${major}" data-mermaid-version="${version}" defer></script>`;
    result = result.replace('</body>', `${scriptTag}</body>`);
  }

  return result;
}

/**
 * Post-processes an archived JS asset chunk so legacy `/icons/` and `/user-avatars/` references include `/v<major>/`.
 * @param {string} js
 * @param {number} major
 * @returns {string}
 */
export function postProcessArchivedJs(js, major) {
  return rewriteLegacyAssetPaths(js, major);
}

/**
 * Builds the `versions.json` manifest consumed by the archived-version banner and switcher.
 * @param {string} currentVersion
 * @param {readonly { major: number; version: string; tag: string; path: string; url: string }[]} archived
 */
export function buildVersionsManifest(currentVersion, archived) {
  const cleanLatest = currentVersion.replace(/[+-].*$/, '');
  return {
    latest: {
      major: parseMajorVersion(currentVersion),
      version: cleanLatest,
      path: '/',
    },
    archived: archived.map(({ major, version, tag, path, url }) => ({
      major,
      version,
      tag,
      path,
      url,
    })),
  };
}

/**
 * Recursively walks a directory and applies transforms to `.html` and `.js` files in place.
 * @param {string} dir
 * @param {{ major: number; version: string }} info
 */
function postProcessArchivedDirectory(dir, info) {
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    const st = statSync(fullPath);
    if (st.isDirectory()) {
      postProcessArchivedDirectory(fullPath, info);
    } else if (entry.endsWith('.html')) {
      const html = readFileSync(fullPath, 'utf8');
      const updated = postProcessArchivedHtml(html, info);
      if (updated !== html) {
        writeFileSync(fullPath, updated);
      }
    } else if (entry.endsWith('.js')) {
      const js = readFileSync(fullPath, 'utf8');
      const updated = postProcessArchivedJs(js, info.major);
      if (updated !== js) {
        writeFileSync(fullPath, updated);
      }
    }
  }
}

/**
 * Assembles the final multi-version GitHub Pages directory by copying `currentDir` to `outDir`,
 * mounting each archived major under `outDir/v<major>`, post-processing archived files, and writing `versions.json`.
 * @param {{
 *   currentDir: string;
 *   outDir: string;
 *   manifest: ReturnType<typeof buildVersionsManifest>;
 *   archivedDirs: ReadonlyMap<number, string>;
 * }} options
 */
export function assembleVersionedSite({ currentDir, outDir, manifest, archivedDirs }) {
  if (!existsSync(join(currentDir, 'index.html'))) {
    throw new Error(`Current docs build is missing index.html at ${currentDir}`);
  }

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  cpSync(currentDir, outDir, { recursive: true });

  for (const entry of manifest.archived) {
    const srcDir = archivedDirs.get(entry.major);
    if (!srcDir || !existsSync(join(srcDir, 'index.html'))) {
      throw new Error(
        `Archived docs build for v${entry.major} is missing index.html at ${srcDir ?? '<unset>'}`
      );
    }
    const targetDir = join(outDir, `v${entry.major}`);
    if (existsSync(targetDir)) {
      throw new Error(
        `Archived docs mount /v${entry.major}/ collides with existing path in current docs build (${targetDir})`
      );
    }
    cpSync(srcDir, targetDir, { recursive: true });
    rmSync(join(targetDir, 'robots.txt'), { force: true });
    postProcessArchivedDirectory(targetDir, { major: entry.major, version: entry.version });
  }

  writeFileSync(join(outDir, 'versions.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}
