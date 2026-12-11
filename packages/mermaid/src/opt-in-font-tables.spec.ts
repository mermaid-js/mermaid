/**
 * The opt-in font tables `mermaid/fonts/trebuchet-ms.json` and `mermaid/fonts/verdana.json`
 * (D895): the Trebuchet MS and Verdana tables left core and ship as `fontTables` entries (D645).
 * The pinned numbers are what `develop` measured with the built-in tables before they left.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createTableMeasurer } from '@mermaid-js/core/text/font-tables';
import { tableMeasurer, type FontKey, type FontTable } from '@mermaid-js/core/text';
import trebuchet from './generated/fonts/trebuchet-ms.json' with { type: 'json' };
import verdana from './generated/fonts/verdana.json' with { type: 'json' };
import { createMermaid } from './index.ts';
import type { InitializeConfig } from '@mermaid-js/mermaid-base';

// The files `mermaid/fonts/trebuchet-ms.json` and `mermaid/fonts/verdana.json` export. A JSON
// import's `format` is `number`; the published `types` of these exports say `FontTable`.
const TREBUCHET = trebuchet as FontTable;
const VERDANA = verdana as FontTable;
const SAMPLE = 'The quick brown fox: 0123456789 ÀÉÎõü!';
const FLOW = 'flowchart TD\n  A[ThequickbrownfoxÀÉÎõü] --> B["`**ThequickbrownfoxÀÉÎõü**`"]\n';
const font = (family: string, weight = 400): FontKey => ({ family, size: 16, weight });

/** The node widths of `FLOW`, rendered in Node with `config`. */
async function nodeWidths(config: InitializeConfig): Promise<number[]> {
  const m = createMermaid();
  m.initialize({ deterministic: true, ...config });
  await m.prepare(FLOW);
  const { svg, warnings } = m.renderSync(FLOW);
  expect(warnings).toEqual([]);
  return [...svg.matchAll(/ width="([0-9.]+)"/g)].map((w) => Number(w[1]));
}

describe('mermaid/fonts/*.json (D895)', () => {
  it('are format 1 tables that measure as the built-in tables did', () => {
    const m = createTableMeasurer({ faces: [TREBUCHET, VERDANA] });
    const widths = [
      ['"Trebuchet MS"', 291.296, 311.776],
      ['Verdana', 337.472, 375.2],
    ] as const;
    for (const [family, regular, bold] of widths) {
      expect(m.width(SAMPLE, font(family), 0), family).toBeCloseTo(regular, 9);
      expect(m.width(SAMPLE, font(family, 700), 0), family).toBeCloseTo(bold, 9);
    }
    expect(m.metrics(font('trebuchet ms'))).toEqual({
      ascent: 15.024,
      descent: 3.552,
      lineHeight: 18.576,
    });
    expect(m.metrics(font('verdana'))).toEqual({ ascent: 16.08, descent: 3.36, lineHeight: 19.44 });
  });

  it('measure a render in Node with initialize({ fontTables })', async () => {
    const fontFamily = '"trebuchet ms", verdana, arial, sans-serif';
    expect(await nodeWidths({ fontFamily, fontTables: [TREBUCHET] })).toEqual([182.18, 191.42]);
    expect(await nodeWidths({ fontFamily: 'Verdana', fontTables: [VERDANA] })).toEqual([
      201.74, 225.56,
    ]);
  });

  it('are not needed: without them the same render measures with the sans table', async () => {
    const sans = await nodeWidths({ fontFamily: 'Arial' });
    expect(sans).toEqual([183.73, 196.91]);
    expect(await nodeWidths({ fontFamily: '"trebuchet ms", verdana, arial, sans-serif' })).toEqual(
      sans
    );
    expect(await nodeWidths({ fontFamily: 'Verdana' })).toEqual(sans);
    expect(tableMeasurer.width(SAMPLE, font('Trebuchet MS'), 0)).toBe(
      tableMeasurer.width(SAMPLE, font('Arial'), 0)
    );
  });

  // One wildcard export (spec mermaid-js/mermaid-v13#1688): every table is the same format, so
  // one declaration types them all as FontTable.
  it('are exported from dist/fonts by one wildcard, with one FontTable type', () => {
    const { exports } = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8')
    ) as { exports: Record<string, Record<string, string>> };
    expect(exports['./fonts/*.json']).toEqual({
      'mermaid-source': './src/generated/fonts/*.json',
      types: './dist/fonts/font-table.d.ts',
      default: './dist/fonts/*.json',
    });
    expect(Object.keys(exports).filter((k) => k.startsWith('./fonts/'))).toEqual([
      './fonts/*.json',
    ]);
  });
});
