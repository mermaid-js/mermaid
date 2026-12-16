/**
 * What the quadrant layout parity (`layout-parity.spec.ts`) compares with v12 over the e2e
 * fixtures, for the capture (`layout-capture.ts`, D863, #1615): v12's `getQuadrantData()`
 * (`v12Quadrant`, `v12.ts`) without the theme colours the spec leaves out.
 */
import { join } from 'node:path';
import { REPO_ROOT, corpusFromDir } from '../corpus.ts';
import type { LayoutCapture } from '../layout-capture.ts';
import type { CorpusItem } from '../types.ts';
import { v12Quadrant, type V12QuadrantData, type V12QuadrantText } from './v12.ts';

/** A text of v12's quadrant data without its theme colour. */
export type QuadrantV12Text = Omit<V12QuadrantText, 'fill'>;

/** v12's `getQuadrantData()` without theme colours; a point's paints stay (a style sets them). */
export interface QuadrantV12Data {
  points: (Omit<V12QuadrantData['points'][number], 'text'> & { text: QuadrantV12Text })[];
  quadrants: (Omit<V12QuadrantData['quadrants'][number], 'fill' | 'text'> & {
    text: QuadrantV12Text;
  })[];
  axisLabels: QuadrantV12Text[];
  title?: QuadrantV12Text;
  borderLines: Omit<V12QuadrantData['borderLines'][number], 'strokeFill'>[];
}

/** v12's answer for a source: its builder output, or why it rejected it. */
export type QuadrantV12 =
  | { accepted: true; data: QuadrantV12Data }
  | { accepted: false; error: string };

/** The e2e fixtures, which the spec compares. */
export async function quadrantLayoutCorpus(): Promise<CorpusItem[]> {
  const items: CorpusItem[] = [];
  const dir = 'e2e/diagrams/quadrant-chart';
  for await (const item of corpusFromDir(join(REPO_ROOT, dir), dir)) items.push(item);
  return items;
}

const text = ({ fill: _, ...rest }: V12QuadrantText): QuadrantV12Text => rest;

export const layoutCapture = {
  runs: [{ items: quadrantLayoutCorpus }],
  async v12(item, oracle) {
    const v12 = await v12Quadrant(item.source, oracle);
    if (!v12.accepted) return v12;
    const d = v12.data;
    const data: QuadrantV12Data = {
      points: d.points.map((p) => ({ ...p, text: text(p.text) })),
      quadrants: d.quadrants.map(({ fill: _, ...q }) => ({ ...q, text: text(q.text) })),
      axisLabels: d.axisLabels.map(text),
      ...(d.title ? { title: text(d.title) } : {}),
      borderLines: d.borderLines.map(({ strokeFill: _, ...l }) => l),
    };
    return { accepted: true, data };
  },
} satisfies LayoutCapture;
