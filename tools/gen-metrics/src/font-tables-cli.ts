/**
 * `pnpm gen:fonts` writes `mermaid`'s opt-in font tables (D895), `mermaid/fonts/<name>.json`,
 * from `opt-in-metrics.ts`; `pnpm gen:fonts --check` fails instead when any of them is stale.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fontTableFiles } from './font-tables.ts';

const check = process.argv.includes('--check');
const stale = [...fontTableFiles()].filter(
  ([path, content]) => !existsSync(path) || readFileSync(path, 'utf8') !== content
);
if (check && stale.length > 0) {
  process.stderr.write(
    `Stale generated files (run \`pnpm gen:fonts\`):\n  ${stale.map(([p]) => p).join('\n  ')}\n`
  );
  process.exitCode = 1;
}
if (!check)
  for (const [path, content] of stale) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
    process.stdout.write(`wrote ${path}\n`);
  }
