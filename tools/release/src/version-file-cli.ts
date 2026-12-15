/** `pnpm release:sync-version`: see version-file.ts. */
import { join } from 'node:path';
import { syncVersionFiles } from './version-file.ts';

for (const { pkg, version, changed } of syncVersionFiles(
  join(import.meta.dirname, '..', '..', '..')
)) {
  process.stdout.write(
    `${changed ? 'Wrote' : 'Already at'} packages/${pkg}/src/version.ts ${version}\n`
  );
}
