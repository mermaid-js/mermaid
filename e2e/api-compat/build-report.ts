/**
 * Builds the report of the API comparison from what `v12-usage.spec.ts` wrote: `index.html`
 * and `summary.md` (the same results as text) in `report/` (or `report-<version>/`). Run after
 * the spec, with the same `MERMAID_UNDER_TEST`: `pnpm exec tsx e2e/api-compat/build-report.ts`.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SCENARIOS, type Scenario } from './scenarios.ts';
import { REPORT, TARGET_LABEL } from './target.ts';

interface Outcome {
  value?: unknown;
  threw?: string;
  errors: string[];
}
interface Rec {
  id: string;
  v12: Outcome;
  v13: Outcome;
  verdict: 'same' | 'intended' | 'differs';
}

const STEP = '`initialize`, `run`, `render`, `parse`, `detectType` as used in v12.';

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const code = (s: string): string => `<code>${esc(s)}</code>`;
const inline = (s: string): string =>
  esc(s).replace(/`([^`]+)`/g, (_m, c: string) => `<code>${c}</code>`);
const show = (o: Outcome | undefined): string =>
  o === undefined
    ? 'not run'
    : o.threw !== undefined
      ? `threw: ${o.threw}`
      : JSON.stringify(o.value);

const meta = JSON.parse(readFileSync(join(REPORT, 'meta.json'), 'utf8')) as {
  v12: string;
  target?: string;
};
const target = meta.target ?? TARGET_LABEL;
const projects = readdirSync(join(REPORT, 'data')).filter((p) => !p.startsWith('.'));
const date = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

const load = (project: string, id: string): Rec | undefined => {
  try {
    return JSON.parse(readFileSync(join(REPORT, 'data', project, `${id}.json`), 'utf8')) as Rec;
  } catch {
    return undefined;
  }
};

const VERDICT = {
  same: { mark: '✓', text: 'same as v12', cls: 'ok' },
  intended: { mark: '◐', text: 'intended difference', cls: 'mid' },
  differs: { mark: '✗', text: 'differs', cls: 'bad' },
  missing: { mark: '–', text: 'not run', cls: 'mid' },
} as const;

let failures = 0;
const counts = (project: string) => {
  const c = { same: 0, intended: 0, differs: 0, missing: 0 };
  for (const s of SCENARIOS) c[load(project, s.id)?.verdict ?? 'missing']++;
  return c;
};

const why = (s: Scenario): string => (s.expected ? `${s.expected.reason} (${s.expected.ref})` : '');

let summary = `# v12 API usage on v13\n\nTest plan mermaid-js/mermaid-v13#1636, section 4.\n\n## ${STEP}\n\n`;
let html = `<!doctype html><html><head><meta charset="utf-8"><title>v12 API usage on v13</title><style>
body{font:15px/1.5 system-ui,sans-serif;margin:24px;max-width:1300px;color:#222}
h1{margin-bottom:4px}.meta{color:#666;margin-bottom:20px}
.step{border:2px solid #ccc;border-radius:8px;padding:14px 18px;margin:16px 0;font-size:17px}
.step.ok{border-color:#2a8a3e;background:#eef8f0}.step.bad{border-color:#c0392b;background:#fbeeee}
.step b{font-size:19px}
table{border-collapse:collapse;width:100%;margin:8px 0 24px}th,td{border:1px solid #ddd;padding:6px 8px;vertical-align:top;text-align:left}
th{background:#f4f4f4}td pre{margin:0;white-space:pre-wrap;font-size:12px}td.r{font-family:ui-monospace,monospace;font-size:12px;word-break:break-word;max-width:300px}
.ok{color:#2a8a3e}.mid{color:#b07b00}.bad{color:#c0392b}.why{color:#555;font-size:13px}
</style></head><body><h1>v12 API usage on v13</h1>
<div class="meta">Test plan mermaid-js/mermaid-v13#1636, section 4 · v13: ${code(target)} · v12 baseline ${code(`mermaid@${meta.v12}`)} · browsers: ${projects.map(esc).join(', ')} · ${date}</div>`;

for (const project of projects) {
  const c = counts(project);
  failures += c.differs;
  const ok = c.differs === 0 && c.missing === 0;
  const line = `${c.same} same as v12, ${c.intended} intended differences, ${c.differs} unexpected differences${c.missing ? `, ${c.missing} not run` : ''}`;
  html += `<div class="step ${ok ? 'ok' : 'bad'}"><b>${inline(STEP)}</b><br>${ok ? '✓ Passed' : '✗ Not passed'} (${esc(project)}): ${esc(line)}.<br><span class="why">Each scenario runs once with v12 and once with v13, each in a fresh page, and the two results are compared. An intended difference is one v13 makes on purpose; its reason and the decision behind it are shown.</span></div>`;
  summary += `**${ok ? '✓ Passed' : '✗ Not passed'}** (${project}): ${line}.\n\n- v13: \`${target}\`\n- v12 baseline: \`mermaid@${meta.v12}\`\n- Run: ${date}\n\n`;

  html += `<h2>${esc(project)}</h2><table><tr><th>API</th><th>Scenario</th><th>v12 code</th><th>v12 result</th><th>v13 result</th><th>Verdict</th></tr>`;
  summary += `## ${project}\n\n| API | Scenario | Verdict | Note |\n| --- | --- | --- | --- |\n`;
  for (const s of SCENARIOS) {
    const r = load(project, s.id);
    const v = VERDICT[r?.verdict ?? 'missing'];
    const note = r?.verdict === 'intended' ? why(s) : (s.sameMeans ?? '');
    html += `<tr><td>${esc(s.api)}</td><td>${inline(s.title)}</td><td><pre>${esc(s.usage)}</pre></td><td class="r">${esc(show(r?.v12))}</td><td class="r">${esc(show(r?.v13))}</td><td class="${v.cls}">${v.mark} ${v.text}${note ? `<div class="why">${inline(note)}</div>` : ''}${r && r.v13.errors.length ? `<div class="why">v13 console: ${esc(r.v13.errors.join(' | ').slice(0, 300))}</div>` : ''}</td></tr>`;
    summary += `| ${s.api} | ${s.title.replace(/\|/g, '\\|')} | ${v.mark} ${v.text} | ${note.replace(/\|/g, '\\|')} |\n`;
  }
  html += '</table>';
  summary += '\n';
}

const intended = SCENARIOS.filter((s) => s.expected);
summary += `## Intended differences\n\n${intended.map((s) => `- **${s.title}**: ${why(s)}`).join('\n')}\n`;
html += `<h2>Intended differences</h2><ul>${intended.map((s) => `<li><b>${inline(s.title)}</b>: ${inline(why(s))}</li>`).join('')}</ul></body></html>`;

writeFileSync(join(REPORT, 'index.html'), html);
writeFileSync(join(REPORT, 'summary.md'), summary);
process.stdout.write(
  `Report: ${join(REPORT, 'index.html')}\nSummary: ${join(REPORT, 'summary.md')}\n${failures} unexpected difference(s)\n`
);
