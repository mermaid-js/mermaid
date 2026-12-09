// Writes packages/core/src/text/metrics.ts from Trebuchet MS, Verdana, Arimo and Courier New
// font files.
// Usage: pnpm --filter @mermaid-js/gen-metrics generate [fontDir]
// Arimo comes from a pinned dev dependency (D895). The others are read from fontDir, which
// defaults to the macOS supplemental font folder.
// The fonts are read, never shipped: only their advance widths and vertical metrics are kept.
import { readFileSync, writeFileSync } from 'node:fs';
import { generateMetrics } from './generate.ts';
import { FONT_FILES, fontPaths, METRICS_PATH, SYSTEM_FONT_DIR } from './sources.ts';

const dir = process.argv[2] ?? SYSTEM_FONT_DIR;
const source = generateMetrics(
  FONT_FILES.map((files) => {
    const { regular, bold } = fontPaths(files, dir);
    return { family: files.family, regular: readFileSync(regular), bold: readFileSync(bold) };
  })
);
writeFileSync(METRICS_PATH, source);
process.stdout.write(`Wrote ${METRICS_PATH}\n`);
