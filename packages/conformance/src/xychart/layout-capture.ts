// cspell:ignore drawables
/**
 * What the xychart layout parity (`layout-parity.spec.ts`) compares with v12, for the capture
 * (`layout-capture.ts`, D863, #1615): what v12 drew for a source under a config, its chart
 * builder's drawables and the data labels its renderer adds (`v12-data-labels.ts`).
 *
 * The spec compares the e2e fixtures under their own config (the plain field) and under each of
 * {@link XY_VARIANTS} (`layout@config=<name>`), and the whole corpus with data labels shown.
 * Theme colours are left out: the spec does not compare them. The drawing is written packed,
 * each part a row of its values ({@link PackedXyChart}), since the corpus run holds over a
 * thousand drawings; the spec reads it with {@link unpackXyChart}.
 */
import { join } from 'node:path';
import { preprocess } from '@mermaid-js/core/preprocess';
import { configNumber } from '@mermaid-js/diagram-xychart/testing';
import { definedSetting } from '../capture/format.ts';
import type { Setting } from '../capture/format.ts';
import { REPO_ROOT, corpusFromDir } from '../corpus.ts';
import type { LayoutCapture } from '../layout-capture.ts';
import type { Oracle } from '../oracle.ts';
import type { CorpusItem } from '../types.ts';
import { xyChartCases, xyChartCorpus, xyChartOrderCorpus, V13_ONLY } from './corpus.ts';
import { v12DataLabels, type V12DataLabel, type V12Rect } from './v12-data-labels.ts';

export interface V12Text {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  rotation: number;
  verticalPos: 'top' | 'middle';
  horizontalPos: 'left' | 'center' | 'right';
}
export interface V12Path {
  path: string;
  strokeWidth: number;
}
export type V12Elem =
  | { groupTexts: string[]; type: 'text'; data: V12Text[] }
  | { groupTexts: string[]; type: 'rect'; data: V12Rect[] }
  | { groupTexts: string[]; type: 'path'; data: V12Path[] };

/**
 * What v12 drew for a source: the builder's drawables, and per bar plot index its data labels
 * (when `showDataLabel`), each plot sized on its own as v12 did.
 */
export interface V12Drawn {
  elems: V12Elem[];
  dataLabels: [index: number, labels: V12DataLabel[]][];
  /** The config's `yAxis.labelFontSize`, which caps the data labels' one size (D748). */
  yLabelFontSize: number;
}

/** v12's answer for a source under a config: its drawing, or a rejection. */
export type XyChartV12 = { accepted: false } | { accepted: true; drawn: V12Drawn };

/** One packed row of a drawable or a data label. */
export type PackedRow = readonly (string | number)[];
/**
 * {@link XyChartV12} as the capture holds it: each drawable `[group path, type, rows]`, a text's
 * row `[text, x, y, fontSize, rotation, verticalPos, horizontalPos]`, a rect's
 * `[x, y, width, height]`, a path's `[path, strokeWidth]`, and a data label's
 * `[text, x, y, anchor, baseline, fontSize]`.
 */
export type PackedXyChart =
  | { accepted: false }
  | {
      accepted: true;
      elems: [group: string, type: V12Elem['type'], rows: PackedRow[]][];
      dataLabels: [index: number, labels: PackedRow[]][];
      yLabelFontSize: number;
    };

/** The capture's form of `drawn`. */
function pack(drawn: V12Drawn): PackedXyChart {
  const rows = (e: V12Elem): PackedRow[] => {
    if (e.type === 'text')
      return e.data.map((t) => [
        t.text,
        t.x,
        t.y,
        t.fontSize,
        t.rotation,
        t.verticalPos,
        t.horizontalPos,
      ]);
    if (e.type === 'rect') return e.data.map((r) => [r.x, r.y, r.width, r.height]);
    return e.data.map((p) => [p.path, p.strokeWidth]);
  };
  return {
    accepted: true,
    elems: drawn.elems.map((e) => [e.groupTexts.join('/'), e.type, rows(e)]),
    dataLabels: drawn.dataLabels.map(([index, labels]) => [
      index,
      labels.map((l) => [l.text, l.x, l.y, l.anchor, l.baseline, l.fontSize]),
    ]),
    yLabelFontSize: drawn.yLabelFontSize,
  };
}

