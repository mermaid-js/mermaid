/**
 * Builds the report of the dynamic-features suite from what its specs wrote (`security-level.spec.ts`,
 * `tooltips.spec.ts`, `icons.spec.ts`, `math.spec.ts`, `html-labels.spec.ts`, `click.spec.ts`,
 * `a11y.spec.ts`):
 * `index.html` and `summary.md` (the same results as text) in `report/` (or `report-<version>/`).
 * Run after the spec, with the same `MERMAID_UNDER_TEST`:
 * `pnpm exec tsx e2e/dynamic-features/build-report.ts`.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { INPUTS, LEVELS, STRICTER, type Intended, type Level } from './cases.ts';
import type { Observation } from './observe.ts';
import { REPORT, TARGET_LABEL } from './target.ts';
import { TOOLTIP_CASES } from './tooltip-cases.ts';
import type { TooltipObservation } from './tooltips.spec.ts';
import { ICON_CASES } from './icon-cases.ts';
import type { IconObservation } from './icons.spec.ts';
import { MATH_CASES } from './math-cases.ts';
import type { MathObservation } from './math.spec.ts';
import { HTML_LABEL_CASES } from './html-label-cases.ts';
import type { HtmlLabelObservation } from './html-labels.spec.ts';
import { CLICK_CASES } from './click-cases.ts';
import type { ClickObservation } from './click.spec.ts';
import { A11Y_CASES } from './a11y-cases.ts';
import type { A11yObservation } from './a11y.spec.ts';

interface Side {
  seen: Observation;
  errors: string[];
}
interface Rec {
  id: string;
  v12?: Side;
  v13: Side;
  want?: unknown;
  verdict: 'same' | 'intended' | 'differs';
  why?: Intended;
}

const STEP = '`securityLevel`: `strict`, `loose`, `antiscript`, `sandbox`.';

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const code = (s: string): string => `<code>${esc(s)}</code>`;
const inline = (s: string): string =>
  esc(s).replace(/`([^`]+)`/g, (_m, c: string) => `<code>${c}</code>`);

/** An observation as one line, without the empty fields. */
const show = (side: Side | undefined): string => {
  if (!side) return 'not run';
  const { drawn, error, links, calls, labelTags, scriptRan, warnings } = side.seen;
  const parts = [drawn === 'svg' ? '' : `drawn: ${drawn}${error ? ` (${error})` : ''}`];
  if (links.length)
    parts.push(
      `links: ${links.map((l) => `${l.label} → ${l.href}${l.target ? ` (${l.target})` : ''}`).join(', ')}`
    );
  if (calls.length)
    parts.push(`calls: ${calls.map((c) => `${c[0]}(${c.slice(1).join(', ')})`).join(', ')}`);
  if (labelTags.length) parts.push(`label HTML: ${labelTags.join(', ')}`);
  parts.push(scriptRan ? 'SCRIPT RAN' : 'no script ran');
  if (warnings.length) parts.push(`warnings: ${warnings.join(', ')}`);
  return parts.filter(Boolean).join('; ');
};

