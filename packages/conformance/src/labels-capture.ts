/**
 * The v12 side of `labels.spec.ts` (#10), captured once by `pnpm capture:v12 flowchart` (D863,
 * #1618): the labels of v12's flowchart DB for each e2e flowchart fixture, and v12's
 * `markdownToLines` of each markdown label. The capture's `labels` field (`capture/format.ts`).
 */
import type { CapturedLabel } from './capture/format.ts';
import { FLOWCHART_V12_TYPES } from './flowchart/v12.ts';
import type { Oracle } from './oracle.ts';
import type { CorpusItem } from './types.ts';
import { v12DecodeEntities } from './v12-entities.ts';

/** The fixtures the labels spec reads, with the ids flowchart's parity suite gives them. */
export const LABELS_DIR = 'e2e/diagrams/flowchart';

/** The capture that holds the labels, and the lines of it that do. */
export const labelsApply = (id: string, type: string | undefined): boolean =>
  type === 'flowchart' && id.startsWith(`${LABELS_DIR}/`);

interface V12FlowDb {
  getVertices(): Map<string, { text?: unknown; labelType?: unknown }>;
  getEdges(): { text?: unknown; labelType?: unknown }[];
  getSubGraphs(): { title?: unknown; labelType?: unknown }[];
}

/** The labels of v12's flowchart DB for `item`; `[]` where v12 reads no flowchart in it. */
export async function captureLabels(item: CorpusItem, oracle: Oracle): Promise<CapturedLabel[]> {
  const result = await oracle.parse(item.source);
  if (!result.accepted || !FLOWCHART_V12_TYPES.includes(result.diagramType)) return [];
  const db = result.db as V12FlowDb;
  const found: CapturedLabel[] = [];
  const add = (where: string, text: unknown, labelType: unknown): void => {
    if (typeof text !== 'string' || text === '') return;
    found.push({ where, text, markdown: labelType === 'markdown' });
  };
  for (const [id, v] of db.getVertices()) add(`node ${id}`, v.text, v.labelType);
  db.getEdges().forEach((e, i) => add(`edge ${i}`, e.text, e.labelType));
  db.getSubGraphs().forEach((s, i) => add(`subgraph ${i}`, s.title, s.labelType));
  for (const label of found) {
    if (!label.markdown) continue;
    if (!oracle.markdownToLines) throw new Error('labels: the oracle has no markdownToLines');
    // v12's createText turns the first <br> into <br/> before splitting markdown.
    const text = v12DecodeEntities(label.text).replace('<br>', '<br/>');
    const lines = await oracle.markdownToLines(text);
    label.lines = lines.map((line) => line.map((w) => [w.content, w.type]));
  }
  return found;
}