/** v12's answer as the capture holds it, read back. */
export function unpackXyChart(packed: PackedXyChart): XyChartV12 {
  if (!packed.accepted) return packed;
  const elems = packed.elems.map(([group, type, rows]): V12Elem => {
    const groupTexts = group.split('/');
    if (type === 'text')
      return {
        groupTexts,
        type,
        data: rows.map(([text, x, y, fontSize, rotation, verticalPos, horizontalPos]) => ({
          text: text as string,
          x: x as number,
          y: y as number,
          fontSize: fontSize as number,
          rotation: rotation as number,
          verticalPos: verticalPos as V12Text['verticalPos'],
          horizontalPos: horizontalPos as V12Text['horizontalPos'],
        })),
      };
    if (type === 'rect')
      return {
        groupTexts,
        type,
        data: rows.map(([x, y, width, height]) => ({
          x: x as number,
          y: y as number,
          width: width as number,
          height: height as number,
        })),
      };
    return {
      groupTexts,
      type,
      data: rows.map(([path, strokeWidth]) => ({
        path: path as string,
        strokeWidth: strokeWidth as number,
      })),
    };
  });
  const dataLabels = packed.dataLabels.map(([index, labels]): [number, V12DataLabel[]] => [
    index,
    labels.map(([text, x, y, anchor, baseline, fontSize]) => ({
      text: text as string,
      x: x as number,
      y: y as number,
      anchor: anchor as V12DataLabel['anchor'],
      baseline: baseline as V12DataLabel['baseline'],
      fontSize: fontSize as number,
    })),
  ]);
  return { accepted: true, drawn: { elems, dataLabels, yLabelFontSize: packed.yLabelFontSize } };
}

/** Config variants over every fixture: orientation, rotation, space, sizes, hidden parts. */
export const XY_VARIANTS: readonly { name: string; config: Record<string, unknown> }[] = [
  { name: 'horizontal', config: { chartOrientation: 'horizontal' } },
  { name: 'rotated', config: { xAxis: { labelRotation: 45 }, yAxis: { labelRotation: -30 } } },
  {
    name: 'rotated-horizontal',
    config: { xAxis: { labelRotation: -90 }, chartOrientation: 'horizontal' },
  },
  { name: 'reserved-no-legend', config: { plotReservedSpacePercent: 85, showLegend: false } },
  { name: 'small', config: { width: 260, height: 180, legendFontSize: 30 } },
  {
    name: 'wide-title',
    config: { width: 1500, height: 90, titleFontSize: 40, titlePadding: 30 },
  },
  {
    name: 'axis-parts',
    config: {
      xAxis: { showAxisLine: false, tickLength: 12 },
      yAxis: { showTick: false, labelPadding: 0 },
    },
  },
  { name: 'data-labels', config: { showDataLabel: true } },
  {
    name: 'data-labels-outside-horizontal',
    config: { showDataLabel: true, showDataLabelOutsideBar: true, chartOrientation: 'horizontal' },
  },
  {
    name: 'data-labels-outside-narrow',
    config: { showDataLabel: true, showDataLabelOutsideBar: true, width: 300 },
  },
  // Outside the schema's ranges, as v12 takes them (story 6, D383).
  { name: 'small-plot', config: { plotReservedSpacePercent: 20, legendPadding: -4 } },
  {
    name: 'negative-paddings',
    config: {
      titlePadding: -5,
      xAxis: { labelPadding: -3, titlePadding: -2 },
      yAxis: { tickLength: -4 },
    },
  },
  {
    name: 'huge-fonts',
    config: { xAxis: { labelFontSize: 400 }, yAxis: { titleFontSize: 300 }, titleFontSize: 250 },
  },
];

