/**
 * `pnpm release:preview <outDir>`: writes one directory per published package under `outDir`,
 * packed as for npm, for pkg-pr-new to publish (`preview.ts`, D886). Run `pnpm build` first.
 */
import { join, resolve } from 'node:path';
import { previewDirectories } from './preview.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');

const outDir = process.argv[2];
if (outDir === undefined) {
  process.stderr.write('Usage: release:preview <outDir>\n');
  process.exit(2);
}
for (const dir of await previewDirectories(ROOT, resolve(outDir))) process.stdout.write(`${dir}\n`);
