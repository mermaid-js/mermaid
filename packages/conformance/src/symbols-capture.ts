/**
 * v12's side of the language-service symbols specs (`<type>/service-symbols.spec.ts`), read from
 * the capture (D863, #1610) instead of a live `mermaid@12`.
 *
 * - A type describes what its specs read of v12 in `<type>/symbols-capture.ts`, exported as
 *   `symbolsCapture` ({@link SymbolsCapture}): the diagram types it reads, the config it parses
 *   with, and what it reads of the DB. The capture command stores that read in each line's
 *   `symbols` field (`capture/format.ts`), and the spec gets it with {@link SymbolsV12.read}.
 * - A spec that renames and reads the renamed text back in v12 runs its checks in the type's
 *   `check`, given a {@link SymbolsV12}. The command runs that check once with the live v12
 *   behind it and records each text it reads back, under its source's line, keyed by the text's
 *   hash; the spec runs it with the capture behind it. A rename that writes another text then
 *   fails as stale until `pnpm capture:v12 <type>` runs.
 *
 * Loads no v12: the command passes the oracle in.
 */
import {
  CAPTURED_V12_DIR,
  StaleCaptureError,
  recaptureHint,
  loadCapture,
} from './capture/reader.ts';
import type { CapturedSymbols } from './capture/format.ts';
import { CAPTURE_TYPES } from './capture/sources.ts';
import { inputHash } from './divergences.ts';
import type { Oracle } from './oracle.ts';
import type { CorpusItem } from './types.ts';

/** v12's read of a source, as a symbols spec gets it. */
export interface SymbolsRead<M> {
  diagramType: string;
  model: M;
}

/** v12's answers to a type's symbols specs. Every read can throw stale. */
export interface SymbolsV12<M, B = M> {
  /** v12's read of the item's source; undefined where v12 rejects it or reads another type. */
  read(item: CorpusItem): Promise<SymbolsRead<M> | undefined>;
  /**
   * v12's read of `text`, derived from the item's source (a rename), as `view` sees it: what the
   * capture keeps, so a view that digests a large read ({@link jsonDigest}) keeps the capture
   * small. Undefined where v12 rejects the text or reads another type.
   */
  readBack<T = B>(item: CorpusItem, text: string, view?: (read: B) => T): Promise<T | undefined>;
}

/** What a type's `symbols-capture.ts` exports as `symbolsCapture`. */
export interface SymbolsCapture<M = unknown, B = M> {
  /** The diagram types v12 reports that the specs read; any other type is skipped. */
  types: readonly string[] | ((diagramType: string) => boolean);
  /** The site config v12 parses a text with, where the specs give one. */
  config?(text: string): Record<string, unknown> | undefined;
  /** What the specs read of v12's DB for a source. Plain JSON: it is compared as stored. */
  read(db: unknown): M;
  /** What the specs read of v12's DB for a text a rename derives; `read` when left out. */
  readBack?(db: unknown): B;
  /**
   * The specs' checks that read renamed texts back, given v12's answers. The capture command
   * runs them once against the live v12 to learn the texts; what they return is not kept.
   */
  check?(v12: SymbolsV12<M, B>): Promise<unknown>;
}

/** A short digest of `value`'s JSON, for a read-back the specs only compare for equality. */
export const jsonDigest = (value: unknown): string => inputHash(String(JSON.stringify(value)));

/** Whether the specs `capture` describes read a source v12 reports as `diagramType`. */
const readsType = <M, B>(capture: SymbolsCapture<M, B>, diagramType: string): boolean =>
  typeof capture.types === 'function'
    ? capture.types(diagramType)
    : capture.types.includes(diagramType);

/** v12's reads, live: what the capture command records. */
function liveV12(
  capture: SymbolsCapture<unknown, unknown>,
  oracle: Oracle,
  recorded?: Map<string, Record<string, unknown>>
): SymbolsV12<unknown, unknown> {
  const parse = async (text: string) => {
    const result = await oracle.parse(text, capture.config?.(text));
    return result.accepted && readsType(capture, result.diagramType) ? result : undefined;
  };
  return {
    async read(item) {
      const result = await parse(item.source);
      return result && { diagramType: result.diagramType, model: capture.read(result.db) };
    },
    async readBack<T>(
      item: CorpusItem,
      text: string,
      view?: (read: unknown) => T
    ): Promise<T | undefined> {
      const result = await parse(text);
      const read =
        result && (capture.readBack ? capture.readBack(result.db) : capture.read(result.db));
      let value: unknown = null;
      if (read !== undefined) value = view ? view(read) : read;
      if (recorded) {
        const of = recorded.get(item.id) ?? {};
        of[inputHash(text)] = JSON.parse(JSON.stringify(value ?? null)) as unknown;
        recorded.set(item.id, of);
      }
      return (value ?? undefined) as T | undefined;
    },
  };
}