const meta = JSON.parse(readFileSync(join(REPORT, 'meta.json'), 'utf8')) as {
  v12: string;
  target?: string;
};
const target = meta.target ?? TARGET_LABEL;
const projects = readdirSync(join(REPORT, 'data')).filter((p) => !p.startsWith('.'));
const date = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
const levels: readonly Level[] = [...LEVELS, STRICTER];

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
let summary = `# Dynamic features in v12 and v13\n\nTest plan mermaid-js/mermaid-v13#1636, section 3.\n\n## ${STEP}\n\n`;
let html = `<!doctype html><html><head><meta charset="utf-8"><title>Dynamic features in v12 and v13</title><style>
body{font:15px/1.5 system-ui,sans-serif;margin:24px;max-width:1400px;color:#222}
h1{margin-bottom:4px}.meta{color:#666;margin-bottom:20px}
.step{border:2px solid #ccc;border-radius:8px;padding:14px 18px;margin:16px 0;font-size:17px}
.step.ok{border-color:#2a8a3e;background:#eef8f0}.step.bad{border-color:#c0392b;background:#fbeeee}
.step b{font-size:19px}
table{border-collapse:collapse;width:100%;margin:8px 0 24px}th,td{border:1px solid #ddd;padding:6px 8px;vertical-align:top;text-align:left}
th{background:#f4f4f4}td.m{text-align:center;font-size:18px}td.r{font-family:ui-monospace,monospace;font-size:12px;word-break:break-word;max-width:380px}
.ok{color:#2a8a3e}.mid{color:#b07b00}.bad{color:#c0392b}.why{color:#555;font-size:13px}
</style></head><body><h1>Dynamic features in v12 and v13</h1>
<div class="meta">Test plan mermaid-js/mermaid-v13#1636, section 3 · v13: ${code(target)} · v12 baseline ${code(`mermaid@${meta.v12}`)} · browsers: ${projects.map(esc).join(', ')} · ${date}</div>`;

const levelProjects = projects.filter((p) =>
  INPUTS.some((i) => load(p, `${LEVELS[0]!.id}--${i.id}`) !== undefined)
);
for (const project of levelProjects) {
  const c = { same: 0, intended: 0, differs: 0, missing: 0 };
  const recs = new Map<string, Rec | undefined>();
  for (const level of levels)
    for (const input of INPUTS) {
      const r = load(project, `${level.id}--${input.id}`);
      recs.set(`${level.id}--${input.id}`, r);
      c[r?.verdict ?? 'missing']++;
    }
  failures += c.differs;
  const ok = c.differs === 0 && c.missing === 0;
  const line = `${c.same} same as v12 (or, for \`stricter\`, as expected), ${c.intended} intended differences, ${c.differs} unexpected differences${c.missing ? `, ${c.missing} not run` : ''}`;
  html += `<div class="step ${ok ? 'ok' : 'bad'}"><b>${inline(STEP)}</b><br>${ok ? '✓ Passed' : '✗ Not passed'} (${esc(project)}): ${inline(line)}.<br><span class="why">Each level is set on each input, drawn once with v12 and once with v13, each in a fresh page, and what the page shows is compared: the links, the callbacks a click runs, the HTML kept in labels, and whether script from the diagram ran. <code>stricter</code> is v13 only and is checked against what the input expects.</span></div>`;
  summary += `**${ok ? '✓ Passed' : '✗ Not passed'}** (${project}): ${line}.\n\n- v13: \`${target}\`\n- v12 baseline: \`mermaid@${meta.v12}\`\n- Run: ${date}\n\n`;

  // The matrix: one row per input, one column per level.
  html += `<h2>${esc(project)}</h2><table><tr><th>Input</th>${levels.map((l) => `<th>${code(l.value ?? '(unset)')}</th>`).join('')}</tr>`;
  summary += `## ${project}\n\n| Input | ${levels.map((l) => `\`${l.value ?? '(unset)'}\``).join(' | ')} |\n| --- |${levels.map(() => ' :-: |').join('')}\n`;
  for (const input of INPUTS) {
    const cells = levels.map(
      (l) => VERDICT[recs.get(`${l.id}--${input.id}`)?.verdict ?? 'missing']
    );
    html += `<tr><td>${inline(input.title)}</td>${cells.map((v) => `<td class="m ${v.cls}" title="${v.text}">${v.mark}</td>`).join('')}</tr>`;
    summary += `| ${input.title.replace(/\|/g, '\\|')} | ${cells.map((v) => v.mark).join(' | ')} |\n`;
  }
  html += '</table>';
  summary += '\n';

  // Every pair that is not plainly the same: both observations, and the reason if intended.
  const open = [...recs.entries()].filter(([, r]) => r?.verdict !== 'same');
  if (open.length) {
    html += `<table><tr><th>Level</th><th>Input</th><th>v12</th><th>v13</th><th>Verdict</th></tr>`;
    summary += `| Level | Input | v12 | v13 | Verdict |\n| --- | --- | --- | --- | --- |\n`;
    for (const [id, r] of open) {
      const [lv, inp] = id.split('--');
      const v = VERDICT[r?.verdict ?? 'missing'];
      const left = r?.v12 ? show(r.v12) : r?.want ? `expected: ${JSON.stringify(r.want)}` : '';
      const note = r?.why ? `${r.why.reason} (${r.why.ref})` : '';
      html += `<tr><td>${code(lv!)}</td><td>${esc(inp!)}</td><td class="r">${esc(left)}</td><td class="r">${esc(show(r?.v13))}</td><td class="${v.cls}">${v.mark} ${v.text}${note ? `<div class="why">${inline(note)}</div>` : ''}</td></tr>`;
      summary += `| \`${lv}\` | ${inp} | ${left.replace(/\|/g, '\\|')} | ${show(r?.v13).replace(/\|/g, '\\|')} | ${v.mark} ${v.text}${note ? `: ${note.replace(/\|/g, '\\|')}` : ''} |\n`;
    }
    html += '</table>';
    summary += '\n';
  }
}

