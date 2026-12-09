/**
 * The v12 side of quadrant parity (spec #289): mermaid\@12's quadrant DB, driven through the
 * oracle.
 *
 * - Model parity (#301): v12's DB keeps its builder's data private, so the oracle records the
 *   calls v12's jison grammar makes on the DB (`oracle-env.ts`), and {@link quadrantV12Snapshot}
 *   builds from them what v12's DB stored: texts trimmed and with `encodeEntities` placeholders
 *   decoded, styles as `parseStyles` kept them (the oracle accepted the source, so all are
 *   valid), the last `quadrant-N`, `title`, `accTitle`, `accDescr` and `classDef` of a name,
 *   axis labels merged as `setData` merges them, points in source order (`addPoints` prepends).
 * - Builder parity (#332): {@link v12Quadrant} returns `getQuadrantData()` for a source, for the
 *   capture (`layout-capture.ts`, D863, #1615).
 *
 * Config: `getQuadrantData()` reads v12's global config when called. `oracle.parse(text, config)`
 * resets that config before returning, and `getDiagramFromText` does not apply `%%{init}`
 * directives (12.2.0: `preprocessDiagram` returns their config, only `render` applies it). So
 * `v12Quadrant` sets the source's `quadrantChart` directive options as v12's site config
 * (`initialize`, which `oracle.parse`'s `reset()` restores) around the parse and the
 * `getQuadrantData()` call, and `v13QuadrantConfig` resolves the same options for v13.
 */
import { preprocess } from '@mermaid-js/core/preprocess';
import { quadrantChartConfigDefaults } from '@mermaid-js/diagram-quadrant/testing';
import type {
  QuadrantLayoutConfig,
  QuadrantStyles,
  QuadrantText,
} from '@mermaid-js/diagram-quadrant/testing';
import { v12DecodeEntities } from '../v12-entities.ts';
import type { Oracle } from '../oracle.ts';
import { quadrantCalls } from './oracle-env.ts';

/** `diagram.type` values mermaid\@12 reports for quadrant sources. */
export const QUADRANT_V12_TYPES = ['quadrantChart'];

/** v12's `QuadrantTextType`. */
export interface V12QuadrantText {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  verticalPos: 'left' | 'center' | 'right';
  horizontalPos: 'top' | 'middle' | 'bottom';
  rotation: number;
  fill: string;
}

/** v12's `QuadrantBuildType`, the result of `getQuadrantData()`. */
export interface V12QuadrantData {
  points: {
    x: number;
    y: number;
    radius: number;
    fill: string;
    strokeColor: string;
    strokeWidth: string;
    text: V12QuadrantText;
  }[];
  quadrants: {
    x: number;
    y: number;
    width: number;
    height: number;
    fill: string;
    text: V12QuadrantText;
  }[];
  axisLabels: V12QuadrantText[];
  title?: V12QuadrantText;
  borderLines: {
    strokeWidth: number;
    strokeFill: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  }[];
}

interface LexText {
  text: string;
  type: 'text' | 'markdown';
}

interface QuadrantDb {
  getQuadrantData(): V12QuadrantData;
}

/** v12 parses one source: its builder output. */
export type V12QuadrantParse =
  | { accepted: true; data: V12QuadrantData }
  | { accepted: false; error: string };

export async function v12Quadrant(source: string, oracle: Oracle): Promise<V12QuadrantParse> {
  // The oracle has loaded (and patched) this instance already.
  const mermaid = ((await import('mermaid-v12')) as unknown as { default: MermaidV12 }).default;
  mermaid.initialize({ quadrantChart: directiveOptions(source) });
  try {
    const result = await oracle.parse(source);
    if (!result.accepted) return { accepted: false, error: result.error };
    if (result.diagramType !== 'quadrantChart')
      return { accepted: false, error: `not a quadrant chart: ${result.diagramType}` };
    // Read now: the builder is a singleton, and the config is v12's global one.
    const data = structuredClone((result.db as QuadrantDb).getQuadrantData());
    return { accepted: true, data };
  } finally {
    mermaid.initialize({});
  }
}

interface MermaidV12 {
  initialize(config: Record<string, unknown>): void;
}

const initQuadrantArgs = (d: {
  kind: string;
  args?: unknown;
}): Record<string, unknown> | undefined =>
  d.kind === 'init'
    ? (d.args as { quadrantChart?: Record<string, unknown> } | undefined)?.quadrantChart
    : undefined;

/** The `quadrantChart` options of the source's `%%{init}` directives, merged in order. */
function directiveOptions(source: string): Record<string, unknown> {
  let section: Record<string, unknown> = {};
  for (const d of preprocess(source).directives) {
    const add = initQuadrantArgs(d);
    if (add) section = { ...section, ...add };
  }
  return section;
}

