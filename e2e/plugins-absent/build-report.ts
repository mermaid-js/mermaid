/**
 * Builds the report of the optional-plugins suite from what the spec wrote: `report/index.html`
 * (screenshots side by side, warnings, checks) and `report/summary.md` (a log report, the same
 * results as text). Run after the spec: `pnpm exec tsx e2e/plugins-absent/build-report.ts`, with
 * the same `MERMAID_UNDER_TEST` as the run (`target.ts`), which picks the report folder.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CASES } from './cases.ts';
import { REPORT, TARGET_LABEL } from './target.ts';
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
  compare?: Check[];
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const md = (s: string): string => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

const meta = JSON.parse(readFileSync(join(REPORT, 'meta.json'), 'utf8')) as {
  v12: string;
  /** What the run tested (`target.ts`); older runs did not write it. */
  target?: string;
  /** Each package's version, when the run tested installed packages. */
  versions?: Record<string, string>;
};
const target = meta.target ?? TARGET_LABEL;
const installed = meta.versions !== undefined;
/** The installed packages and their versions, for the report's header. */
const versionList = Object.entries(meta.versions ?? {}).map(([name, v]) => `${name}@${v}`);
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

/** The two steps of the test plan this suite checks, as the plan words them. */
const STEPS = [
  {
    n: 1,
    text: 'Each plugin absent: the diagram renders without the feature, with one warning.',
    how: 'v13 without the plugin: it renders, with exactly one warning of the code the plan names (naming the package where the plan says so), and the feature is not drawn.',
    checks: (r: Rec): Check[] | undefined => r.checks,
  },
  {
    n: 2,
    text: 'The fallback looks acceptable next to v12\'s rendering, not just "no error".',
    how: "The same render measured against v12's: the same nodes and edges, every label readable, no label clipped more than in v12, and a similar size. The screenshots are beside the checks for the rest.",
    checks: (r: Rec): Check[] | undefined => r.compare,
  },
] as const;

/** A step's verdict over every browser and case: failed checks, and cases with no result. */
function verdict(step: (typeof STEPS)[number]): { failed: number; missing: number; cases: number } {
  let failed = 0;
  let missing = 0;
  let cases = 0;
  for (const project of projects)
    for (const c of CASES) {
      cases++;
      const r = load(project, c.id, 'absent');
      const checks = r && step.checks(r);
      if (!checks) missing++;
      else failed += checks.filter((k) => !k.pass).length;
    }
  return { failed, missing, cases };
}

/** Step 3: the plugins registered in a bundled app (`bundled.spec.ts`), per bundler. */
interface BundledRec {
  caseId: string;
  bundler: string;
  image?: string;
  warnings?: { code: string; message: string }[];
  errors?: string[];
  checks: Check[];
}
const STEP3 = {
  n: 3,
  text: 'Each plugin registered in a bundled app: explicitly, through the register functions (registerExternalDiagrams, registerLayoutLoaders, registerIconPacks …), and found by @mermaid-js/bundler-plugin.',
  how: `The five plugins installed ${installed ? 'from the npm registry' : 'from their packed tarballs'}, registered in code and built into a production bundle: each diagram renders with the feature drawn, no warning and no page error, and ELK and MathJax load in their own chunks on first use.`,
  retired:
    '"Found by @mermaid-js/bundler-plugin" is not tested: D585 retired that package, and apps register plugins in code.',
};
const BUNDLED = join(REPORT, 'bundled');
const bundlers = existsSync(BUNDLED) ? readdirSync(BUNDLED).filter((b) => !b.startsWith('.')) : [];
const loadBundled = (bundler: string, id: string): BundledRec | undefined => {
  const f = join(BUNDLED, bundler, `${id}.json`);
  return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as BundledRec) : undefined;
};
function verdict3(): { failed: number; missing: number; cases: number } {
  let failed = 0;
  let missing = 0;
  let cases = 0;
  for (const b of bundlers)
    for (const id of ['_first-load', ...CASES.map((c) => c.id)]) {
      cases++;
      const r = loadBundled(b, id);
      if (!r) missing++;
      else failed += r.checks.filter((k) => !k.pass).length;
    }
  return { failed, missing, cases };
}
const v3 = verdict3();
const step3State =
  bundlers.length === 0
    ? '<span class="missing">not run</span>'
    : v3.failed > 0
      ? `<span class="fail">✗ ${v3.failed} check(s) failed</span>`
      : '<span class="pass">✓ passed</span>';

