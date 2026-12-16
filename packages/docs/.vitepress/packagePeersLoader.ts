import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

interface Manifest {
  name: string;
  private?: boolean;
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
}

/** The peers each published package needs, by package name. */
export type PackagePeers = Readonly<Record<string, readonly string[]>>;

/**
 * Reads the required peers from `packages/*\/package.json`, so the install commands follow the
 * manifests. A package without required peers has no entry.
 */
export function loadPackagePeers(): PackagePeers {
  const packagesDir = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const peers: Record<string, string[]> = {};
  for (const dir of readdirSync(packagesDir).sort()) {
    const manifestPath = join(packagesDir, dir, 'package.json');
    if (!existsSync(manifestPath)) continue;
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Manifest;
    if (manifest.private === true) continue;
    const required = Object.keys(manifest.peerDependencies ?? {}).filter(
      (peer) => manifest.peerDependenciesMeta?.[peer]?.optional !== true
    );
    if (required.length > 0) peers[manifest.name] = required;
  }
  return peers;
}
