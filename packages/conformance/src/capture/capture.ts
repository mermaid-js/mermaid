/**
 * Builds a type's capture lines (`format.ts`) by running each corpus item through v12, once per
 * kind. The oracle is a parameter: the command (`cli.ts`) passes the live `mermaid@12`, the
 * specs a stand-in, so no spec loads v12 (D863).
 */
import { inputHash } from '../divergences.ts';
import { captureGrammar } from '../grammar-capture.ts';
import type { Oracle } from '../oracle.ts';
import type { CorpusItem } from '../types.ts';
import { compareIds, kindCovers, settingField } from './format.ts';
import { grammarCaptureOf } from './sources.ts';
import type { CaptureKind, CaptureKinds, CaptureLine } from './format.ts';
import { Fields } from './fields.ts';
import { captureTokens } from './tokens-capturer.ts';

/**
 * What one kind records for one item of `type`'s capture (`undefined` where a spec captures
 * items of no type). A ticket that adds a kind (`format.ts`) adds its capturer here. It must
 * leave the oracle as it found it: items run one after another.
 */
export type Capturers = {
  [K in CaptureKind]: (
    item: CorpusItem,
    oracle: Oracle,
    type: string | undefined
  ) => Promise<CaptureKinds[K] | Fields<CaptureKinds[K]>>;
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
  tokens(item, _oracle, type) {
    if (type === undefined) throw new Error('tokens: a capture of no type has no lexer');
    return captureTokens(type, item.source);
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
  {
    type,
    capturers = CAPTURERS,
  }: {
    /** The capture's type, which a capturer may need (the lexer to run). */
    type?: string;
    /** The kinds to capture: every kind by default; the specs pass stand-ins. */
    capturers?: Partial<Capturers>;
  } = {}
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
    for (const [kind, capture] of Object.entries(capturers)) {
      if (!kindCovers(kind as CaptureKind, id)) continue;
      const result: unknown = await capture({ id, source }, oracle, type);
      if (!(result instanceof Fields)) {
        line[kind] = result;
        continue;
      }
      if (result.plain !== undefined) line[kind] = result.plain;
      for (const [setting, value] of result.settings)
        line[settingField(kind as CaptureKind, setting)] = value;
    }
    lines.push(line as CaptureLine);
  }
  return lines;
}
