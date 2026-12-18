import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { assembleVersionedSite } from '../versionedDocsCore.mjs';

function parseArgs(argv) {
  /** @type {Record<string, string>} */
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg.startsWith('--') && next) {
      out[arg.slice(2)] = next;
      i += 1;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const currentDir = args.current ? resolve(args.current) : '';
const archivedRoot = args['archived-root'] ? resolve(args['archived-root']) : '';
const outDir = args.out ? resolve(args.out) : '';
const rawManifest = args.manifest || process.env.DOCS_VERSIONS_MANIFEST || '';

if (!currentDir || !archivedRoot || !outDir || !rawManifest) {
  throw new Error(
    'Usage: node assemble-versioned-docs.mjs --current <dir> --archived-root <dir> --out <dir> [--manifest <file-or-json>]'
  );
}

const manifestText = existsSync(rawManifest) ? readFileSync(rawManifest, 'utf8') : rawManifest;
const parsed = JSON.parse(manifestText);
const manifest = parsed.manifest ?? parsed;

/** @type {Map<number, string>} */
const archivedDirs = new Map();
for (const entry of manifest.archived) {
  archivedDirs.set(entry.major, resolve(archivedRoot, `docs-v${entry.major}`));
}

assembleVersionedSite({
  currentDir,
  outDir,
  manifest,
  archivedDirs,
});
