import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { captureTable, checkPasted, findTables, REFERENCE_NAME } from './override-capture.ts';
import { formatReference, type ReferenceTable } from './override-matrix.ts';

const SRC = dirname(fileURLToPath(import.meta.url));

describe('findTables: the diagram theme tables, from the packages’ files', () => {
  const tables = findTables(SRC, join(SRC, '../..'));

  it('finds each packages/diagram-<type>/src/theme/table.ts, by its conformance folder', () => {
    expect(tables.length).toBeGreaterThanOrEqual(28);
    for (const t of tables) expect(existsSync(t.path), t.path).toBe(true);
    const types = tables.map((t) => t.type);
    expect(types).toContain('gitgraph');
    expect(types).toContain('treeView');
    // Flowchart has had a table since #1345; sankey still has none.
    expect(types).toContain('flowchart');
    expect(types).not.toContain('sankey');
  });
});

describe('captureTable: a reference table from a resolver per theme', () => {
  it('captures each classic theme', async () => {
    const table = await captureTable(['fill'], (theme) =>
      Promise.resolve(() => ({ fill: theme === 'dark' ? '#000000' : '#ffffff' }))
    );
    expect(table).toEqual({
      default: { fill: '#ffffff' },
      dark: { fill: '#000000' },
      forest: { fill: '#ffffff' },
      neutral: { fill: '#ffffff' },
      base: { fill: '#ffffff' },
    });
  });
});

describe('checkPasted: a spec against a fresh capture', () => {
  const one = (fill: string): ReferenceTable => ({
    default: { fill },
    dark: {},
    forest: {},
    neutral: {},
    base: {},
  });
  const none: ReferenceTable = { default: {}, dark: {}, forest: {}, neutral: {}, base: {} };
  const spec = `head\n${formatReference(REFERENCE_NAME, one('#111111'))}tail\n`;

  it('passes a spec that holds the printed table byte for byte', () => {
    expect(checkPasted('pie', one('#111111'), spec)).toBeUndefined();
  });

  it('passes a spec that holds the empty table of a type with no colour to compare', () => {
    const empty = `head\n${formatReference(REFERENCE_NAME, none)}tail\n`;
    expect(checkPasted('kanban', none, empty)).toBeUndefined();
  });

  it('names a type whose pasted table differs or that has no spec, with colours or without', () => {
    expect(checkPasted('pie', one('#222222'), spec)).toMatch(/^pie: .*differs/);
    expect(checkPasted('pie', one('#111111'), undefined)).toMatch(/^pie: no spec/);
    expect(checkPasted('kanban', none, spec)).toMatch(/^kanban: .*differs/);
    expect(checkPasted('kanban', none, undefined)).toMatch(/^kanban: no spec/);
  });
});
