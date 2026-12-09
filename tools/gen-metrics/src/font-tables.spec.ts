import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fontTableFiles, fontTableJson } from './font-tables.ts';
import { OPT_IN_FACES } from './opt-in-metrics.ts';

// A format 1 entry as core's `FontTable` has it; mermaid's opt-in-font-tables.spec.ts checks the
// files with core's own check.
interface FontTable {
  format: 1;
  family: string;
  ascent: number;
  descent: number;
  lineGap: number;
  regular: string;
  bold: string;
}

describe('gen:fonts (D895)', () => {
  it('writes a format 1 fontTables entry from a row', () => {
    const row = [800, 200, 10, '0a'.repeat(191), '0b'.repeat(191)] as const;
    const table = JSON.parse(fontTableJson('acme sans', row)) as FontTable;
    expect(table).toEqual({
      format: 1,
      family: 'acme sans',
      ascent: 800,
      descent: 200,
      lineGap: 10,
      regular: row[3],
      bold: row[4],
    });
  });

  it('writes mermaid/fonts/trebuchet-ms.json and verdana.json from the opt-in rows', () => {
    const files = fontTableFiles();
    expect([...files.keys()].map((p) => basename(p))).toEqual([
      'trebuchet-ms.json',
      'verdana.json',
      'recursive.json',
    ]);
    for (const [path, content] of [...files].slice(0, 2)) {
      const table = JSON.parse(content) as FontTable;
      expect(OPT_IN_FACES[table.family], path).toEqual([
        table.ascent,
        table.descent,
        table.lineGap,
        table.regular,
        table.bold,
      ]);
      // The committed file is what `pnpm gen:fonts` writes (also checked by `pnpm check:static`).
      expect(readFileSync(path, 'utf8'), path).toBe(content);
    }
  });

  it('fails on an opt-in family with no row', () => {
    expect(() => fontTableFiles({})).toThrow('opt-in-metrics.ts has no row for trebuchet ms');
  });

  it('copies the hand-made tables as they are, after the generated ones', () => {
    const [path = '', content] = [...fontTableFiles()].at(-1) ?? [];
    expect(basename(path)).toBe('recursive.json');
    expect(content).toBe(readFileSync(new URL('../fonts/recursive.json', import.meta.url), 'utf8'));
    expect(readFileSync(path, 'utf8')).toBe(content);
  });
});