// Tooltips and hover (`tooltips.spec.ts`).
interface TipRec {
  id: string;
  v12: { seen: TooltipObservation };
  v13: { seen: TooltipObservation };
  verdict: 'same' | 'intended' | 'differs';
  why?: Intended;
}
const TIP_STEP = 'Tooltips and hover.';
const showTip = (o: TooltipObservation | undefined): string => {
  if (!o) return 'not run';
  if (!o.drawn) return `not drawn: ${o.error ?? ''}`;
  const parts = [
    ...o.tooltips
      .filter((t) => t.tooltip !== null)
      .map(
        (t) => `${t.node}: "${t.tooltip}"${t.tags.length ? ` (HTML: ${t.tags.join(', ')})` : ''}`
      ),
    ...(o.titles?.length ? [`titles: ${o.titles.join(', ')}`] : []),
    ...o.slices.map(
      (sl, i) =>
        `slice ${i + 1}: scale ${sl.rest[0]} → ${sl.hovered[0]} → ${sl.after[0]}, opacity ${sl.rest[1]} → ${sl.hovered[1]} → ${sl.after[1]}`
    ),
  ];
  parts.push(o.scriptRan ? 'SCRIPT RAN' : 'no script ran');
  return parts.join('; ');
};
const tipProjects = projects.filter((p) =>
  TOOLTIP_CASES.some((c) => load(p, `tooltip--${c.id}`) !== undefined)
);
for (const project of tipProjects) {
  const recs = TOOLTIP_CASES.map(
    (c) => [c, load(project, `tooltip--${c.id}`) as unknown as TipRec | undefined] as const
  );
  const c = { same: 0, intended: 0, differs: 0, missing: 0 };
  for (const [, r] of recs) c[r?.verdict ?? 'missing']++;
  failures += c.differs;
  const ok = c.differs === 0 && c.missing === 0;
  const line = `${c.same} same as v12, ${c.intended} intended differences, ${c.differs} unexpected differences${c.missing ? `, ${c.missing} not run` : ''}`;
  html += `<div class="step ${ok ? 'ok' : 'bad'}"><b>${inline(TIP_STEP)}</b><br>${ok ? '✓ Passed' : '✗ Not passed'} (${esc(project)}): ${esc(line)}.<br><span class="why">Each case is drawn once with v12 and once with v13, the mouse moves over each node or pie slice, and what the user is shown is compared: the tooltip's text (v12's <code>div.mermaidTooltip</code>, v13's <code>&lt;title&gt;</code>), and a slice's scale and opacity.</span></div>`;
  html += `<table><tr><th>Case</th><th>v12</th><th>v13</th><th>Verdict</th></tr>`;
  summary += `## ${TIP_STEP} (${project})\n\n**${ok ? '✓ Passed' : '✗ Not passed'}**: ${line}.\n\n| Case | v12 | v13 | Verdict |\n| --- | --- | --- | --- |\n`;
  for (const [tc, r] of recs) {
    const v = VERDICT[r?.verdict ?? 'missing'];
    const note = r?.verdict === 'intended' && r.why ? `${r.why.reason} (${r.why.ref})` : '';
    html += `<tr><td>${inline(tc.title)}</td><td class="r">${esc(showTip(r?.v12.seen))}</td><td class="r">${esc(showTip(r?.v13.seen))}</td><td class="${v.cls}">${v.mark} ${v.text}${note ? `<div class="why">${inline(note)}</div>` : ''}</td></tr>`;
    summary += `| ${tc.title.replace(/\|/g, '\\|')} | ${showTip(r?.v12.seen).replace(/\|/g, '\\|')} | ${showTip(r?.v13.seen).replace(/\|/g, '\\|')} | ${v.mark} ${v.text}${note ? `: ${note.replace(/\|/g, '\\|')}` : ''} |\n`;
  }
  html += '</table>';
  summary += '\n';
}