/**
 * The read-backs of a check run against the live v12, by item id; one run per oracle, until
 * {@link forgetReadBacks}.
 */
const checks = new Map<
  Oracle,
  WeakMap<SymbolsCapture<unknown, unknown>, Promise<Map<string, Record<string, unknown>>>>
>();

/**
 * Forgets the recorded read-backs, so the next capture runs the checks again: each run of the
 * time-zone and clock guard (`capture/zones.ts`) computes its own (`captureItems` calls it).
 */
export function forgetReadBacks(): void {
  checks.clear();
}

function recordedReadBacks(
  capture: SymbolsCapture<unknown, unknown>,
  oracle: Oracle
): Promise<Map<string, Record<string, unknown>>> {
  const byCapture = checks.get(oracle) ?? new WeakMap();
  checks.set(oracle, byCapture);
  let run = byCapture.get(capture);
  if (!run) {
    const recorded = new Map<string, Record<string, unknown>>();
    run = capture.check!(liveV12(capture, oracle, recorded)).then(() => recorded);
    byCapture.set(capture, run);
  }
  return run;
}

/** The `symbols` field of `item`'s line in a capture of the type that `capture` describes. */
export async function captureSymbols<M, B>(
  item: CorpusItem,
  oracle: Oracle,
  capture: SymbolsCapture<M, B>
): Promise<CapturedSymbols> {
  const untyped = capture as SymbolsCapture<unknown, unknown>;
  const read = await liveV12(untyped, oracle).read(item);
  if (!read) return null;
  const model = JSON.parse(JSON.stringify(read.model ?? null)) as unknown;
  const readBack = untyped.check && (await recordedReadBacks(untyped, oracle)).get(item.id);
  return readBack ? { diagramType: read.diagramType, model, readBack } : { ...read, model };
}

/** `type`'s symbols answers from `captured/v12/` unless `dir` says. */
export function symbolsV12<M, B = M>(
  type: string,
  { dir = CAPTURED_V12_DIR } = {}
): SymbolsV12<M, B> {
  const capture = loadCapture(type, { dir });
  const hint = recaptureHint(type);
  return {
    // eslint-disable-next-line @typescript-eslint/require-await -- a stale read rejects (D863)
    async read(item) {
      const symbols = capture.get(item, 'symbols');
      return symbols ? { diagramType: symbols.diagramType, model: symbols.model as M } : undefined;
    },
    // eslint-disable-next-line @typescript-eslint/require-await -- a stale read rejects (D863)
    async readBack<T>(item: CorpusItem, text: string) {
      const hash = inputHash(text);
      const value = capture.get(item, 'symbols')?.readBack?.[hash];
      if (value === undefined)
        throw new StaleCaptureError(
          `"${item.id}" has no read-back of ${hash} in ${type}.jsonl: ${hint}`
        );
      return value === null ? undefined : (value as T);
    },
  };
}

/**
 * The items of the other types' captures (`<type>.jsonl: <id>`) whose source v12 reads as a
 * type the specs `capture` describes read. A spec that ran over every parity suite reads its own
 * type's capture instead, and asserts this is empty, so a source of that type filed under
 * another type's corpus still fails until it moves.
 */
export function readElsewhere<M, B>(
  type: string,
  capture: SymbolsCapture<M, B>,
  types: readonly string[] = CAPTURE_TYPES,
  { dir = CAPTURED_V12_DIR } = {}
): string[] {
  const found: string[] = [];
  for (const other of types) {
    if (other === type) continue;
    for (const line of loadCapture(other, { dir }).lines)
      if (line.parse?.accepted && readsType(capture, line.parse.diagramType))
        found.push(`${other}.jsonl: ${line.id}`);
  }
  return found;
}
