import { describe, expect, it } from 'vitest';
import { findUnfinished, renderUnfinished, type ReportIssue } from './report.ts';

const now = Date.parse('2026-12-18T12:00:00Z');
const issue = (
  number: number,
  type: string | null,
  labeledAt: Record<string, string> = {}
): ReportIssue => ({
  number,
  title: `Issue ${number}`,
  url: `https://example.com/${number}`,
  type,
  labels: Object.keys(labeledAt),
  labeledAt,
});

describe('the nightly label report (D954)', () => {
  it('lists issues with no type, and needs: triage older than a day', () => {
    const issues = [
      issue(1, null),
      issue(2, 'Bug', { 'needs: triage': '2026-12-16T00:00:00Z' }),
      issue(3, 'Bug', { 'needs: triage': '2026-12-18T00:00:00Z' }),
      issue(4, 'Feature'),
      { ...issue(5, 'Bug'), labels: ['needs: triage'] },
    ];
    const report = findUnfinished(issues, now);
    expect(report.untyped.map((i) => i.number)).toEqual([1]);
    expect(report.waiting.map((i) => i.number)).toEqual([2]);
    // No labelled event in its timeline: its age is unknown, not old.
    expect(report.unknownAge.map((i) => i.number)).toEqual([5]);
    const text = renderUnfinished(report, issues.length);
    expect(text).toContain('Of 5 open issues, 1 have no issue type and 1 have had `needs: triage`');
    expect(text).toContain('- [#2](https://example.com/2) Issue 2');
    expect(text).toContain(
      '### `needs: triage` of unknown age (1)\n\n- [#5](https://example.com/5) Issue 5'
    );
  });

  it('never counts a needs: triage of unknown age as old, however late the run', () => {
    const unknown = { ...issue(6, 'Bug'), labels: ['needs: triage'] };
    const report = findUnfinished([unknown], Date.parse('2030-01-01T00:00:00Z'));
    expect(report.waiting).toEqual([]);
    expect(report.unknownAge).toEqual([unknown]);
  });
});
