/**
 * What xychart's language-service symbols spec (`service-symbols.spec.ts`) reads of v12, for the
 * capture (`symbols-capture.ts`, D863): the x axis, plot titles and `accDescr` of v12's snapshot of each
 * source and of each text a rename writes. The spec's checks are here, run by the spec against
 * the capture and by the capture command against the live v12, which records the renamed texts
 * they read back.
 *
 * Checked against the mermaid v12 DB over the XY chart gate corpus (language.md step 8, D99
 * suite 2, R-LANG-1, #512, D389):
 * - categories: the last `x-axis` with categories has one `category` definition per category
 *   v12 keeps, in order and with v12's names; each one the service keeps is a symbol of its own
 *   (its definition and its only reference), also when another category has the same name;
 * - plots: the named plots, in order and with v12's names, are `plot` definitions; each one the
 *   service keeps is a symbol of its own, also when another plot has the same name (v12 keeps
 *   both: two colours, two legend rows);
 * - rename read back by v12: the first category and the first plot the service can rename,
 *   renamed to a name with a blank (so a bare one gains quotes), change only that category or
 *   that plot's name in v12's DB;
 * - folding: a multi-line v12 `accDescr` is an `accDescr` fold.
 * Sources whose unquoted words blanks separate are skipped: v13's names keep one space where
 * v12's have none (#683, `spacedWords`).
 */
import { parseXyChart } from '@mermaid-js/diagram-xychart';
import type { XyChartAxisNode } from '@mermaid-js/diagram-xychart';
import type { Range, SymbolOccurrence } from '@mermaid-js/core/parser-kit';
import { createLanguageService } from '@mermaid-js/language-service';
import type { DocumentSnapshot, TextEdit } from '@mermaid-js/language-service';
import type { SymbolsCapture, SymbolsV12 } from '../symbols-capture.ts';
import type { CorpusItem } from '../types.ts';
import { spacedWords, xyChartGateCorpus } from './corpus.ts';
import { xyChartV12Snapshot } from './v12.ts';
import type { XyChartSnapshot } from './v12.ts';

/** What the checks read of v12's snapshot of a text. */
export type XyChartSymbols = Pick<XyChartSnapshot, 'xAxis' | 'accDescr'> & {
  /** The plots' titles: the checks read nothing else of them. */
  plots: { title: string }[];
};

const text = (doc: DocumentSnapshot, r: Range) => doc.text.slice(r.start, r.end);
const NEW_NAME = 'Renamed Zq7';

function apply(source: string, edits: readonly TextEdit[]): string {
  let out = source;
  for (const e of [...edits].sort((a, b) => b.range.start - a.range.start))
    out = out.slice(0, e.range.start) + e.newText + out.slice(e.range.end);
  return out;
}

export interface XyChartSymbolsResult {
  problems: string[];
  checked: number;
  categories: number;
  plots: number;
  renames: number;
  folds: number;
}

/** One checked source: what the checks read of it, and where they report. */
interface Source {
  item: CorpusItem;
  doc: DocumentSnapshot;
  model: XyChartSymbols;
  symbols: readonly SymbolOccurrence[];
  /** The last `x-axis` with categories. */
  band: XyChartAxisNode | undefined;
  plotSymbols: SymbolOccurrence[];
  out: XyChartSymbolsResult;
  fail: (what: string) => void;
}

/** Each kept occurrence of `own` is a symbol of its own: its definition and only reference. */
function ownSymbols(s: Source, own: readonly SymbolOccurrence[], what: string): number {
  let kept = 0;
  for (const x of own) {
    const ref = s.doc.references(x.range.start);
    if (ref.length === 0) continue;
    kept++;
    const d = s.doc.definition(x.range.start);
    if (ref.length !== 1 || !d || d.start !== ref[0]!.start || text(s.doc, d) !== x.name)
      s.fail(`${what} ${x.name} at ${x.range.start} is not a symbol of its own`);
  }
  return kept;
}

/** Categories: those of the last band `x-axis`, each a symbol of its own. */
function checkCategories(s: Source): void {
  const { model, band } = s;
  if (model.xAxis.type !== 'band' || !band) return;
  const own = s.symbols.filter(
    (x) =>
      x.kind === 'category' && band.range.start <= x.range.start && x.range.end <= band.range.end
  );
  if (JSON.stringify(own.map((x) => x.name)) !== JSON.stringify(model.xAxis.categories))
    s.fail(`categories ${JSON.stringify(own.map((x) => x.name))} are not v12's`);
  s.out.categories += ownSymbols(s, own, 'category');
}

