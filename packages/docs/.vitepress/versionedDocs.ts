export const MERMAID_JS_ORG_ORIGIN = 'https://mermaid.js.org';
export const MIN_ARCHIVED_MAJOR = 10;

export interface ResolvedTag {
  tag: string;
  version: string;
}

export interface ArchivedVersion {
  major: number;
  version: string;
  tag: string;
  path: string;
  url: string;
}

export interface VersionsManifest {
  latest: { major: number; version: string; path: string };
  archived: ArchivedVersion[];
}

const STABLE_TAG_RE = /^(mermaid@|v)(\d+)\.(\d+)\.(\d+)$/;

export function parseMajorVersion(version: string): number {
  const match = /^v?(\d+)\.\d+\.\d+(?:[-+].*)?$/.exec(version.trim());
  if (!match) {
    throw new Error(`Invalid version string: "${version}"`);
  }
  return Number(match[1]);
}

export function getArchivedMajors(currentVersion: string, minMajor = MIN_ARCHIVED_MAJOR): number[] {
  const currentMajor = parseMajorVersion(currentVersion);
  const majors: number[] = [];
  for (let major = currentMajor - 1; major >= minMajor; major -= 1) {
    majors.push(major);
  }
  return majors;
}

export function resolveLatestTagForMajor(
  tags: readonly string[],
  major: number
): ResolvedTag | undefined {
  let best:
    | { tag: string; version: string; minor: number; patch: number; prefixRank: number }
    | undefined;

  for (const rawTag of tags) {
    const match = STABLE_TAG_RE.exec(rawTag.trim());
    if (!match || Number(match[2]) !== major) continue;
    const minor = Number(match[3]);
    const patch = Number(match[4]);
    const prefixRank = match[1] === 'mermaid@' ? 1 : 0;

    if (
      !best ||
      minor > best.minor ||
      (minor === best.minor && patch > best.patch) ||
      (minor === best.minor && patch === best.patch && prefixRank > best.prefixRank)
    ) {
      best = { tag: match[0], version: `${major}.${minor}.${patch}`, minor, patch, prefixRank };
    }
  }
  return best ? { tag: best.tag, version: best.version } : undefined;
}

export function resolveArchivedVersions(
  tags: readonly string[],
  currentVersion: string,
  minMajor = MIN_ARCHIVED_MAJOR
): ArchivedVersion[] {
  return getArchivedMajors(currentVersion, minMajor).flatMap((major) => {
    const resolved = resolveLatestTagForMajor(tags, major);
    if (!resolved) return [];
    const path = `/v${major}/`;
    return [{ major, ...resolved, path, url: `${MERMAID_JS_ORG_ORIGIN}${path}` }];
  });
}

function resolveVersionLinkBase(siteUrl: string): string {
  try {
    const parsed = new URL(siteUrl);
    if (
      parsed.pathname === '/' &&
      ['mermaid.js.org', 'localhost', '127.0.0.1'].includes(parsed.hostname)
    ) {
      return parsed.href.endsWith('/') ? parsed.href : `${parsed.href}/`;
    }
  } catch {
    // Use canonical origin below.
  }
  return `${MERMAID_JS_ORG_ORIGIN}/`;
}

export function getArchivedVersionNavItems(
  currentVersion: string,
  hostname: string,
  siteUrl = `${MERMAID_JS_ORG_ORIGIN}/`
) {
  if (hostname !== 'mermaid.js.org') return [];
  const base = resolveVersionLinkBase(siteUrl);
  return getArchivedMajors(currentVersion).map((major) => ({
    text: `v${major} Docs`,
    link: `${base}v${major}/`,
    target: '_self' as const,
    noIcon: true,
  }));
}

export function getArchivedVersionSidebarItems(
  currentVersion: string,
  hostname: string,
  siteUrl = `${MERMAID_JS_ORG_ORIGIN}/`
) {
  if (hostname !== 'mermaid.js.org') return [];
  const base = resolveVersionLinkBase(siteUrl);
  return getArchivedMajors(currentVersion).map((major) => ({
    text: `v${major} Docs`,
    link: `${base}v${major}/`,
    target: '_self' as const,
  }));
}

/**
 * Fallback link on the 404 page pointing at the newest archived major on `mermaid.js.org`,
 * or `undefined` on non-`mermaid.js.org` hosts or paths already inside `/v<major>/`.
 */
export function getArchivedFallbackPage(
  currentVersion: string,
  hostname: string,
  siteUrl: string,
  missingPath: string
): { major: number; url: string } | undefined {
  if (hostname !== 'mermaid.js.org') return undefined;
  const majors = getArchivedMajors(currentVersion);
  const [newestMajor] = majors;
  if (newestMajor === undefined) return undefined;
  const rel = missingPath.replace(/^\//, '');
  if (majors.some((m) => rel === `v${m}` || rel.startsWith(`v${m}/`))) return undefined;
  return { major: newestMajor, url: `${resolveVersionLinkBase(siteUrl)}v${newestMajor}/${rel}` };
}

export function buildVersionsManifest(
  currentVersion: string,
  archived: readonly ArchivedVersion[]
): VersionsManifest {
  return {
    latest: {
      major: parseMajorVersion(currentVersion),
      version: currentVersion.replace(/[+-].*$/, ''),
      path: '/',
    },
    archived: [...archived],
  };
}