// Icons (`icons.spec.ts`).
interface IconRec {
  id: string;
  v12: { seen: IconObservation };
  v13: { seen: IconObservation };
  verdict: 'same' | 'intended' | 'differs';
  why?: Intended;
}
const ICON_STEP = 'Icons.';
const showIcons = (o: IconObservation | undefined): string => {
  if (!o) return 'not run';
  if (!o.drawn) return `not drawn: ${o.error ?? ''}`;
  const parts = o.icons.map((i) => `${i.icon} in "${i.node}", ${i.width}×${i.height}`);
  if (!o.icons.length) parts.push('no icon drawn');
  parts.push(`text: ${o.words.join(' ')}`);
  parts.push(o.scriptRan ? 'SCRIPT RAN' : 'no script ran');
  if (o.warnings.length) parts.push(`warnings: ${o.warnings.join(', ')}`);
  return parts.join('; ');
};
for (const project of projects.filter((p) =>
  ICON_CASES.some((c) => load(p, `icon--${c.id}`) !== undefined)
)) {
  const recs = ICON_CASES.map(
    (c) => [c, load(project, `icon--${c.id}`) as unknown as IconRec | undefined] as const
  );
  const c = { same: 0, intended: 0, differs: 0, missing: 0 };
  for (const [, r] of recs) c[r?.verdict ?? 'missing']++;
  failures += c.differs;
  const ok = c.differs === 0 && c.missing === 0;
  const line = `${c.same} same as v12, ${c.intended} intended differences, ${c.differs} unexpected differences${c.missing ? `, ${c.missing} not run` : ''}`;
  html += `<div class="step ${ok ? 'ok' : 'bad'}"><b>${inline(ICON_STEP)}</b><br>${ok ? '✓ Passed' : '✗ Not passed'} (${esc(project)}): ${esc(line)}.<br><span class="why">Both versions register the same icon packs. Each drawn icon is found by its path, and its node and size (within 10%) are compared, with the text the diagram shows and whether script from an icon ran.</span></div>`;
  html += `<table><tr><th>Case</th><th>v12</th><th>v13</th><th>Verdict</th></tr>`;
  summary += `## ${ICON_STEP} (${project})\n\n**${ok ? '✓ Passed' : '✗ Not passed'}**: ${line}.\n\n| Case | v12 | v13 | Verdict |\n| --- | --- | --- | --- |\n`;
  for (const [ic, r] of recs) {
    const v = VERDICT[r?.verdict ?? 'missing'];
    const note = r?.verdict === 'intended' && r.why ? `${r.why.reason} (${r.why.ref})` : '';
    html += `<tr><td>${inline(ic.title)}</td><td class="r">${esc(showIcons(r?.v12.seen))}</td><td class="r">${esc(showIcons(r?.v13.seen))}</td><td class="${v.cls}">${v.mark} ${v.text}${note ? `<div class="why">${inline(note)}</div>` : ''}</td></tr>`;
    summary += `| ${ic.title.replace(/\|/g, '\\|')} | ${showIcons(r?.v12.seen).replace(/\|/g, '\\|')} | ${showIcons(r?.v13.seen).replace(/\|/g, '\\|')} | ${v.mark} ${v.text}${note ? `: ${note.replace(/\|/g, '\\|')}` : ''} |\n`;
  }
  html += '</table>';
  summary += '\n';
}

