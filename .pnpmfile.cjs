'use strict';

/**
 * pnpm hooks for this workspace.
 *
 * `beforePacking` rewrites the `package.json` that goes into a tarball, for `pnpm pack` and
 * `pnpm publish` alike, so `changeset publish` ships the manifest `release:check-pack` checked
 * (v13/docs/RELEASING.md §4, D944). The rules are `publishManifest` in
 * tools/release/src/manifest.ts; the file on disk is not changed.
 *
 * pnpm keeps a checksum of this file in pnpm-lock.yaml (`pnpmfileChecksum`): after an edit here,
 * run `pnpm install` and commit the lockfile. Keep the logic in manifest.ts for that reason.
 * The import is inside the hook, so `pnpm install` never loads a TypeScript file.
 */
module.exports = {
  hooks: {
    async beforePacking(manifest) {
      const { publishManifest } = await import('./tools/release/src/manifest.ts');
      return publishManifest(manifest);
    },
  },
};