const stepBox =
  STEPS.map((step) => {
    const v = verdict(step);
    const state =
      v.failed > 0
        ? `<span class="fail">✗ ${v.failed} check(s) failed</span>`
        : `<span class="pass">✓ passed</span>`;
    const gap = v.missing
      ? ` <span class="missing">(${v.missing} of ${v.cases} results not run)</span>`
      : '';
    return `<div class="step"><div class="steplabel">Step ${step.n}</div><div class="steptext">${esc(step.text)}</div><div class="stepverdict">${state}${gap}</div><div class="stephow">${esc(step.how)}</div></div>`;
  }).join('') +
  `<div class="step"><div class="steplabel">Step ${STEP3.n}</div><div class="steptext">${esc(STEP3.text)}</div><div class="stepverdict">${step3State}${
    v3.missing && bundlers.length
      ? ` <span class="missing">(${v3.missing} of ${v3.cases} results not run)</span>`
      : ''
  }${bundlers.length ? ` <span class="stephow">· ${bundlers.map(esc).join(', ')}</span>` : ''}</div><div class="stephow">${esc(STEP3.how)}</div><div class="stephow retired">${esc(STEP3.retired)}</div></div>`;

let html = `<!doctype html><html><head><meta charset="utf-8"><title>Optional plugins: absent, and registered</title>
<style>
body{font-family:system-ui,sans-serif;margin:24px;color:#222}
h1{margin-bottom:4px} .meta{color:#666;margin-bottom:20px}
table.grid{border-collapse:collapse;width:100%;margin-bottom:36px}
.grid td,.grid th{border:1px solid #ddd;vertical-align:top;padding:8px;width:33%}
.grid th{background:#f5f5f5;text-align:left}
.steps{display:flex;gap:16px;margin:8px 0 28px;flex-wrap:wrap}
.step{min-width:300px} .retired{margin-top:6px;font-style:italic;color:#8a5a00}
table.bundled{border-collapse:collapse;width:100%;margin-bottom:36px}
.bundled td,.bundled th{border:1px solid #ddd;vertical-align:top;padding:8px}
.bundled th{background:#f5f5f5;text-align:left} .bundled td.shot{width:45%}
.step{flex:1;border:2px solid #2b6cb0;border-radius:8px;padding:14px 18px;background:#f3f8fd}
.steplabel{font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#2b6cb0}
.steptext{font-size:21px;font-weight:700;line-height:1.3;margin:6px 0 8px}
.stepverdict{font-size:17px;font-weight:700;margin-bottom:6px} .stephow{color:#444;font-size:14px}
.missing{color:#b7791f;font-weight:600;font-size:14px}
.stephead{font-weight:700;font-size:15px;color:#2b6cb0;margin-top:10px;border-top:1px solid #cfe0f1;padding-top:6px}
th.stepcol{background:#e7f0fa;color:#1a4e86}
img{max-width:100%;border:1px solid #eee;background:#fff}
.pass{color:#18794e}.fail{color:#c00;font-weight:600}
code,pre{font-size:12px} pre{white-space:pre-wrap;background:#f7f7f7;padding:6px;margin:4px 0}
ul{padding-left:18px;margin:6px 0} .verdict{font-size:18px;margin:4px 0 10px}
table.sum{border-collapse:collapse;margin-bottom:28px} .sum td,.sum th{border:1px solid #ddd;padding:4px 10px}
</style></head><body>
<h1>Optional plugins: absent, and registered</h1>
<div class="meta">Test plan mermaid-js/mermaid-v13#1636, section "Optional plugins: absent, and registered"<br>
v13: <code>${esc(target)}</code>${installed ? ` (${versionList.map((v) => `<code>${esc(v)}</code>`).join(', ')})` : ''} · v12 baseline <code>mermaid@${esc(meta.v12)}</code> · browsers: ${projects.map(esc).join(', ')} · ${date}</div>
<div class="steps">${stepBox}</div>`;

