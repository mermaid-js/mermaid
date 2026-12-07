/**
 * Types and pure helpers for the v12 to v13 demo pages (`/v13/`). The data itself is
 * `public/v13-demo/site-data.json`: everything that changes between betas and at release.
 */

export type Side = 'v12' | 'v13';

export interface RaceEntry {
  id: string;
  /** Path of the diagram source, relative to `public/v13-demo/`. */
  source: string;
  /** Reference medians, see `speed.method`. */
  v12Ms: number;
  v13Ms: number;
  label?: string;
  /** `false` keeps this entry out of the headline: the large diagram. */
  headline?: boolean;
}

/**
 * What one Mermaid version fetches from its CDN build. Diagram types share files, so their
 * sizes cannot be added: each entry lists the files it needs, as indexes into `fileBytes`.
 */
export interface SizeTable {
  /** Gzip bytes of each file. */
  fileBytes: number[];
  /** The files the entry loads before any diagram. */
  core: number[];
  /** Per diagram type, the files its first render loads on top of `core`. */
  diagrams: Record<string, number[]>;
}

export interface PluginSize {
  /** Gzip bytes loaded when the plugin is registered. */
  upFront: number;
  /** Gzip bytes loaded later, the first time a diagram needs the plugin. */
  onUse: number;
}

export interface SiteData {
  released: boolean;
  versions: Record<Side, string>;
  notPorted: string[];
  speed: {
    method: string;
    /** The "up to N× faster" figure the site shows. */
    headline: number;
    machine: string;
    measuredOn: string;
    race: RaceEntry[];
  };
  /** The types of the "better look" comparison. `null`: not chosen yet. */
  betterLook: (string | null)[];
  size: {
    method: string;
    pluginMethod: string;
    measuredOn: string;
    v12: SizeTable;
    v13: SizeTable;
    plugins: Record<string, PluginSize>;
  };
  links: {
    docs: string;
    discussion: string;
    bugForm: string;
    migration: string | null;
  };
}

/** How many times faster v13 is in one race entry, rounded down as the site shows it. */
export const speedup = (entry: Pick<RaceEntry, 'v12Ms' | 'v13Ms'>): number =>
  Math.floor(entry.v12Ms / entry.v13Ms);

/** The best measured speed-up among the race entries that count towards the headline. */
export const measuredHeadline = (race: RaceEntry[]): number =>
  Math.max(0, ...race.filter((entry) => entry.headline !== false).map(speedup));

/**
 * Throws when the published headline is higher than the measurements behind it, so the claim
 * can never exceed what was measured. The docs build calls this.
 */
export const assertHeadline = (speed: SiteData['speed']): void => {
  const measured = measuredHeadline(speed.race);
  if (!(speed.headline <= measured)) {
    throw new Error(
      `v13 demo: speed.headline is ${speed.headline}, but the best measured race entry is ${measured}×. Lower the headline or re-measure.`
    );
  }
};

export const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Milliseconds with about three significant digits: `1.75`, `45.4`, `3769`. */
export const formatMs = (ms: number): string =>
  ms < 10 ? ms.toFixed(2) : ms < 100 ? ms.toFixed(1) : Math.round(ms).toLocaleString('en-US');

/** A speed-up for display: whole numbers from 10× up, one decimal below. */
export const formatRatio = (ratio: number): string =>
  ratio >= 10 ? String(Math.floor(ratio)) : (Math.floor(ratio * 10) / 10).toFixed(1);

/**
 * Gzip bytes a page loads to render the given diagram types: the core plus the union of the
 * files those types need. A type the version does not have adds nothing.
 */
export const pageBytes = (table: SizeTable, types: string[]): number => {
  const files = new Set(table.core);
  for (const type of types) {
    for (const file of table.diagrams[type] ?? []) {
      files.add(file);
    }
  }
  let total = 0;
  for (const file of files) {
    total += table.fileBytes[file];
  }
  return total;
};

/** A byte count as the site shows it: `165,685 B`. */
export const formatBytes = (bytes: number): string => `${bytes.toLocaleString('en-US')} B`;
