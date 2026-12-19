/** `pnpm release:sync-version`: see version-file.ts. */
import { join } from 'node:path';
import { DOCS_DEMO_DATA_PATH, syncDocsDemoVersion, syncVersionFiles } from './version-file.ts';

const root = join(import.meta.dirname, '..', '..', '..');

for (const { pkg, version, changed } of syncVersionFiles(root)) {
  process.stdout.write(
    `${changed ? 'Wrote' : 'Already at'} packages/${pkg}/src/version.ts ${version}\n`
  );
}

const docs = syncDocsDemoVersion(root);
if (docs !== undefined) {
  process.stdout.write(
    `${docs.changed ? 'Wrote' : 'Already at'} ${DOCS_DEMO_DATA_PATH} ${docs.version}\n`
  );
}
