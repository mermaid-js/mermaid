import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { OPT_IN_FACES } from './opt-in-metrics.ts';
import { FONT_TABLES_DIR, HAND_MADE_FONT_TABLES_DIR, OPT_IN_FONT_FILES } from './sources.ts';

/** A format 1 `fontTables` entry (D645) for `family`'s row, as `mermaid/fonts/<file>.json` holds it. */
export function fontTableJson(
  family: string,
  [ascent, descent, lineGap, regular, bold]: (typeof OPT_IN_FACES)[string]
): string {
  const table = { format: 1, family, ascent, descent, lineGap, regular, bold };
  return `${JSON.stringify(table, undefined, 2)}\n`;
}

/**
 * Path → content of every opt-in table `pnpm gen:fonts` writes (D895): one from each of `rows`,
 * then a copy of each hand-made table in `handMade`.
 */
export function fontTableFiles(
  rows: typeof OPT_IN_FACES = OPT_IN_FACES,
  handMade: string = HAND_MADE_FONT_TABLES_DIR
): Map<string, string> {
  const files = new Map(
    OPT_IN_FONT_FILES.map(({ family, file }) => {
      const row = rows[family];
      if (row === undefined) throw new Error(`opt-in-metrics.ts has no row for ${family}`);
      return [join(FONT_TABLES_DIR, `${file}.json`), fontTableJson(family, row)];
    })
  );
  for (const name of readdirSync(handMade)
    .filter((n) => n.endsWith('.json'))
    .sort())
    files.set(join(FONT_TABLES_DIR, name), readFileSync(join(handMade, name), 'utf8'));
  return files;
}
