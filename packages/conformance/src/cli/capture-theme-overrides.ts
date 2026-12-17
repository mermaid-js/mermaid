/**
 * Prints a reference table of the override specs (D654) for pasting: the colours of one diagram
 * type's theme table, or of core's shared variables (`shared`), as v13 resolves them in the
 * five classic themes under the override matrix (D658). Run by hand, not part of `pnpm regen`;
 * `override-matrix.ts` says how. `--check` compares every pasted table with a fresh capture.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { DiagramThemeTable } from '@mermaid-js/core/theme';
import { captureTable, checkPasted, findTables, REFERENCE_NAME } from '../override-capture.ts';
import {
  SHARED_COLOURS,
  THEMES,
  formatReference,
  tableColours,
  v13Resolver,
  type ReferenceTable,
} from '../override-matrix.ts';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');

interface Target {
  /** The folder under `packages/conformance/src/`, or `shared`. */
  readonly type: string;
  /** The diagram table; none for core's shared variables. */
  readonly table?: DiagramThemeTable;
  /** The spec the table is pasted into. */
  readonly spec: string;
}

const targets: Target[] = [{ type: 'shared', spec: join(SRC, 'theme-overrides.spec.ts') }];
for (const { type, path } of findTables(SRC, join(SRC, '../..'))) {
  const { theme } = (await import(pathToFileURL(path).href)) as { theme: DiagramThemeTable };
  targets.push({ type, table: theme, spec: join(SRC, type, 'theme-overrides.spec.ts') });
}

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const type = args.find((a) => !a.startsWith('--'));

function capture({ table }: Target): Promise<ReferenceTable> {
  const names = table ? tableColours(table) : SHARED_COLOURS;
  return captureTable(names, (theme) => v13Resolver(theme, names, table));
}

const count = (table: ReferenceTable): number =>
  THEMES.reduce((sum, t) => sum + Object.keys(table[t]).length, 0);

if (flags.has('--check')) {
  const problems: string[] = [];
  for (const target of targets) {
    const spec = existsSync(target.spec) ? readFileSync(target.spec, 'utf8') : undefined;
    const problem = checkPasted(target.type, await capture(target), spec);
    if (problem) problems.push(problem);
  }
  const ok = `${targets.length} tables checked: every pasted table matches\n`;
  process.stdout.write(problems.length ? `${problems.join('\n')}\n` : ok);
  process.exitCode = problems.length ? 1 : 0;
} else if (type === undefined) {
  for (const target of targets) {
    process.stdout.write(
      `${target.type}\t${count(await capture(target))} theme / variable pairs\n`
    );
  }
} else {
  const target = targets.find((t) => t.type === type);
  if (target) process.stdout.write(formatReference(REFERENCE_NAME, await capture(target)));
  else {
    process.stderr.write(`unknown type ${type}: one of ${targets.map((t) => t.type).join(', ')}\n`);
    process.exitCode = 2;
  }
}
