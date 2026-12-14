/**
 * Preview packages for a pull request (D886): every published package, packed as
 * `release:publish` packs it for npm (exact internal versions, no `mermaid-source` condition, no
 * `workspace:` range, LICENSE added), then unpacked into a directory of its own. pkg-pr-new
 * publishes those directories (`.github/workflows/preview-packages.yml`). It is given
 * directories, not the tarballs, because only for directories does it point the packages'
 * dependencies on each other at their preview builds, so a preview `mermaid` installs this PR's
 * `@mermaid-js/core`, not npm's.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { pool } from '../../workspace/parallel.ts';
import { packAll } from './publish.ts';

const execFileAsync = promisify(execFile);

/** Packs the workspace under `root` and unpacks each package into `outDir/<n>`; returns the directories. */
export async function previewDirectories(root: string, outDir: string): Promise<string[]> {
  // A reused directory would keep files a package no longer ships, and stale package folders.
  if (existsSync(outDir) && readdirSync(outDir).length > 0)
    throw new Error(`${outDir} is not empty; give release:preview a new or empty directory`);
  const tarballs = mkdtempSync(join(tmpdir(), 'mermaid-preview-'));
  try {
    // Any version: a preview is addressed by its commit, not by its version.
    const packed = await packAll(root, {
      target: 'public',
      outDir: tarballs,
      requirePrerelease: false,
    });
    const lanes = Math.max(1, Math.min(availableParallelism(), 8));
    const settled = await pool(
      packed.map((p, i) => ({ p, i })),
      lanes,
      async ({ p, i }) => {
        try {
          const dir = join(outDir, String(i).padStart(2, '0'));
          mkdirSync(dir, { recursive: true });
          await execFileAsync('tar', ['-xzf', p.tarball, '-C', dir, '--strip-components', '1']);
          return { ok: true as const, dir };
        } catch (error) {
          return { ok: false as const, error };
        }
      }
    );
    const dirs: string[] = [];
    for (const r of settled) {
      if (!r.ok) throw r.error;
      dirs.push(r.dir);
    }
    return dirs;
  } finally {
    rmSync(tarballs, { recursive: true, force: true });
  }
}
