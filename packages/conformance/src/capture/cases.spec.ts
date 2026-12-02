import { describe, expect, it } from 'vitest';
import { CAPTURE_OF, HEADERS } from '../detection-cases.ts';
import type { ParitySuite } from '../corpus.ts';
import { importTypeFiles } from '../type-files.ts';
import { caseItem, caseItems, caseReader } from './cases.ts';
import { StaleCaptureError } from './reader.ts';
import { CAPTURE_TYPES } from './sources.ts';

describe('spec cases as capture lines (#1618)', () => {
  it("captures a detector row's cases with the type whose adapter reports it, else with flowchart", async () => {
    const suites = await importTypeFiles('suite.ts', (m) => m.parity as readonly ParitySuite[]);
    const reporter = new Map(
      suites.flatMap(({ dir, module }) =>
        module.flatMap(({ adapter }) => adapter.v12Types.map((t) => [t, dir] as const))
      )
    );
    expect(Object.keys(CAPTURE_OF)).toEqual(Object.keys(HEADERS));
    const unreported: string[] = [];
    for (const [row, type] of Object.entries(CAPTURE_OF)) {
      expect(CAPTURE_TYPES, row).toContain(type);
      if (!reporter.has(row)) unreported.push(row);
      expect(type, row).toBe(reporter.get(row) ?? 'flowchart');
    }
    expect(unreported).toEqual(['c4beta', 'swimlane', 'json']);
  }, 120_000);

  it('keys a case by its prefix and the hash of its text, in its own type only', () => {
    const item = caseItem('detection', 'pie\n  x\n');
    expect(item.id).toMatch(/^detection\/[0-9a-f]{16}$/);
    expect(item.source).toBe('pie\n  x\n');
    const cases = [
      { type: 'pie', text: 'pie\n  x\n' },
      { type: 'class', text: 'classDiagram\n' },
    ];
    expect(caseItems('detection', cases, 'pie')).toEqual([item]);
  });

  it('fails as stale, naming the command, for a case the capture lacks', () => {
    const read = caseReader('detection', 'detect');
    expect(() => read({ type: 'pie', text: 'pie never captured\n' })).toThrow(StaleCaptureError);
    expect(() => read({ type: 'pie', text: 'pie never captured\n' })).toThrow(
      'pnpm capture:v12 pie'
    );
  });
});
