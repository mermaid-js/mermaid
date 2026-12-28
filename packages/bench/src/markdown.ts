/** Markdown of a full bench report (release, nightly): summary, gates and per-diagram tables. */
import { codeSizeLines } from './code-size-markdown.ts';
import type { GateOutcome } from './gates.ts';
import { speedup } from './gates.ts';
import { dash, kb, ms, num, row, rule } from './md.ts';
import type { BenchReport, DiagramResult, RendererId, RendererRun } from './report.ts';
import { STAGES, rendererRun } from './report.ts';
import { round } from './stats.ts';

const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const times = (v: number | null) => (v === null ? dash : `${v}×`);

/** Ids every ready renderer rendered: the set the Σ columns use. */
function commonIds(runs: RendererRun[]): Set<string> {
  const ready = runs.filter((r) => r.status === 'ready');
  if (ready.length === 0) return new Set();
  const okIds = (r: RendererRun) =>
    new Set(r.results.filter((x) => x.status === 'ok').map((x) => x.id));
  let common = okIds(ready[0]!);
  for (const r of ready.slice(1)) {
    const ids = okIds(r);
    common = new Set([...common].filter((id) => ids.has(id)));
  }
  return common;
}

export function counts(results: DiagramResult[]): string {
  const n = (s: DiagramResult['status']) => results.filter((r) => r.status === s).length;
  return `${n('ok')}/${n('error')}/${n('timeout')}/${n('missing')}`;
}

function sum(results: DiagramResult[], common: Set<string>, key: 'warmMs' | 'firstMs') {
  const picked = results.filter((r) => common.has(r.id) && r[key] !== null);
  return picked.length === 0 ? null : picked.reduce((a, r) => a + r[key]!, 0);
}

function headerLines(report: BenchReport): string[] {
  const base = rendererRun(report, 'v13-base');
  return [
    `Runner \`${report.runner}\`${report.browser ? `, ${report.browser}` : ''}${report.commit ? `, commit \`${report.commit}\`` : ''}${report.mergeCommit ? ` (built as \`${report.mergeCommit}\`, its merge with the base branch)` : ''}.`,
    ...(base?.status === 'ready' && typeof report.options.base === 'string'
      ? [`v13-base is \`${report.options.base}\` = ${base.version}.`]
      : []),
    `Pipeline ${report.pipeline.present ? 'present' : 'missing'}: ${report.pipeline.reason}.`,
    '',
  ];
}

export function gatesLines(outcome: GateOutcome, h: '##' | '###'): string[] {
  return [
    `${h} Gates: ${outcome.mode}${outcome.mode === 'report' ? ' (computed, never fail the job)' : ''}`,
    '',
    row(['Requirement', 'Gate', 'Status', 'Enforced', 'Detail']),
    rule(5),
    ...outcome.gates.map((g) =>
      row([g.requirement, g.title, g.status, g.enforced ? 'yes' : 'no', g.detail])
    ),
    '',
  ];
}

function renderersLines(report: BenchReport): string[] {
  const common = commonIds(report.renderers);
  const hasBase = rendererRun(report, 'v13-base')?.status === 'ready';
  const out: string[] = ['## Renderers', ''];
  out.push(
    `Σ columns use the ${common.size} diagrams every ready renderer rendered. Counts are ok/error/timeout/missing.`,
    '',
    row([
      'Renderer',
      'Version',
      'Ready at',
      'Init',
      'Loaded (gz)',
      'Counts',
      'Σ warm (common)',
      'Σ first (common)',
      ...(hasBase ? ['vs v13-base (geomean)'] : []),
    ]),
    rule(hasBase ? 9 : 8)
  );
  const notes: string[] = [];
  for (const r of report.renderers) {
    out.push(
      row([
        r.renderer,
        r.version,
        ms(r.readyAtMs, 1),
        ms(r.initMs, 1),
        kb(r.size?.gzip) + (r.size?.source === 'static' ? ' (static)' : ''),
        counts(r.results),
        ms(sum(r.results, common, 'warmMs')),
        ms(sum(r.results, common, 'firstMs')),
        ...(hasBase ? [times(speedup(report, r.renderer).value)] : []),
      ])
    );
    if (r.error) notes.push(`- ${r.renderer}: ${r.error}`);
  }
  out.push('', ...notes, ...(notes.length > 0 ? [''] : []));
  return out;
}

/** Per-diagram table of v13 (with v13-stages columns) and, when it ran, v13-base's warm time. */
function diagramsTable(runs: RendererRun[]): string[] {
  const find = (id: RendererId) => runs.find((r) => r.renderer === id);
  const byId = (r: RendererRun | undefined) => new Map((r?.results ?? []).map((x) => [x.id, x]));
  const v13ById = byId(find('v13'));
  const stageById = byId(find('v13-stages'));
  const base = find('v13-base');
  const baseById = base?.status === 'ready' ? byId(base) : undefined;
  const okWarm = (x: DiagramResult | undefined) => (x?.status === 'ok' ? x.warmMs : null);
  const ratio = (against: number | null, r: DiagramResult | undefined) =>
    r?.warmMs && against ? `${round(against / r.warmMs, 1)}×` : dash;
  const rows = (find('v13') ?? find('v13-stages') ?? base)?.results ?? [];
  const out = [
    row([
      'Diagram',
      'Set',
      'Status',
      'First',
      'Warm',
      'p95',
      ...STAGES.map(capital),
      ...(baseById ? ['v13-base warm', 'vs base'] : []),
    ]),
    rule(6 + STAGES.length + (baseById ? 2 : 0)),
  ];
  for (const { id, set } of rows) {
    const r = v13ById.get(id);
    const st = stageById.get(id)?.stages;
    const baseWarm = okWarm(baseById?.get(id));
    out.push(
      row([
        id,
        set,
        r?.status ?? dash,
        num(r?.firstMs),
        num(r?.warmMs),
        num(r?.p95Ms),
        ...STAGES.map((s) => num(st?.[s])),
        ...(baseById ? [num(baseWarm), ratio(baseWarm, r)] : []),
      ])
    );
  }
  out.push('');
  return out;
}

function unsupportedLines(report: BenchReport): string[] {
  const unsupported = report.unsupported ?? [];
  if (unsupported.length === 0) return [];
  return [
    '## Not run: no v13 package for the type',
    '',
    row(['Diagram', 'Set', 'Type']),
    rule(3),
    ...unsupported.map((u) => row([u.id, u.set, u.type])),
    '',
  ];
}

export function formatMarkdown(report: BenchReport, outcome: GateOutcome): string {
  return [
    `# Bench report ${report.createdAt}`,
    '',
    ...headerLines(report),
    ...gatesLines(outcome, '##'),
    ...renderersLines(report),
    '## Diagrams',
    '',
    'Times are per render. Stage columns are medians from the instrumented `v13-stages` build. "vs base" is the base\'s warm time over v13\'s (above 1× means v13 is faster).',
    '',
    ...diagramsTable(report.renderers),
    ...unsupportedLines(report),
    ...(report.codeSize ? codeSizeLines(report.codeSize) : []),
  ].join('\n');
}
