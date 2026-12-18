/**
 * The nightly label report (D954): the open issues that the triage agent has not finished with.
 * An issue shows up when it has no issue type, or when its `needs: triage` is more than a day old.
 * It only reports; fixing them is the triage agent's work.
 */
import { TRIAGE } from './needs.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ReportIssue {
  readonly number: number;
  readonly title: string;
  readonly url: string;
  readonly type: string | null;
  readonly labels: readonly string[];
  readonly labeledAt: Readonly<Record<string, string>>;
}

export interface Report {
  readonly untyped: readonly ReportIssue[];
  readonly waiting: readonly ReportIssue[];
}

export function findUnfinished(issues: readonly ReportIssue[], now: number): Report {
  const old = (issue: ReportIssue) => {
    const since = issue.labeledAt[TRIAGE];
    // Added so long ago that the timeline no longer shows it: old too.
    return since === undefined || now - Date.parse(since) > DAY_MS;
  };
  return {
    untyped: issues.filter((issue) => issue.type === null),
    waiting: issues.filter((issue) => issue.labels.includes(TRIAGE) && old(issue)),
  };
}

const line = (issue: ReportIssue): string =>
  `- [#${issue.number}](${issue.url}) ${issue.title.replaceAll('\n', ' ')}`;

export function renderUnfinished(report: Report, total: number): string {
  return [
    '## Open issues the triage agent has not finished',
    '',
    `Of ${total} open issues, ${report.untyped.length} have no issue type and ${report.waiting.length} have had \`${TRIAGE}\` for more than a day.`,
    '',
    `### No issue type (${report.untyped.length})`,
    '',
    ...report.untyped.map(line),
    '',
    `### \`${TRIAGE}\` for more than a day (${report.waiting.length})`,
    '',
    ...report.waiting.map(line),
    '',
  ].join('\n');
}