/** Plots: the named ones, in order, each a symbol of its own. */
function checkPlots(s: Source): void {
  const named = s.model.plots.map((p) => p.title).filter((t) => t !== '');
  const names = s.plotSymbols.map((x) => x.name);
  if (JSON.stringify(names) !== JSON.stringify(named))
    s.fail(`plots ${JSON.stringify(names)} are not v12's named plots`);
  s.out.plots += ownSymbols(s, s.plotSymbols, 'plot');
}

/** The first category the service can rename, renamed: v12 changes only that category. */
async function renameCategory(s: Source, v12: SymbolsV12<XyChartSymbols>): Promise<void> {
  const { doc, model, band } = s;
  const category = s.symbols.find(
    (x) => x.kind === 'category' && doc.references(x.range.start).length > 0
  );
  const lastBand = band && category && band.range.start <= category.range.start;
  if (!category || !lastBand || model.xAxis.type !== 'band') return;
  const at = band.categories!.findIndex((c) => c.range.start === category.range.start);
  const r = doc.rename(category.range.start + 1, NEW_NAME);
  if ('refused' in r) return s.fail(`category ${category.name}: ${r.refused}`);
  s.out.renames++;
  const after = await v12.readBack(s.item, apply(s.item.source, r.edits), (a) => a.xAxis);
  const want = model.xAxis.categories.map((c, i) => (i === at ? NEW_NAME : c));
  if (after?.type !== 'band' || JSON.stringify(after.categories) !== JSON.stringify(want))
    s.fail(`category ${category.name}: v12 reads ${JSON.stringify(after)}`);
}

/** The first plot the service can rename, renamed: v12 changes only that plot's name. */
async function renamePlot(s: Source, v12: SymbolsV12<XyChartSymbols>): Promise<void> {
  const { doc, plotSymbols } = s;
  const plot = plotSymbols.find((x) => doc.references(x.range.start).length > 0);
  if (!plot) return;
  const r = doc.rename(plot.range.start + 1, NEW_NAME);
  if ('refused' in r) return s.fail(`plot ${plot.name}: ${r.refused}`);
  s.out.renames++;
  const titles = await v12.readBack(s.item, apply(s.item.source, r.edits), (a) =>
    a.plots.map((p) => p.title)
  );
  const at = plotSymbols.indexOf(plot);
  let nth = -1;
  const want = s.model.plots.map((p) => (p.title !== '' && ++nth === at ? NEW_NAME : p.title));
  if (JSON.stringify(titles) !== JSON.stringify(want))
    s.fail(`plot ${plot.name}: v12 reads ${JSON.stringify(titles)}`);
}

/** The checks, with v12's answers from `v12`. */
export async function checkXyChartSymbols(
  v12: SymbolsV12<XyChartSymbols>
): Promise<XyChartSymbolsResult> {
  const service = createLanguageService();
  await service.preload({ types: ['xychart'] });
  const out: XyChartSymbolsResult = {
    problems: [],
    checked: 0,
    categories: 0,
    plots: 0,
    renames: 0,
    folds: 0,
  };
  for (const item of await xyChartGateCorpus()) {
    if (spacedWords(item.source)) continue;
    const model = (await v12.read(item))?.model;
    if (!model) continue;
    const doc = service.update(`corpus:///${item.id}`, item.source);
    if (doc.facet?.id !== 'xychart') continue;
    if (doc.diagnostics().some((d) => d.severity === 'error')) continue;
    out.checked++;
    const parsed = parseXyChart(item.source);
    const bands = parsed.ast.children.filter(
      (n): n is XyChartAxisNode => n.type === 'Axis' && n.categories !== undefined
    );
    const s: Source = {
      item,
      doc,
      model,
      symbols: parsed.symbols,
      band: bands[bands.length - 1],
      plotSymbols: parsed.symbols.filter((x) => x.kind === 'plot'),
      out,
      fail: (what) => out.problems.push(`${item.id}: ${what}`),
    };
    checkCategories(s);
    checkPlots(s);
    // Rename, read back by v12.
    await renameCategory(s, v12);
    await renamePlot(s, v12);
    if (/[\r\n]/.test(model.accDescr)) {
      out.folds++;
      if (!doc.foldingRanges().some((f) => f.kind === 'accDescr'))
        s.fail('a multi-line accDescr has no fold range');
    }
  }
  return out;
}

export const symbolsCapture: SymbolsCapture<XyChartSymbols> = {
  types: ['xychart'],
  read(db) {
    const { xAxis, plots, accDescr } = xyChartV12Snapshot(db);
    return { xAxis, plots: plots.map(({ title }) => ({ title })), accDescr };
  },
  check: checkXyChartSymbols,
};
