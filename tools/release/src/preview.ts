/**
 * Preview packages for a pull request (D886): every published package, packed as
 * `release:publish` packs it for npm (exact internal versions, no `mermaid-source` condition, no
 * `workspace:` range, LICENSE added), then unpacked into a directory of its own. pkg-pr-new
 * publishes those directories (`.github/workflows/preview-packages.yml`). It is given
 * directories, not the tarballs, because only for directories does it point the packages'
 * dependencies on each other at their preview builds, so a preview `mermaid` installs this PR's
 * `@mermaid-js/core`, not npm's.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { packAll } from './publish.ts';

/** Packs the workspace under `root` and unpacks each package into `outDir/<n>`; returns the directories. */
export function previewDirectories(root: string, outDir: string): string[] {
  const tarballs = mkdtempSync(join(tmpdir(), 'mermaid-preview-'));
  // Any version: a preview is addressed by its commit, not by its version.
  const packed = packAll(root, { target: 'public', outDir: tarballs, requirePrerelease: false });
  return packed.map((p, i) => {
    const dir = join(outDir, String(i).padStart(2, '0'));
    mkdirSync(dir, { recursive: true });
    execFileSync('tar', ['-xzf', p.tarball, '-C', dir, '--strip-components', '1']);
    return dir;
  });
}
