/**
 * Builds the report of the optional-plugins suite from what the spec wrote: `report/index.html`
 * (screenshots side by side, warnings, checks) and `report/summary.md` (a log report, the same
 * results as text). Run after the spec: `pnpm exec tsx e2e/plugins-absent/build-report.ts`.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join } from 'node:path';
import { CASES } from './cases.ts';

const REPORT = join(import.meta.dirname, 'report');
type Side = 'v12' | 'absent' | 'registered';
const SIDES: readonly Side[] = ['v12', 'absent', 'registered'];

interface Check {
  name: string;
  pass: boolean;
  detail?: string;
}
interface Rec {
  caseId: string;
  side: Side;
  project: string;
  image: string;
  warnings: { code: string; message: string }[];
  console: string[];
  error?: string;
  checks: Check[];
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const md = (s: string): string => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

const meta = JSON.parse(readFileSync(join(REPORT, 'meta.json'), 'utf8')) as { v12: string };
const commit = execSync('git rev-parse --short HEAD', { cwd: import.meta.dirname }).toString().trim();
const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: import.meta.dirname }).toString().trim();
const projects = readdirSync(join(REPORT, 'data')).filter((p) => !p.startsWith('.'));
const date = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

const load = (project: string, caseId: string, side: Side): Rec | undefined => {
  const f = join(REPORT, 'data', project, `${caseId}__${side}.json`);
  return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as Rec) : undefined;
};

const TITLE: Record<Side, string> = {
  v12: `v12 (mermaid ${meta.v12}), nothing registered`,
  absent: 'v13 without the plugin',
  registered: 'v13 with the plugin registered',
};

let html = `<!doctype html><html><head><meta charset="utf-8"><title>Optional plugins: absent, and registered</title>
<style>
body{font-family:system-ui,sans-serif;margin:24px;color:#222}
h1{margin-bottom:4px} .meta{color:#666;margin-bottom:20px}
table.grid{border-collapse:collapse;width:100%;margin-bottom:36px}
.grid td,.grid th{border:1px solid #ddd;vertical-align:top;padding:8px;width:33%}
.grid th{background:#f5f5f5;text-align:left}
img{max-width:100%;border:1px solid #eee;background:#fff}
.pass{color:#18794e}.fail{color:#c00;font-weight:600}
code,pre{font-size:12px} pre{white-space:pre-wrap;background:#f7f7f7;padding:6px;margin:4px 0}
ul{padding-left:18px;margin:6px 0} .verdict{font-size:18px;margin:4px 0 10px}
table.sum{border-collapse:collapse;margin-bottom:28px} .sum td,.sum th{border:1px solid #ddd;padding:4px 10px}
</style></head><body>
<h1>Optional plugins: absent, and registered</h1>
<div class="meta">mermaid-js/mermaid-v13#1636 · step "Each plugin absent: the diagram renders without the feature, with one warning."<br>
v13 at <code>${esc(branch)}@${commit}</code> · v12 baseline <code>mermaid@${esc(meta.v12)}</code> · browsers: ${projects.map(esc).join(', ')} · ${date}</div>`;

let summary = `# Optional plugins: absent, and registered\n\nmermaid-js/mermaid-v13#1636, step "Each plugin absent: the diagram renders without the feature, with one warning."\n\n- v13: \`${branch}@${commit}\`\n- v12 baseline: \`mermaid@${meta.v12}\` (nothing registered)\n- Browsers: ${projects.join(', ')}\n- Run: ${date}\n`;

let failures = 0;
for (const project of projects) {
  html += `<h2>${esc(project)}</h2><table class="sum"><tr><th>Feature</th><th>Plugin</th><th>Without the plugin</th><th>With the plugin</th></tr>`;
  summary += `\n## ${project}\n\n| Feature | Plugin | Without the plugin | With the plugin |\n| --- | --- | --- | --- |\n`;
  for (const c of CASES) {
    const cell = (side: Side): [string, string] => {
      const r = load(project, c.id, side);
      if (!r) return ['<span class="fail">not run</span>', 'not run'];
      const bad = r.checks.filter((k) => !k.pass);
      failures += bad.length;
      return bad.length === 0
        ? ['<span class="pass">✓ pass</span>', '✓ pass']
        : [`<span class="fail">✗ ${bad.map((k) => esc(k.name)).join('; ')}</span>`, `✗ ${bad.map((k) => md(k.name)).join('; ')}`];
    };
    const [ah, am] = cell('absent');
    const [rh, rm] = cell('registered');
    html += `<tr><td>${esc(c.feature)}</td><td><code>${esc(c.pkg)}</code></td><td>${ah}</td><td>${rh}</td></tr>`;
    summary += `| ${md(c.feature)} | \`${c.pkg}\` | ${am} | ${rm} |\n`;
  }
  html += '</table>';

  for (const c of CASES) {
    html += `<h3>${esc(c.feature)} → <code>${esc(c.pkg)}</code></h3>
<div>Expected without the plugin: ${esc(c.fallback)}</div>
<pre>${esc(c.source)}</pre><table class="grid"><tr>${SIDES.map((s) => `<th>${esc(TITLE[s])}</th>`).join('')}</tr><tr>`;
    summary += `\n### ${c.feature} → \`${c.pkg}\` (${project})\n\nExpected without the plugin: ${c.fallback}\n\n\`\`\`\n${c.source}\n\`\`\`\n`;
    for (const side of SIDES) {
      const r = load(project, c.id, side);
      if (!r) {
        html += '<td class="fail">not run</td>';
        continue;
      }
      html += `<td><img src="${esc(r.image)}" alt="${esc(c.id)} ${side}">`;
      if (r.error) html += `<div class="fail">Error: ${esc(r.error)}</div>`;
      html += `<div><b>Warnings (${r.warnings.length})</b>${
        r.warnings.length
          ? `<ul>${r.warnings.map((w) => `<li><code>${esc(w.code)}</code>: ${esc(w.message)}</li>`).join('')}</ul>`
          : side === 'v12'
            ? '<div>v12 returns no warnings; see the console log.</div>'
            : '<div>none</div>'
      }</div>`;
      html += `<div><b>Checks</b><ul>${r.checks
        .map((k) => `<li class="${k.pass ? 'pass' : 'fail'}">${k.pass ? '✓' : '✗'} ${esc(k.name)}${k.detail ? ` <small>(${esc(k.detail)})</small>` : ''}</li>`)
        .join('')}</ul></div>`;
      if (r.console.length) html += `<div><b>Console</b><pre>${esc(r.console.join('\n'))}</pre></div>`;
      html += '</td>';

      summary += `\n**${TITLE[side]}** — screenshot \`${r.image}\`\n\n`;
      if (r.error) summary += `- Error: ${md(r.error)}\n`;
      summary += r.warnings.length
        ? r.warnings.map((w) => `- Warning \`${w.code}\`: ${md(w.message)}\n`).join('')
        : side === 'v12'
          ? '- (v12 returns no warnings)\n'
          : '- No warnings\n';
      summary += r.checks.map((k) => `- ${k.pass ? '✓' : '✗'} ${md(k.name)}${k.detail ? ` (${md(k.detail)})` : ''}\n`).join('');
      if (r.console.length) summary += `- Console:\n\n\`\`\`\n${r.console.join('\n')}\n\`\`\`\n`;
    }
    html += '</tr></table>';
  }
}
html += `<p class="verdict">${failures === 0 ? '<span class="pass">All checks passed.</span>' : `<span class="fail">${failures} check(s) failed.</span>`}</p></body></html>`;
summary += `\n---\n\n${failures === 0 ? 'All checks passed.' : `${failures} check(s) failed.`}\n`;
writeFileSync(join(REPORT, 'index.html'), html);
writeFileSync(join(REPORT, 'summary.md'), summary);
process.stdout.write(`Report: ${join(REPORT, 'index.html')}\nSummary: ${join(REPORT, 'summary.md')}\n${failures} failed check(s)\n`);