// Math (`math.spec.ts`).
interface MathRec {
  id: string;
  v12: { seen: MathObservation };
  v13: { seen: MathObservation };
  verdict: 'same' | 'intended' | 'differs';
  why?: Intended;
}
const MATH_STEP = 'Math.';
const showMath = (o: MathObservation | undefined): string => {
  if (!o) return 'not run';
  if (!o.drawn) return `not drawn: ${o.error ?? ''}`;
  const parts = o.formulas.map((f) => `formula ${f.width}×${f.height}`);
  if (!o.formulas.length) parts.push('no formula typeset');
  parts.push(`text: ${o.words.join(' ')}`);
  parts.push(o.scriptRan ? 'SCRIPT RAN' : 'no script ran');
  if (o.warnings.length) parts.push(`warnings: ${o.warnings.join(', ')}`);
  return parts.join('; ');
};
for (const project of projects.filter((p) =>
  MATH_CASES.some((c) => load(p, `math--${c.id}`) !== undefined)
)) {
  const recs = MATH_CASES.map(
    (c) => [c, load(project, `math--${c.id}`) as unknown as MathRec | undefined] as const
  );
  const c = { same: 0, intended: 0, differs: 0, missing: 0 };
  for (const [, r] of recs) c[r?.verdict ?? 'missing']++;
  failures += c.differs;
  const ok = c.differs === 0 && c.missing === 0;
  const line = `${c.same} same as v12, ${c.intended} intended differences, ${c.differs} unexpected differences${c.missing ? `, ${c.missing} not run` : ''}`;
  html += `<div class="step ${ok ? 'ok' : 'bad'}"><b>${inline(MATH_STEP)}</b><br>${ok ? '✓ Passed' : '✗ Not passed'} (${esc(project)}): ${esc(line)}.<br><span class="why">v12 typesets with KaTeX into MathML, v13 with MathJax into SVG paths (D175). The number of formulas, the size of each on the page (v13 within 0.67 to 1.5 times v12's), the text around them and whether script ran are compared.</span></div>`;
  html += `<table><tr><th>Case</th><th>v12</th><th>v13</th><th>Verdict</th></tr>`;
  summary += `## ${MATH_STEP} (${project})\n\n**${ok ? '✓ Passed' : '✗ Not passed'}**: ${line}.\n\n| Case | v12 | v13 | Verdict |\n| --- | --- | --- | --- |\n`;
  for (const [mc, r] of recs) {
    const v = VERDICT[r?.verdict ?? 'missing'];
    const note = r?.verdict === 'intended' && r.why ? `${r.why.reason} (${r.why.ref})` : '';
    html += `<tr><td>${inline(mc.title)}</td><td class="r">${esc(showMath(r?.v12.seen))}</td><td class="r">${esc(showMath(r?.v13.seen))}</td><td class="${v.cls}">${v.mark} ${v.text}${note ? `<div class="why">${inline(note)}</div>` : ''}</td></tr>`;
    summary += `| ${mc.title.replace(/\|/g, '\\|')} | ${showMath(r?.v12.seen).replace(/\|/g, '\\|')} | ${showMath(r?.v13.seen).replace(/\|/g, '\\|')} | ${v.mark} ${v.text}${note ? `: ${note.replace(/\|/g, '\\|')}` : ''} |\n`;
  }
  html += '</table>';
  summary += '\n';
}

