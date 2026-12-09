/**
 * The opt-in font tables (D895), run by `mermaid`'s `build` script after the CDN build: copies
 * `src/generated/fonts/<name>.json`, which `pnpm gen:fonts` writes, to `dist/fonts/`, where the
 * `./fonts/<name>.json` exports point, and writes `dist/fonts/font-table.d.ts`, their `types`, so
 * that TypeScript reads each one as a `FontTable` (a JSON import's `format` would be `number`).
 *
 * Node only: a build tool outside `src`, never part of the published modules.
 */
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(PACKAGE_DIR, 'src', 'generated', 'fonts');
const OUT = join(PACKAGE_DIR, 'dist', 'fonts');

const FONT_TABLE_TYPES =
  "import type { FontTable } from '@mermaid-js/core/text';\n" +
  'declare const table: FontTable;\n' +
  'export default table;\n';

mkdirSync(OUT, { recursive: true });
for (const name of readdirSync(SOURCE).filter((n) => n.endsWith('.json')))
  copyFileSync(join(SOURCE, name), join(OUT, name));
writeFileSync(join(OUT, 'font-table.d.ts'), FONT_TABLE_TYPES);
