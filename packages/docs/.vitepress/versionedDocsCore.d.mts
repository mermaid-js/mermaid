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

export interface ArchivedVersionNavItem {
  text: string;
  link: string;
  target: '_self';
  noIcon: boolean;
}

export interface ArchivedVersionSidebarItem {
  text: string;
  link: string;
  target: '_self';
}

export interface VersionsManifest {
  latest: {
    major: number;
    version: string;
    path: string;
  };
  archived: ArchivedVersion[];
}

export interface AssembleVersionedSiteOptions {
  currentDir: string;
  outDir: string;
  manifest: VersionsManifest;
  archivedDirs: ReadonlyMap<number, string>;
}

export declare const MERMAID_JS_ORG_ORIGIN: string;
export declare const MIN_ARCHIVED_MAJOR: number;
export declare const POST_PROCESS_VERSION: string;

export declare function parseMajorVersion(version: string): number;
export declare function getArchivedMajors(currentVersion: string, minMajor?: number): number[];
export declare function resolveLatestTagForMajor(
  tags: readonly string[],
  major: number
): ResolvedTag | undefined;
export declare function resolveArchivedVersions(
  tags: readonly string[],
  currentVersion: string,
  minMajor?: number
): ArchivedVersion[];
export declare function getArchivedVersionNavItems(
  currentVersion: string,
  hostname: string,
  siteUrl?: string
): ArchivedVersionNavItem[];
export declare function getArchivedVersionSidebarItems(
  currentVersion: string,
  hostname: string,
  siteUrl?: string
): ArchivedVersionSidebarItem[];
export declare function patchLegacyVitepressConfig(configSource: string, major: number): string;
export declare function patchLegacyHeaderDomainRules(source: string, major: number): string;
export declare function postProcessArchivedHtml(
  html: string,
  info: { major: number; version: string }
): string;
export declare function postProcessArchivedJs(js: string, major: number): string;
export declare function buildVersionsManifest(
  currentVersion: string,
  archived: readonly ArchivedVersion[]
): VersionsManifest;
export declare function assembleVersionedSite(options: AssembleVersionedSiteOptions): void;