/** The variant the whole corpus is compared under: data labels shown. */
export const CORPUS_VARIANT = 'data-labels';

/** `name`'s config: the plain `{}` when undefined. */
export function variantConfig(name: string | undefined): Record<string, unknown> {
  if (name === undefined) return {};
  const variant = XY_VARIANTS.find((v) => v.name === name);
  if (!variant) throw new Error(`xychart: no variant "${name}"`);
  return variant.config;
}

/** The setting of variant `name`. */
export const variantSetting = (name: string): Setting =>
  definedSetting({ config: name }, variantConfig(name));

function mergeAxisOption(
  out: Record<string, unknown>,
  add: Record<string, unknown>,
  key: 'xAxis' | 'yAxis'
): Record<string, unknown> {
  const val = add[key];
  if (!val || typeof val !== 'object') return {};
  return { [key]: { ...(out[key] as object | undefined), ...val } };
}

function mergeXySection(out: Record<string, unknown>, s: unknown): Record<string, unknown> {
  if (!s || typeof s !== 'object') return out;
  const add = s as Record<string, unknown>;
  return {
    ...out,
    ...add,
    ...mergeAxisOption(out, add, 'xAxis'),
    ...mergeAxisOption(out, add, 'yAxis'),
  };
}

const directiveXy = (d: { args?: unknown }): unknown =>
  (d.args as { xyChart?: unknown } | undefined)?.xyChart;

/** The source's `xyChart` options: front matter, then each `%%{init}` directive. */
function section(source: string): Record<string, unknown> {
  const pre = preprocess(source);
  const front = (pre.frontMatter?.config as { xyChart?: unknown } | undefined)?.xyChart;
  let out = mergeXySection({}, front);
  for (const d of pre.directives.filter((dir) => dir.kind === 'init')) {
    out = mergeXySection(out, directiveXy(d));
  }
  return out;
}

/** The `xyChart` config of `source` under `extra`: the source's own, `extra` over it. */
export function xyChartConfig(
  source: string,
  extra: Record<string, unknown>
): Record<string, unknown> {
  const own = section(source);
  return {
    ...own,
    ...extra,
    xAxis: { ...(own.xAxis as object | undefined), ...(extra.xAxis as object | undefined) },
    yAxis: { ...(own.yAxis as object | undefined), ...(extra.yAxis as object | undefined) },
  };
}

const numericObject = (v: unknown): unknown =>
  v && typeof v === 'object' ? numeric(v as Record<string, unknown>) : v;

const numericValue = (v: unknown): unknown =>
  typeof v === 'string' ? (configNumber(v) ?? v) : numericObject(v);

/**
 * `options` with numeric strings read as the package reads them (`configNumber`): v12 measured
 * text in the DOM, where a font size of `"20"` is 20 px; its headless measure would add the
 * string (`"20" + 10` is `"2010"`).
 */
function numeric(options: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(options).map(([k, v]) => [k, numericValue(v)]));
}

interface XyChartDb {
  getDrawableElem(): V12Elem[];
  getDiagramTitle(): string;
  setDiagramTitle(title: string): void;
  getXYChartData(): { plots: { data: [string, number | undefined][] }[] };
  getChartConfig(): {
    chartOrientation: string;
    showDataLabel: boolean;
    showDataLabelOutsideBar: boolean;
    yAxis: { labelFontSize: number };
  };
}

/** A drawable without its colours: only what the spec compares. */
function plain(e: V12Elem): V12Elem {
  const { groupTexts } = e;
  if (e.type === 'text')
    return {
      groupTexts,
      type: e.type,
      data: e.data.map(({ text, x, y, fontSize, rotation, verticalPos, horizontalPos }) => ({
        text,
        x,
        y,
        fontSize,
        rotation,
        verticalPos,
        horizontalPos,
      })),
    };
  if (e.type === 'rect')
    return {
      groupTexts,
      type: e.type,
      data: e.data.map(({ x, y, width, height }) => ({ x, y, width, height })),
    };
  return {
    groupTexts,
    type: e.type,
    data: e.data.map(({ path, strokeWidth }) => ({ path, strokeWidth })),
  };
}