// HTML labels (`html-labels.spec.ts`).
interface HtmlRec {
  id: string;
  v12: { seen: HtmlLabelObservation };
  v13: { seen: HtmlLabelObservation };
  verdict: 'same' | 'intended' | 'differs';
  why?: Intended;
}
const HTML_STEP = 'HTML labels.';
const showHtml = (o: HtmlLabelObservation | undefined): string => {
  if (!o) return 'not run';
  if (!o.drawn) return `not drawn: ${o.error ?? ''}`;
  const parts = o.labels.map((l) => {
    const extra = [
      l.role,
      l.tags.length ? `<${l.tags.join('> <')}>` : '',
      `${l.width}×${l.height}`,
      ...l.links.map((a) => `link ${a.href || '(none)'}${a.target ? ` ${a.target}` : ''}`),
      ...l.images.map((i) => `image ${i.width}×${i.height}`),
      ...l.colors.map((c) => `colour ${c}`),
    ].filter(Boolean);
    return `"${l.lines.join(' / ')}" (${extra.join(', ')})`;
  });
  if (!o.labels.length) parts.push('no HTML label');
  if (o.svgWords.length) parts.push(`SVG text: ${o.svgWords.join(' ')}`);
  parts.push(o.scriptRan ? 'SCRIPT RAN' : 'no script ran');
  if (o.warnings.length) parts.push(`warnings: ${o.warnings.join(', ')}`);
  return parts.join('; ');
};
for (const project of projects.filter((p) =>
  HTML_LABEL_CASES.some((c) => load(p, `html--${c.id}`) !== undefined)
)) {
  const recs = HTML_LABEL_CASES.map(
    (c) => [c, load(project, `html--${c.id}`) as unknown as HtmlRec | undefined] as const
  );
  const c = { same: 0, intended: 0, differs: 0, missing: 0 };
  for (const [, r] of recs) c[r?.verdict ?? 'missing']++;
  failures += c.differs;
  const ok = c.differs === 0 && c.missing === 0;
  const line = `${c.same} same as v12, ${c.intended} intended differences, ${c.differs} unexpected differences${c.missing ? `, ${c.missing} not run` : ''}`;
  html += `<div class="step ${ok ? 'ok' : 'bad'}"><b>${inline(HTML_STEP)}</b><br>${ok ? '✓ Passed' : '✗ Not passed'} (${esc(project)}): ${esc(line)}.<br><span class="why">v12 draws HTML labels by default; v13 registers <code>@mermaid-js/plugin-html-labels</code>. Once mounted, each <code>&lt;foreignObject&gt;</code> label is compared: its role, lines, elements, size of its content (within 0.8 to 1.25 times v12's), link targets, images and inline colours; then the text drawn outside HTML labels and whether script ran.</span></div>`;
  html += `<table><tr><th>Case</th><th>v12</th><th>v13</th><th>Verdict</th></tr>`;
  summary += `## ${HTML_STEP} (${project})\n\n**${ok ? '✓ Passed' : '✗ Not passed'}**: ${line}.\n\n| Case | v12 | v13 | Verdict |\n| --- | --- | --- | --- |\n`;
  for (const [hc, r] of recs) {
    const v = VERDICT[r?.verdict ?? 'missing'];
    const note = r?.verdict === 'intended' && r.why ? `${r.why.reason} (${r.why.ref})` : '';
    html += `<tr><td>${inline(hc.title)}</td><td class="r">${esc(showHtml(r?.v12.seen))}</td><td class="r">${esc(showHtml(r?.v13.seen))}</td><td class="${v.cls}">${v.mark} ${v.text}${note ? `<div class="why">${inline(note)}</div>` : ''}</td></tr>`;
    summary += `| ${hc.title.replace(/\|/g, '\\|')} | ${showHtml(r?.v12.seen).replace(/\|/g, '\\|')} | ${showHtml(r?.v13.seen).replace(/\|/g, '\\|')} | ${v.mark} ${v.text}${note ? `: ${note.replace(/\|/g, '\\|')}` : ''} |\n`;
  }
  html += '</table>';
  summary += '\n';
}