let summary = `# Optional plugins: absent, and registered\n\nTest plan mermaid-js/mermaid-v13#1636, section "Optional plugins: absent, and registered".\n\n${STEPS.map(
  (step) => {
    const v = verdict(step);
    return `## Step ${step.n}: ${step.text}\n\n**${v.failed > 0 ? `✗ ${v.failed} check(s) failed` : '✓ Passed'}**${v.missing ? ` (${v.missing} of ${v.cases} results not run)` : ''}. ${step.how}\n`;
  }
).join(
  '\n'
)}\n## Step ${STEP3.n}: ${STEP3.text}\n\n**${bundlers.length === 0 ? 'Not run' : v3.failed > 0 ? `✗ ${v3.failed} check(s) failed` : '✓ Passed'}**${bundlers.length ? ` (${bundlers.join(', ')})` : ''}. ${STEP3.how}\n\n_${STEP3.retired}_\n\n- v13: \`${target}\`\n${installed ? `- Packages: ${versionList.map((v) => `\`${v}\``).join(', ')}\n` : ''}- v12 baseline: \`mermaid@${meta.v12}\` (nothing registered)\n- Browsers: ${projects.join(', ')}\n- Run: ${date}\n`;

let failures = 0;
for (const project of projects) {
  html += `<h2>${esc(project)}</h2><table class="sum"><tr><th>Feature</th><th>Plugin</th><th class="stepcol">Step 1 · Without the plugin</th><th class="stepcol">Step 2 · Fallback next to v12</th><th>With the plugin</th></tr>`;
  summary += `\n## ${project}\n\n| Feature | Plugin | Step 1 · Without the plugin | Step 2 · Fallback next to v12 | With the plugin |\n| --- | --- | --- | --- | --- |\n`;
  for (const c of CASES) {
    const cell = (side: Side, compare = false): [string, string] => {
      const r = load(project, c.id, side);
      if (!r || (compare && !r.compare)) return ['<span class="fail">not run</span>', 'not run'];
      const bad = (compare ? (r.compare ?? []) : r.checks).filter((k) => !k.pass);
      failures += bad.length;
      return bad.length === 0
        ? ['<span class="pass">✓ pass</span>', '✓ pass']
        : [
            `<span class="fail">✗ ${bad.map((k) => esc(k.name)).join('; ')}</span>`,
            `✗ ${bad.map((k) => md(k.name)).join('; ')}`,
          ];
    };
    const [ah, am] = cell('absent');
    const [ch, cm] = cell('absent', true);
    const [rh, rm] = cell('registered');
    html += `<tr><td>${esc(c.feature)}</td><td><code>${esc(c.pkg)}</code></td><td>${ah}</td><td>${ch}</td><td>${rh}</td></tr>`;
    summary += `| ${md(c.feature)} | \`${c.pkg}\` | ${am} | ${cm} | ${rm} |\n`;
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
      const checksHead =
        side === 'absent'
          ? `<div class="stephead">Step 1: ${esc(STEPS[0].text)}</div>`
          : '<b>Checks</b>';
      html += `<div>${checksHead}<ul>${r.checks
        .map(
          (k) =>
            `<li class="${k.pass ? 'pass' : 'fail'}">${k.pass ? '✓' : '✗'} ${esc(k.name)}${k.detail ? ` <small>(${esc(k.detail)})</small>` : ''}</li>`
        )
        .join('')}</ul></div>`;
      if (r.compare)
        html += `<div><div class="stephead">Step 2: ${esc(STEPS[1].text)}</div><ul>${r.compare
          .map(
            (k) =>
              `<li class="${k.pass ? 'pass' : 'fail'}">${k.pass ? '✓' : '✗'} ${esc(k.name)}${k.detail ? ` <small>(${esc(k.detail)})</small>` : ''}</li>`
          )
          .join('')}</ul></div>`;
      if (r.console.length)
        html += `<div><b>Console</b><pre>${esc(r.console.join('\n'))}</pre></div>`;
      html += '</td>';

      summary += `\n**${TITLE[side]}** — screenshot \`${r.image}\`\n\n`;
      if (r.error) summary += `- Error: ${md(r.error)}\n`;
      summary += r.warnings.length
        ? r.warnings.map((w) => `- Warning \`${w.code}\`: ${md(w.message)}\n`).join('')
        : side === 'v12'
          ? '- (v12 returns no warnings)\n'
          : '- No warnings\n';
      const line = (k: Check): string =>
        `- ${k.pass ? '✓' : '✗'} ${md(k.name)}${k.detail ? ` (${md(k.detail)})` : ''}\n`;
      if (side === 'absent') summary += `\n**Step 1: ${STEPS[0].text}**\n\n`;
      summary += r.checks.map(line).join('');
      if (r.compare)
        summary += `\n**Step 2: ${md(STEPS[1].text)}**\n\n${r.compare.map(line).join('')}`;
      if (r.console.length) summary += `- Console:\n\n\`\`\`\n${r.console.join('\n')}\n\`\`\`\n`;
    }
    html += '</tr></table>';
  }
}
for (const b of bundlers) {
  html += `<h2>Step ${STEP3.n} · bundled app (${esc(b)})</h2><div class="stephead">Step ${STEP3.n}: ${esc(STEP3.text)}</div><p class="retired">${esc(STEP3.retired)}</p>`;
  summary += `\n## Step ${STEP3.n}: bundled app (${b})\n\n`;
  const first = loadBundled(b, '_first-load');
  const list = (checks: Check[]): string =>
    `<ul>${checks
      .map(
        (k) =>
          `<li class="${k.pass ? 'pass' : 'fail'}">${k.pass ? '✓' : '✗'} ${esc(k.name)}${k.detail ? ` <small>(${esc(k.detail)})</small>` : ''}</li>`
      )
      .join('')}</ul>`;
  const lines = (checks: Check[]): string =>
    checks
      .map((k) => `- ${k.pass ? '✓' : '✗'} ${md(k.name)}${k.detail ? ` (${md(k.detail)})` : ''}\n`)
      .join('');
  html += `<h3>First load</h3>${first ? list(first.checks) : '<p class="fail">not run</p>'}`;
  summary += `### First load\n\n${first ? lines(first.checks) : 'not run\n'}`;
  if (first) failures += first.checks.filter((k) => !k.pass).length;
  html +=
    '<table class="bundled"><tr><th>Feature</th><th>Bundled render</th><th>Warnings and checks</th></tr>';
  for (const c of CASES) {
    const r = loadBundled(b, c.id);
    summary += `\n### ${c.feature} → \`${c.pkg}\` (bundled, ${b})\n\n`;
    if (!r) {
      html += `<tr><td>${esc(c.feature)}<br><code>${esc(c.pkg)}</code></td><td colspan="2" class="fail">not run</td></tr>`;
      summary += 'not run\n';
      continue;
    }
    failures += r.checks.filter((k) => !k.pass).length;
    const warnings = r.warnings ?? [];
    html += `<tr><td>${esc(c.feature)}<br><code>${esc(c.pkg)}</code></td><td class="shot">${
      r.image ? `<img src="${esc(r.image)}" alt="${esc(c.id)} bundled">` : ''
    }</td><td><b>Warnings (${warnings.length})</b>${
      warnings.length
        ? `<ul>${warnings.map((w) => `<li><code>${esc(w.code)}</code>: ${esc(w.message)}</li>`).join('')}</ul>`
        : '<div>none</div>'
    }<b>Checks</b>${list(r.checks)}</td></tr>`;
    if (r.image) summary += `Screenshot \`${r.image}\`\n\n`;
    summary += warnings.length
      ? warnings.map((w) => `- Warning \`${w.code}\`: ${md(w.message)}\n`).join('')
      : '- No warnings\n';
    summary += lines(r.checks);
  }
  html += '</table>';
}
html += `<p class="verdict">${failures === 0 ? '<span class="pass">All checks passed.</span>' : `<span class="fail">${failures} check(s) failed.</span>`}</p></body></html>`;
summary += `\n---\n\n${failures === 0 ? 'All checks passed.' : `${failures} check(s) failed.`}\n`;
writeFileSync(join(REPORT, 'index.html'), html);
writeFileSync(join(REPORT, 'summary.md'), summary);
process.stdout.write(
  `Report: ${join(REPORT, 'index.html')}\nSummary: ${join(REPORT, 'summary.md')}\n${failures} failed check(s)\n`
);
