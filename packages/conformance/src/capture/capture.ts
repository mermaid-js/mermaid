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
import { captureSymbols } from '../symbols-capture.ts';
import { grammarCaptureOf, symbolsCaptureOf } from './sources.ts';
import type { CaptureKind, CaptureKinds, CaptureLine } from './format.ts';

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
  // What the type's symbols specs read of v12's DB (`<type>/symbols-capture.ts`).
  async symbols(item, oracle, type) {
    const capture = type === undefined ? undefined : await symbolsCaptureOf(type);
    return capture ? captureSymbols(item, oracle, capture) : null;
  },
};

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
      line[kind] = await capture({ id, source }, oracle, type);
    lines.push(line as CaptureLine);
  }
  return lines;
}
