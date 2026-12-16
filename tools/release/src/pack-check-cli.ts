/**
 * Packs every published package as it will be published and runs the manifest and tarball gates
 * on the result (v13/docs/RELEASING.md §4, D944), without publishing anything:
 *
 *   pnpm release:check-pack
 *
 * `pnpm changeset:publish` runs it between the build and `changeset publish`, so a set that
 * fails a gate stops before the first package is out. `changeset publish` then packs each
 * package again with the same `pnpm pack` and the same `beforePacking` hook.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { packAll } from './publish.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const outDir = mkdtempSync(join(tmpdir(), 'mermaid-check-pack-'));
try {
  const tarballs = await packAll(ROOT, { outDir });
  for (const t of tarballs) process.stdout.write(`ok ${t.name}@${t.version}\n`);
  process.stdout.write(`${tarballs.length} packages pass the publish gates\n`);
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
