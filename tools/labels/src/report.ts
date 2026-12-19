/**
 * The nightly label report (D954): the open issues that the triage agent has not finished with.
 * An issue shows up when it has no issue type, or when its `needs: triage` is more than a day old.
 * A `needs: triage` whose age the timeline does not show is listed on its own, not as old.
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
  /** `needs: triage` with no labelled event in the timeline: its age is unknown. */
  readonly unknownAge: readonly ReportIssue[];
}

export function findUnfinished(issues: readonly ReportIssue[], now: number): Report {
  const triage = issues.filter((issue) => issue.labels.includes(TRIAGE));
  /** How long the issue has had `needs: triage`; null when the timeline does not show it. */
  const age = (issue: ReportIssue): number | null => {
    const since = issue.labeledAt[TRIAGE];
    return since === undefined ? null : now - Date.parse(since);
  };
  return {
    untyped: issues.filter((issue) => issue.type === null),
    waiting: triage.filter((issue) => (age(issue) ?? 0) > DAY_MS),
    unknownAge: triage.filter((issue) => age(issue) === null),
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
    `### \`${TRIAGE}\` of unknown age (${report.unknownAge.length})`,
    '',
    ...report.unknownAge.map(line),
    '',
  ].join('\n');
}
