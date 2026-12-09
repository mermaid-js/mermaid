import { join } from 'node:path';
import { OPT_IN_FACES } from './opt-in-metrics.ts';
import { FONT_TABLES_DIR, OPT_IN_FONT_FILES } from './sources.ts';

type Row = readonly [number, number, number, string, string];

/** A format 1 `fontTables` entry (D645) for `family`'s row, as `mermaid/fonts/<file>.json` holds it. */
export function fontTableJson(
  family: string,
  [ascent, descent, lineGap, regular, bold]: Row
): string {
  const table = { format: 1, family, ascent, descent, lineGap, regular, bold };
  return `${JSON.stringify(table, undefined, 2)}\n`;
}

/** Path → content of every opt-in table `pnpm gen:fonts` writes (D895), from `rows`. */
export function fontTableFiles(
  rows: Readonly<Record<string, Row>> = OPT_IN_FACES
): Map<string, string> {
  return new Map(
    OPT_IN_FONT_FILES.map(({ family, file }) => {
      const row = rows[family];
      if (row === undefined) throw new Error(`opt-in-metrics.ts has no row for ${family}`);
      return [join(FONT_TABLES_DIR, `${file}.json`), fontTableJson(family, row)];
    })
  );
}
