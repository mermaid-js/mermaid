/**
 * Builds the docs-examples report from what the spec wrote to `report/data/<browser>/`:
 * `report/index.html` (per browser, a table per page, then each example that did not pass
 * with its screenshot, checks and warnings; passing examples are listed with a thumbnail) and
 * `report/summary.md` (the same results as text). Run after the spec:
 * `pnpm exec tsx e2e/docs-examples/build-report.ts`.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPORT, TARGET_LABEL } from './target.ts';

interface Check {
  name: string;
  pass: boolean;
  detail: string;
  expected?: string;
}
interface Result {
  browser: string;
  docs?: string;
  example: { id: string; page: string; line: number; heading: string; source: string };
  checks: Check[];
  warnings: { code: string; message: string }[];
  logs: string[];
  img?: string;
}

const dataDir = join(REPORT, 'data');
if (!existsSync(dataDir)) throw new Error(`No results in ${dataDir}: run the spec first.`);

const order = (id: string) => {
  const [page = '', n = '0'] = id.split(/-(?=\d+$)/);
  return [page, Number(n)] as const;
};
const byId = (a: Result, b: Result) => {
  const [pa, na] = order(a.example.id);
  const [pb, nb] = order(b.example.id);
  return pa === pb ? na - nb : pa.localeCompare(pb);
};

const browsers = readdirSync(dataDir).sort();
const results = new Map<string, Result[]>(
  browsers.map((b) => [
    b,
    readdirSync(join(dataDir, b))
      .filter((f) => f.endsWith('.json'))
      .map((f) => JSON.parse(readFileSync(join(dataDir, b, f), 'utf8')) as Result)
      .sort(byId),
  ])
);

type Status = 'pass' | 'fail' | 'expected';
const statusOf = (r: Result): Status =>
  r.checks.some((c) => !c.pass && c.expected === undefined)
    ? 'fail'
    : r.checks.some((c) => !c.pass)
      ? 'expected'
      : 'pass';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pages = (rs: Result[]) => [...new Set(rs.map((r) => r.example.page))];
const MARK: Record<Status, string> = { pass: '✓', fail: '✗', expected: '~' };

// ---- summary.md
const docsLabel = [...results.values()].flat().find((r) => r.docs)?.docs ?? 'docs';
const md: string[] = [`# Docs examples: ${TARGET_LABEL}, ${docsLabel}`, ''];
for (const [browser, rs] of results) {
  const fails = rs.filter((r) => statusOf(r) === 'fail');
  md.push(`## ${browser}: ${rs.length - fails.length} of ${rs.length} examples pass`, '');
  md.push('| Page | Examples | Pass | Fail | Expected |', '| --- | --- | --- | --- | --- |');
  for (const page of pages(rs)) {
    const of = rs.filter((r) => r.example.page === page);
    const n = (s: Status) => of.filter((r) => statusOf(r) === s).length;
    md.push(`| ${page} | ${of.length} | ${n('pass')} | ${n('fail')} | ${n('expected')} |`);
  }
  md.push('');
  for (const r of rs.filter((x) => statusOf(x) !== 'pass')) {
    md.push(
      `### ${MARK[statusOf(r)]} ${r.example.id}: ${r.example.heading} (${r.example.page}.md:${r.example.line})`,
      ''
    );
    for (const c of r.checks.filter((x) => !x.pass))
      md.push(
        `- **${c.name}**${c.expected ? ` (expected: ${c.expected})` : ''}: ${c.detail.split('\n').join('; ')}`
      );
    md.push('');
  }
}
writeFileSync(join(REPORT, 'summary.md'), md.join('\n'));

// ---- index.html
const card = (r: Result) => {
  const s = statusOf(r);
  const checks = r.checks
    .map(
      (c) =>
        `<tr class="${c.pass ? 'pass' : c.expected ? 'expected' : 'fail'}"><td>${c.pass ? '✓' : c.expected ? '~' : '✗'}</td><td>${esc(c.name)}</td><td><pre>${esc(c.detail)}${c.expected ? `\n\nExpected: ${esc(c.expected)}` : ''}</pre></td></tr>`
    )
    .join('');
  const warnings = r.warnings.length
    ? `<details><summary>${r.warnings.length} warning(s)</summary><pre>${esc(r.warnings.map((w) => `${w.code}: ${w.message}`).join('\n'))}</pre></details>`
    : '';
  const logs = r.logs.length
    ? `<details><summary>${r.logs.length} console message(s)</summary><pre>${esc(r.logs.join('\n'))}</pre></details>`
    : '';
  return `<section class="card ${s}" id="${r.browser}-${r.example.id}">
  <h3>${MARK[s]} ${esc(r.example.id)}: ${esc(r.example.heading)} <small>${esc(r.example.page)}.md:${r.example.line}</small></h3>
  <div class="row">
    <div>${r.img ? `<a href="${r.img}"><img src="${r.img}" loading="lazy"></a>` : '<p class="none">Not rendered</p>'}</div>
    <div><table class="checks">${checks}</table>${warnings}${logs}
      <details><summary>Source</summary><pre>${esc(r.example.source)}</pre></details></div>
  </div>
</section>`;
};

const sections = [...results]
  .map(([browser, rs]) => {
    const fails = rs.filter((r) => statusOf(r) === 'fail').length;
    const rows = pages(rs)
      .map((page) => {
        const of = rs.filter((r) => r.example.page === page);
        const links = of
          .map(
            (r) =>
              `<a class="${statusOf(r)}" href="#${browser}-${r.example.id}" title="${esc(r.example.heading)}">${r.example.id.split('-').pop()}</a>`
          )
          .join(' ');
        return `<tr><td>${page}</td><td>${of.length}</td><td>${of.filter((r) => statusOf(r) === 'fail').length}</td><td class="links">${links}</td></tr>`;
      })
      .join('');
    return `<h2>${browser}: ${rs.length - fails} of ${rs.length} examples pass</h2>
<table class="pages"><tr><th>Page</th><th>Examples</th><th>Failing</th><th>Examples (✗ failing, ~ expected)</th></tr>${rows}</table>
${rs
  .filter((r) => statusOf(r) !== 'pass')
  .map(card)
  .join('\n')}
<details><summary>Passing examples (${rs.filter((r) => statusOf(r) === 'pass').length})</summary>${rs
      .filter((r) => statusOf(r) === 'pass')
      .map(card)
      .join('\n')}</details>`;
  })
  .join('\n');

writeFileSync(
  join(REPORT, 'index.html'),
  `<!doctype html><html><head><meta charset="utf-8"><title>Docs examples: ${esc(TARGET_LABEL)}</title>
<style>
body{font:14px/1.45 system-ui,sans-serif;margin:24px;color:#222}h3{margin:0 0 8px;font-size:15px}small{color:#777;font-weight:normal}
table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:4px 8px;vertical-align:top;text-align:left}
.pages .links a{display:inline-block;min-width:22px;text-align:center;margin:1px;border-radius:3px;text-decoration:none;color:#fff;font-size:12px}
a.pass{background:#2e7d32}a.fail{background:#c62828}a.expected{background:#ef8f00}
.card{border:1px solid #ddd;border-left-width:6px;padding:10px;margin:12px 0}.card.fail{border-left-color:#c62828}.card.pass{border-left-color:#2e7d32}.card.expected{border-left-color:#ef8f00}
.row{display:flex;gap:16px}.row>div:first-child{flex:0 0 420px}.row img{max-width:420px;border:1px solid #eee}
tr.fail td:first-child{color:#c62828}tr.pass td:first-child{color:#2e7d32}tr.expected td:first-child{color:#ef8f00}
pre{margin:0;white-space:pre-wrap;font-size:12px}.none{color:#c62828}
</style></head><body>
<h1>Docs examples</h1>
<p>${esc(TARGET_LABEL)}, ${esc(docsLabel)}. Each fenced <code>mermaid</code> block of the syntax pages, rendered as the docs site renders it (its plugins, <code>securityLevel: 'loose'</code>, a 688 px column of 16 px text with a 24 px line). Checks: it renders; no plugin or layout it needs is missing; no config warning; config it sets has an effect; no label text cut by its box or the drawing; fonts load and resolve to a named font. Test plan mermaid-js/mermaid#9239, chapter 8.</p>
${sections}
</body></html>`
);

for (const [browser, rs] of results) {
  const fails = rs.filter((r) => statusOf(r) === 'fail').length;
  process.stdout.write(`${browser}: ${rs.length - fails} of ${rs.length} examples pass\n`);
}
process.stdout.write(`${join(REPORT, 'index.html')}\n${join(REPORT, 'summary.md')}\n`);
