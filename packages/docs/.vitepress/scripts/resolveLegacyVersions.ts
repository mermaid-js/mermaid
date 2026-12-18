/**
 * Prints the older major versions the publish workflow builds, each with its latest release tag:
 *
 *   node .vitepress/scripts/resolveLegacyVersions.ts   → [{"major":12,"tag":"mermaid@12.4.1"},…]
 *
 * Releases are tagged `mermaid@X.Y.Z`, or `vX.Y.Z` up to v10. Prereleases are skipped. It runs in
 * the publish workflow without installing anything, so it uses Node built-ins and only the
 * TypeScript syntax Node can strip.
 */
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { legacyMajors } from '../legacyVersions.ts';

export interface LegacyRelease {
  major: number;
  tag: string;
}

const RELEASE_TAG = /^(mermaid@|v)(\d+)\.(\d+)\.(\d+)$/;

const compareRanks = (a: number[], b: number[]): number => {
  for (const [i, part] of a.entries()) {
    const other = b[i] ?? 0;
    if (part !== other) {
      return part - other;
    }
  }
  return 0;
};

export const latestReleaseTags = (tags: string[], majors: number[]): LegacyRelease[] =>
  majors.map((major) => {
    let best: { tag: string; rank: number[] } | undefined;
    for (const tag of tags) {
      const match = RELEASE_TAG.exec(tag);
      if (!match || Number(match[2]) !== major) {
        continue;
      }
      const rank = [Number(match[3]), Number(match[4]), match[1] === 'mermaid@' ? 1 : 0];
      if (!best || compareRanks(rank, best.rank) > 0) {
        best = { tag, rank };
      }
    }
    if (!best) {
      throw new Error(`No release tag found for v${major}`);
    }
    return { major, tag: best.tag };
  });

const remoteTags = (): string[] =>
  execFileSync('git', ['ls-remote', '--tags', '--refs', 'origin'], { encoding: 'utf8' })
    .split('\n')
    .map((line) => line.replace(/^.*refs\/tags\//, ''))
    .filter(Boolean);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(`${JSON.stringify(latestReleaseTags(remoteTags(), legacyMajors))}\n`);
}