// Click callbacks and links (`click.spec.ts`).
interface ClickRec {
  id: string;
  v12: { seen: ClickObservation };
  v13: { seen: ClickObservation };
  verdict: 'same' | 'intended' | 'differs';
  why?: Intended;
}
const CLICK_STEP = 'Click callbacks and links.';
const showClicks = (o: ClickObservation | undefined): string => {
  if (!o) return 'not run';
  if (!o.drawn) return `not drawn: ${o.error ?? ''}`;
  const parts = o.clicks.map((k) => {
    if (!k.found) return `${k.target}: not found`;
    const did = [
      ...k.navigations.map((n) => `${n.newTab ? 'new tab' : 'goes to'} ${n.url}`),
      ...k.calls.map((c) => `${c.fn}(${c.args.map((a) => JSON.stringify(a)).join(', ')})`),
      k.menu.length ? `menu: ${k.menu.map((m) => `${m.text} → ${m.href}`).join(', ')}` : '',
    ].filter(Boolean);
    return `${k.target}: ${did.length ? did.join('; ') : 'nothing'}`;
  });
  if (o.warnings.length) parts.push(`warnings: ${o.warnings.join(', ')}`);
  return parts.join(' | ');
};
for (const project of projects.filter((p) =>
  CLICK_CASES.some((c) => load(p, `click--${c.id}`) !== undefined)
)) {
  const recs = CLICK_CASES.map(
    (c) => [c, load(project, `click--${c.id}`) as unknown as ClickRec | undefined] as const
  );
  const c = { same: 0, intended: 0, differs: 0, missing: 0 };
  for (const [, r] of recs) c[r?.verdict ?? 'missing']++;
  failures += c.differs;
  const ok = c.differs === 0 && c.missing === 0;
  const line = `${c.same} same as v12, ${c.intended} intended differences, ${c.differs} unexpected differences${c.missing ? `, ${c.missing} not run` : ''}`;
  html += `<div class="step ${ok ? 'ok' : 'bad'}"><b>${inline(CLICK_STEP)}</b><br>${ok ? '✓ Passed' : '✗ Not passed'} (${esc(project)}): ${esc(line)}.<br><span class="why">Each case is drawn with <code>securityLevel: 'loose'</code> (v13 with <code>@mermaid-js/plugin-interactions</code>), bound with <code>bindFunctions</code>, and its targets clicked with the mouse. Per click: where the browser went (same tab or new tab), which callbacks ran with which arguments, and the links of any open actor menu.</span></div>`;
  html += `<table><tr><th>Case</th><th>v12</th><th>v13</th><th>Verdict</th></tr>`;
  summary += `## ${CLICK_STEP} (${project})\n\n**${ok ? '✓ Passed' : '✗ Not passed'}**: ${line}.\n\n| Case | v12 | v13 | Verdict |\n| --- | --- | --- | --- |\n`;
  for (const [kc, r] of recs) {
    const v = VERDICT[r?.verdict ?? 'missing'];
    const note = r?.verdict === 'intended' && r.why ? `${r.why.reason} (${r.why.ref})` : '';
    html += `<tr><td>${inline(kc.title)}</td><td class="r">${esc(showClicks(r?.v12.seen))}</td><td class="r">${esc(showClicks(r?.v13.seen))}</td><td class="${v.cls}">${v.mark} ${v.text}${note ? `<div class="why">${inline(note)}</div>` : ''}</td></tr>`;
    summary += `| ${kc.title.replace(/\|/g, '\\|')} | ${showClicks(r?.v12.seen).replace(/\|/g, '\\|')} | ${showClicks(r?.v13.seen).replace(/\|/g, '\\|')} | ${v.mark} ${v.text}${note ? `: ${note.replace(/\|/g, '\\|')}` : ''} |\n`;
  }
  html += '</table>';
  summary += '\n';
}

