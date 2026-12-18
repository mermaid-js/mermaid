/**
 * `node tools/labels/src/report-cli.ts`: the nightly label report (report.ts) in the job summary.
 * It reads issues and writes nothing to GitHub.
 */
import { summary } from './github.ts';
import { openIssues } from './issues.ts';
import { findUnfinished, renderUnfinished } from './report.ts';

const issues = openIssues();
summary(renderUnfinished(findUnfinished(issues, Date.now()), issues.length));