/** What v12's quadrant DB stored for a parse, in the shape of v13's `QuadrantModel`. */
export interface QuadrantSnapshot {
  /** The in-text title (the oracle skips front matter); `''` without one. */
  title: string;
  accTitle: string;
  accDescr: string;
  quadrants: (QuadrantText | null)[];
  xAxis: { start: QuadrantText | null; end: QuadrantText | null } | null;
  yAxis: { start: QuadrantText | null; end: QuadrantText | null } | null;
  points: {
    label: QuadrantText;
    className: string;
    x: string;
    y: string;
    styles: QuadrantStyles;
  }[];
  classes: [name: string, styles: QuadrantStyles][];
}

const text = (t: LexText): QuadrantText => ({
  text: v12DecodeEntities(t.text.trim()),
  markdown: t.type === 'markdown',
});

type MutableStyles = { -readonly [K in keyof QuadrantStyles]: QuadrantStyles[K] };

const STYLE_HANDLERS = new Map<string, (out: MutableStyles, value: string) => void>([
  [
    'radius',
    (out, v) => {
      out.radius = Number.parseInt(v, 10);
    },
  ],
  [
    'color',
    (out, v) => {
      out.color = v;
    },
  ],
  [
    'stroke-color',
    (out, v) => {
      out.strokeColor = v;
    },
  ],
  [
    'stroke-width',
    (out, v) => {
      out.strokeWidth = Number.parseInt(v, 10);
    },
  ],
]);

/** v12's `parseStyles`, into model values; v12 has already checked them. */
function styles(list: readonly string[]): QuadrantStyles {
  const out: MutableStyles = {};
  for (const style of list) {
    const [key = '', value = ''] = style.trim().split(/\s*:\s*/);
    STYLE_HANDLERS.get(key)?.(out, value);
  }
  return out;
}

interface QuadrantBuildState {
  out: QuadrantSnapshot;
  classes: Map<string, QuadrantStyles>;
}

const setAxis = (
  out: QuadrantSnapshot,
  which: 'xAxis' | 'yAxis',
  end: 'start' | 'end',
  t: LexText
): void => {
  out[which] = { start: null, end: null, ...out[which], [end]: text(t) };
};

const QUADRANT_CALLS = new Map<string, (s: QuadrantBuildState, args: readonly unknown[]) => void>([
  ['setXAxisLeftText', (s, [a]) => setAxis(s.out, 'xAxis', 'start', a as LexText)],
  ['setXAxisRightText', (s, [a]) => setAxis(s.out, 'xAxis', 'end', a as LexText)],
  ['setYAxisBottomText', (s, [a]) => setAxis(s.out, 'yAxis', 'start', a as LexText)],
  ['setYAxisTopText', (s, [a]) => setAxis(s.out, 'yAxis', 'end', a as LexText)],
  [
    'setDiagramTitle',
    (s, [a]) => {
      s.out.title = v12DecodeEntities(a as string);
    },
  ],
  [
    'setAccTitle',
    (s, [a]) => {
      s.out.accTitle = v12DecodeEntities(a as string);
    },
  ],
  [
    'setAccDescription',
    (s, [a]) => {
      s.out.accDescr = v12DecodeEntities((a as string).replace(/\n\s+/g, '\n'));
    },
  ],
  [
    'addPoint',
    (s, args) => {
      const [label, className, x, y, list] = args as [LexText, string, string, string, string[]];
      s.out.points.push({
        label: text(label),
        className,
        x: v12DecodeEntities(String(x)),
        y: v12DecodeEntities(String(y)),
        styles: styles(list),
      });
    },
  ],
  [
    'addClass',
    (s, args) => {
      const [className, list] = args as [string, string[]];
      s.classes.set(v12DecodeEntities(className), styles(list));
    },
  ],
]);

function applyQuadrantCall(s: QuadrantBuildState, name: string, args: readonly unknown[]): void {
  const quadrant = /^setQuadrant(\d)Text$/.exec(name);
  if (quadrant) {
    s.out.quadrants[Number(quadrant[1]) - 1] = text(args[0] as LexText);
    return;
  }
  QUADRANT_CALLS.get(name)?.(s, args);
}

/** The snapshot of v12's DB after the oracle's last parse (the parity normaliser). */
export function quadrantV12Snapshot(_db: unknown): QuadrantSnapshot {
  const out: QuadrantSnapshot = {
    title: '',
    accTitle: '',
    accDescr: '',
    quadrants: [null, null, null, null],
    xAxis: null,
    yAxis: null,
    points: [],
    classes: [],
  };
  const classes = new Map<string, QuadrantStyles>();
  const state: QuadrantBuildState = { out, classes };
  for (const [name, args] of quadrantCalls()) applyQuadrantCall(state, name, args);
  out.classes = [...classes];
  return out;
}

/** The resolved `quadrantChart` options of `source`: its `%%{init}` directives over the defaults. */
export function v13QuadrantConfig(source: string): QuadrantLayoutConfig {
  return { ...quadrantChartConfigDefaults, ...directiveOptions(source) } as QuadrantLayoutConfig;
}