// Accessibility (`a11y.spec.ts`).
interface A11yRec {
  id: string;
  v12: { seen: A11yObservation };
  v13: { seen: A11yObservation };
  verdict: 'same' | 'intended' | 'differs';
  why?: Intended;
}
const A11Y_STEP = 'Accessibility.';
const showA11y = (o: A11yObservation | undefined): string => {
  if (!o) return 'not run';
  if (!o.drawn) return `not drawn: ${o.error ?? ''}`;
  const parts = [
    `role "${o.role}"`,
    `roledescription "${o.roledescription}"`,
    `name "${o.name}"`,
    `description "${o.description}"`,
    o.duplicateIds.length ? `duplicate ids: ${o.duplicateIds.join(', ')}` : 'no duplicate id',
    o.ownReferences ? 'each SVG names its own title' : 'REFERENCES CROSS SVGs',
  ];
  if (o.focus.length) parts.push(`focus: ${o.focus.join(' → ')}`);
  if (o.focus.length) parts.push(`Enter: ${o.enter.join(', ') || 'nothing'}`);
  if (o.warnings.length) parts.push(`warnings: ${o.warnings.join(', ')}`);
  return parts.join('; ');
};
for (const project of projects.filter((p) =>
  A11Y_CASES.some((c) => load(p, `a11y--${c.id}`) !== undefined)
)) {
  const recs = A11Y_CASES.map(
    (c) => [c, load(project, `a11y--${c.id}`) as unknown as A11yRec | undefined] as const
  );
  const c = { same: 0, intended: 0, differs: 0, missing: 0 };
  for (const [, r] of recs) c[r?.verdict ?? 'missing']++;
  failures += c.differs;
  const ok = c.differs === 0 && c.missing === 0;
  const line = `${c.same} same as v12, ${c.intended} intended differences, ${c.differs} unexpected differences${c.missing ? `, ${c.missing} not run` : ''}`;
  html += `<div class="step ${ok ? 'ok' : 'bad'}"><b>${inline(A11Y_STEP)}</b><br>${ok ? '✓ Passed' : '✗ Not passed'} (${esc(project)}): ${esc(line)}.<br><span class="why">One diagram per type with <code>accTitle</code> and <code>accDescr</code>. Compared: the accessible name and description that <code>aria-labelledby</code> and <code>aria-describedby</code> lead to, <code>aria-roledescription</code>, and, with two copies on one page, duplicate ids and whether each SVG's references stay inside it; for the keyboard cases, what each Tab (Option+Tab in WebKit) focuses and where Enter goes. <code>role</code> is shown, not compared: v13 gives every diagram <code>role="img"</code>, v12 mostly <code>graphics-document document</code> (D29).</span></div>`;
  html += `<table><tr><th>Case</th><th>v12</th><th>v13</th><th>Verdict</th></tr>`;
  summary += `## ${A11Y_STEP} (${project})\n\n**${ok ? '✓ Passed' : '✗ Not passed'}**: ${line}.\n\n| Case | v12 | v13 | Verdict |\n| --- | --- | --- | --- |\n`;
  for (const [ac, r] of recs) {
    const v = VERDICT[r?.verdict ?? 'missing'];
    const note = r?.verdict === 'intended' && r.why ? `${r.why.reason} (${r.why.ref})` : '';
    html += `<tr><td>${inline(ac.title)}</td><td class="r">${esc(showA11y(r?.v12.seen))}</td><td class="r">${esc(showA11y(r?.v13.seen))}</td><td class="${v.cls}">${v.mark} ${v.text}${note ? `<div class="why">${inline(note)}</div>` : ''}</td></tr>`;
    summary += `| ${ac.title.replace(/\|/g, '\\|')} | ${showA11y(r?.v12.seen).replace(/\|/g, '\\|')} | ${showA11y(r?.v13.seen).replace(/\|/g, '\\|')} | ${v.mark} ${v.text}${note ? `: ${note.replace(/\|/g, '\\|')}` : ''} |\n`;
  }
  html += '</table>';
  summary += '\n';
}

writeFileSync(join(REPORT, 'index.html'), html + '</body></html>');
writeFileSync(join(REPORT, 'summary.md'), summary);
process.stdout.write(
  `Report: ${join(REPORT, 'index.html')}\nSummary: ${join(REPORT, 'summary.md')}\n${failures} unexpected difference(s)\n`
);
