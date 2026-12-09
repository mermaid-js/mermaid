import { describe, expect, it } from 'vitest';
import { caseItem, caseItems, caseReader } from './cases.ts';
import { StaleCaptureError } from './reader.ts';

describe('spec cases as capture lines (#1618)', () => {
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