function applyFrontMatterTitle(db: XyChartDb, source: string): void {
  const front = preprocess(source).frontMatter?.title;
  if (front !== undefined && db.getDiagramTitle() === '') db.setDiagramTitle(front);
}

const parseBarIndex = (group: string | undefined): number | undefined => {
  const bar = group ? /^bar-plot-(\d+)$/.exec(group) : null;
  return bar ? Number(bar[1]) : undefined;
};

function barPlotRect(e: V12Elem): { index: number; data: readonly V12Rect[] } | undefined {
  if (e.type !== 'rect' || e.groupTexts[0] !== 'plot') return undefined;
  const index = parseBarIndex(e.groupTexts[1]);
  return index === undefined ? undefined : { index, data: e.data };
}

function collectDataLabels(
  elems: readonly V12Elem[],
  plots: readonly { data: [string, number | undefined][] }[],
  config: ReturnType<XyChartDb['getChartConfig']>
): V12Drawn['dataLabels'] {
  // v12 threw on a missing value here (`.toString()` of undefined); such a source is not compared.
  const complete = plots.every((p) => p.data.every((d) => d[1] !== undefined));
  if (!config.showDataLabel || !complete) return [];
  return elems.flatMap((e): V12Drawn['dataLabels'] => {
    const bar = barPlotRect(e);
    if (!bar) return [];
    const own = plots[bar.index]!.data.map((d) => d[1]);
    return [[bar.index, v12DataLabels(bar.data, own, config)]];
  });
}

/**
 * What v12 drew for `source` under `xyChart`, or undefined when it rejects it. The oracle's
 * `getDiagramFromText` skips front matter, where v12's render set its title before the parse;
 * so a front-matter title is set when the text has none.
 */
async function v12Drawn(
  source: string,
  xyChart: Record<string, unknown>,
  oracle: Oracle
): Promise<V12Drawn | undefined> {
  const result = await oracle.parse(source, { xyChart: numeric(xyChart) });
  if (!result.accepted) return undefined;
  const db = result.db as XyChartDb;
  applyFrontMatterTitle(db, source);
  const elems = structuredClone(db.getDrawableElem());
  const config = db.getChartConfig();
  const dataLabels = collectDataLabels(elems, db.getXYChartData().plots, config);
  return { elems: elems.map(plain), dataLabels, yLabelFontSize: config.yAxis.labelFontSize };
}

/** The e2e fixtures, compared under every config. */
export async function xyChartLayoutCorpus(): Promise<CorpusItem[]> {
  const items: CorpusItem[] = [];
  const dir = 'e2e/diagrams/xychart';
  for await (const item of corpusFromDir(join(REPO_ROOT, dir), dir))
    if (!V13_ONLY.test(item.source)) items.push(item);
  return items;
}

/** Every corpus source and statement order, compared under {@link CORPUS_VARIANT}. */
export const xyChartWholeCorpus = async (): Promise<CorpusItem[]> => [
  ...(await xyChartCorpus()),
  ...xyChartCases(),
  ...(await xyChartOrderCorpus()),
];

export const layoutCapture = {
  runs: [
    { items: xyChartLayoutCorpus },
    { items: xyChartLayoutCorpus, settings: XY_VARIANTS.map((v) => variantSetting(v.name)) },
    { items: xyChartWholeCorpus, settings: [variantSetting(CORPUS_VARIANT)] },
  ],
  async v12(item, oracle, setting) {
    const extra = variantConfig(setting?.config);
    const drawn = await v12Drawn(item.source, xyChartConfig(item.source, extra), oracle);
    return drawn === undefined ? { accepted: false } : pack(drawn);
  },
} satisfies LayoutCapture;
