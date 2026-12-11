// Writes packages/core/src/text/metrics.ts from Arimo and Courier New, and opt-in-metrics.ts,
// the rows of mermaid's opt-in tables (D895), from Trebuchet MS and Verdana font files.
// Usage: pnpm --filter @mermaid-js/gen-metrics generate [fontDir], then `pnpm gen:fonts`.
// Arimo comes from a pinned dev dependency (D895). The others are read from fontDir, which
// defaults to the macOS supplemental font folder.
// The fonts are read, never shipped: only their advance widths and vertical metrics are kept.
import { readFileSync, writeFileSync } from 'node:fs';
import { generateMetrics, type FamilyFonts } from './generate.ts';
import {
  FONT_FILES,
  fontPaths,
  METRICS_PATH,
  OPT_IN_FONT_FILES,
  OPT_IN_METRICS_PATH,
  SYSTEM_FONT_DIR,
  type FontFiles,
} from './sources.ts';

const dir = process.argv[2] ?? SYSTEM_FONT_DIR;
const read = (list: readonly FontFiles[]): FamilyFonts[] =>
  list.map((files) => {
    const { regular, bold } = fontPaths(files, dir);
    return { family: files.family, regular: readFileSync(regular), bold: readFileSync(bold) };
  });
writeFileSync(METRICS_PATH, generateMetrics(read(FONT_FILES)));
writeFileSync(OPT_IN_METRICS_PATH, generateMetrics(read(OPT_IN_FONT_FILES), 'OPT_IN_FACES'));
process.stdout.write(`Wrote ${METRICS_PATH}\nWrote ${OPT_IN_METRICS_PATH}\n`);
