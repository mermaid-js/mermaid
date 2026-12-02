/**
 * Builds a type's capture lines (`format.ts`) by running each corpus item through v12, once per
 * kind. The oracle is a parameter: the command (`cli.ts`) passes the live `mermaid@12`, the
 * specs a stand-in, so no spec loads v12 (D863).
 */
import { inputHash } from '../divergences.ts';
import { captureGrammar } from '../grammar-capture.ts';
import type { Oracle } from '../oracle.ts';
import type { CorpusItem } from '../types.ts';
import { compareIds } from './format.ts';
import { grammarCaptureOf } from './sources.ts';
import type { CaptureKind, CaptureKinds, CaptureLine } from './format.ts';
import { DETECTION } from '../detection-cases.ts';
import { captureLabels, labelsApply } from '../labels-capture.ts';
import { PREPROCESS } from '../preprocess-cases.ts';

/**
 * What one kind records for one item of `type`'s capture (`undefined` where a spec captures
 * items of no type). A ticket that adds a kind (`format.ts`) adds its capturer here. It must
 * leave the oracle as it found it: items run one after another.
 */
type Capturers = {
  [K in CaptureKind]: (
    item: CorpusItem,
    oracle: Oracle,
    type: string | undefined
  ) => Promise<CaptureKinds[K]>;
};

export const CAPTURERS: Capturers = {
  async parse(item, oracle) {
    const result = await oracle.parse(item.source);
    return result.accepted
      ? { accepted: true, diagramType: result.diagramType }
      : { accepted: false, error: result.error };
  },
  // What the type's grammar specs ask beyond the parse (`<type>/grammar/capture.ts`).
  async grammar(item, oracle, type) {
    const asks = type === undefined ? undefined : (await grammarCaptureOf(type))?.v12;
    return captureGrammar(item, oracle, asks ?? {});
  },
  // v12's `detectType` of a detection case (`detection-cases.ts`).
  detect(item, oracle) {
    return Promise.resolve(oracle.detect(item.source) ?? null);
  },
  // v12's `parse` of a directive or front-matter case (`preprocess-cases.ts`): the theme it set.
  async preprocess(item, oracle) {
    if (!oracle.parseApi) throw new Error('preprocess: the oracle has no parseApi');
    const result = await oracle.parseApi(item.source);
    if (!result.accepted) return { accepted: false };
    const { theme } = result.config;
    return theme === undefined ? { accepted: true } : { accepted: true, theme };
  },
  // The labels of v12's flowchart DB (`labels-capture.ts`).
  labels: (item, oracle) => captureLabels(item, oracle),
};

/**
 * The sparse kinds (`format.ts`) and the lines each applies to, by id and the capture's type.
 * Every other kind applies to every line.
 */
const SPARSE: Partial<Record<CaptureKind, (id: string, type: string | undefined) => boolean>> = {
  detect: (id) => id.startsWith(`${DETECTION}/`),
  preprocess: (id) => id.startsWith(`${PREPROCESS}/`),
  labels: labelsApply,
};

/** Whether the line `id` of `type`'s capture holds `kind`. */
export const appliesTo = (kind: CaptureKind, id: string, type: string | undefined): boolean =>
  SPARSE[kind]?.(id, type) ?? true;

/**
 * One line per id of `items` (of `type`'s capture), with every kind of {@link CAPTURERS}, sorted by id. An id met
 * twice with one source is captured once; an id met with two sources is an error, since the
 * capture could not tell a spec which one it holds.
 */
export async function captureItems(
  items: Iterable<CorpusItem>,
  oracle: Oracle,
  type?: string
): Promise<CaptureLine[]> {
  const sources = new Map<string, string>();
  for (const { id, source } of items) {
    const other = sources.get(id);
    if (other !== undefined && other !== source) throw new Error(`"${id}" has two sources`);
    sources.set(id, source);
  }
  const lines: CaptureLine[] = [];
  for (const [id, source] of [...sources].sort(([a], [b]) => compareIds(a, b))) {
    const line: Record<string, unknown> = { id, hash: inputHash(source) };
    for (const [kind, capture] of Object.entries(CAPTURERS))
      if (appliesTo(kind as CaptureKind, id, type))
        line[kind] = await capture({ id, source }, oracle, type);
    lines.push(line as CaptureLine);
  }
  return lines;
}
