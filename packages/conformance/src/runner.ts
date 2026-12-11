import { CAPTURERS, v12AdapterModel } from './capture/capture.ts';
import { decodeModel } from './capture/format.ts';
import type { CapturedAdapterModel, CapturedParse } from './capture/format.ts';
import { joinCaptures, loadCapture, recaptureHint, StaleCaptureError } from './capture/reader.ts';
import type { Capture } from './capture/reader.ts';
import { CAPTURE_TYPES } from './capture/sources.ts';
import { inputHash } from './divergences.ts';
import type { Oracle } from './oracle.ts';
import type {
  CorpusItem,
  DiagramAdapter,
  Divergence,
  DivergenceKind,
  ItemResult,
  ObservedDivergence,
  ParityReport,
} from './types.ts';

export interface RunParityOptions {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- adapters of any model type
  adapters: DiagramAdapter<any>[];
  corpus: Iterable<CorpusItem> | AsyncIterable<CorpusItem>;
  divergences?: Divergence[];
  /**
   * Where v12's answers are read from (D863): the checked-in capture of these types
   * (`captured/v12/`), by default every type's. A source the capture does not hold, or holds
   * from another source text, fails with `StaleCaptureError`, naming the command.
   */
  captures?: Capture | readonly Capture[];
  /**
   * A live or literal v12 instead of the capture: for the harness's own specs (a literal
   * oracle), and for the commands over sources no capture can hold, which only a person starts
   * (QA's `PARSE_FIXTURE_PATH`, `cli/oracle-parity.ts`; a fuzz seed of one's own,
   * `cli/railroad-fuzz.ts`). No spec passes a live one.
   */
  oracle?: Oracle;
}

/** v12's answers to the runner: a verdict per item, and an adapter's model where it accepted. */
interface V12Answers {
  parse(item: CorpusItem): Promise<CapturedParse>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- adapters of any model type (D863)
  model(item: CorpusItem, adapter: DiagramAdapter<any>): Promise<CapturedAdapterModel>;
}

const liveAnswers = (oracle: Oracle): V12Answers => ({
  parse: (item) => CAPTURERS.parse(item, oracle, { adapters: [] }),
  model: (item, adapter) => v12AdapterModel(adapter, item.source, oracle),
});

function capturedAnswers(captures: Capture | readonly Capture[] | undefined): V12Answers {
  const all = captures ?? CAPTURE_TYPES.map((type) => loadCapture(type));
  const capture = 'get' in all ? all : joinCaptures(all);
  return {
    parse: (item) => Promise.resolve(capture.get(item, 'parse')),
    model(item, adapter) {
      const entry = capture.get(item, 'model')[adapter.id];
      if (!entry)
        throw new StaleCaptureError(
          `"${item.id}" has no model by adapter "${adapter.id}" in the capture: ${recaptureHint()}`
        );
      return Promise.resolve('model' in entry ? { model: decodeModel(entry.model) } : entry);
    },
  };
}

/**
 * Compare every corpus item's v12 answer (captured, or from `options.oracle`) with the matching
 * v13 adapter's: accept/reject and the normalised models. Check the outcome against the
 * divergence list.
 *
 * The adapter is picked by the oracle's diagram type, or by the adapter's own detector when the
 * oracle rejects. Items no adapter claims are `skipped`.
 */
export async function runParity(options: RunParityOptions): Promise<ParityReport> {
  const v12 = options.oracle ? liveAnswers(options.oracle) : capturedAnswers(options.captures);
  const listed = options.divergences ?? [];
  const results: ItemResult[] = [];
  const observed: ObservedDivergence[] = [];
  const seenIds = new Set<string>();
  let count = 0;

  for await (const item of options.corpus) {
    seenIds.add(item.id);
    const result = await checkItem(item, options.adapters, v12);
    results.push(result);
    if (result.divergence) observed.push(result.divergence);
    // Let the event loop breathe on long runs (timers, reporters).
    if (++count % 50 === 0)
      await new Promise((resolve) => {
        setImmediate(resolve);
      });
  }

  const listedKeys = new Set(listed.map((d) => key(d.id, d.kind, d.inputHash)));
  const observedKeys = new Set(observed.map((d) => key(d.id, d.kind, d.inputHash)));
  const unlisted = observed.filter((d) => !listedKeys.has(key(d.id, d.kind, d.inputHash)));
  const expected = observed.filter((d) => listedKeys.has(key(d.id, d.kind, d.inputHash)));
  const disappeared = listed.filter(
    (d) => seenIds.has(d.id) && !observedKeys.has(key(d.id, d.kind, d.inputHash))
  );
  return {
    results,
    unlisted,
    disappeared,
    expected,
    ok: unlisted.length === 0 && disappeared.length === 0,
  };
}

const key = (id: string, kind: DivergenceKind, hash: string) => `${id}\0${kind}\0${hash}`;

async function checkItem(
  item: CorpusItem,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- adapters of any model type
  adapters: DiagramAdapter<any>[],
  answers: V12Answers
): Promise<ItemResult> {
  const v12 = await answers.parse(item);
  const adapter = v12.accepted
    ? adapters.find((a) => a.v12Types.includes(v12.diagramType))
    : adapters.find((a) => a.detect(item.source));
  if (!adapter) return { id: item.id, status: 'skipped', oracleAccepted: v12.accepted };

  // v12's model first: a live DB may be a singleton that the v13 side must not see changed.
  const withConfig = v12.accepted ? await answers.model(item, adapter) : undefined;
  const v12Model =
    withConfig && 'model' in withConfig
      ? bridgeV12(adapter, withConfig.model, item.source)
      : undefined;
  let v13Model: unknown;
  let v13Error: string | undefined;
  try {
    v13Model = adapter.normaliseV13(adapter.parse(item.source));
  } catch (error) {
    v13Error = error instanceof Error ? error.message : String(error);
  }
  const v13Accepted = v13Error === undefined;
  const base = { id: item.id, adapter: adapter.id, oracleAccepted: v12.accepted, v13Accepted };

  let kind: DivergenceKind | undefined;
  let detail = '';
  if (v12.accepted && !v13Accepted) {
    kind = 'reject';
    detail = v13Error ?? '';
  } else if (!v12.accepted && v13Accepted) {
    kind = 'accept';
    detail = v12.error;
  } else if (v12.accepted) {
    const paths = diffPaths(v12Model, v13Model);
    if (paths.length > 0) {
      kind = 'model';
      detail = paths.join(', ');
    }
  }
  if (!kind) return { ...base, status: 'agree' };
  return {
    ...base,
    status: 'diverge',
    divergence: {
      id: item.id,
      adapter: adapter.id,
      inputHash: inputHash(item.source),
      kind,
      detail,
    },
  };
}

/** v12's normalised model with the adapter's bridge (`DiagramAdapter.bridgeV12`) applied. */
function bridgeV12(adapter: DiagramAdapter<unknown>, model: unknown, source: string): unknown {
  return adapter.bridgeV12 ? adapter.bridgeV12(model, source) : model;
}

/** Paths where two plain-data values differ, e.g. `vertices[2].text`. At most `max` paths. */
export function diffPaths(a: unknown, b: unknown, path = '', max = 5): string[] {
  const out: string[] = [];
  walk(a, b, path, out, max);
  return out;
}

function walk(a: unknown, b: unknown, path: string, out: string[], max: number): void {
  if (out.length >= max || Object.is(a, b)) return;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) out.push(`${path}.length`);
    for (let i = 0; i < Math.min(a.length, b.length); i++)
      walk(a[i], b[i], `${path}[${i}]`, out, max);
    return;
  }
  if (isRecord(a) && isRecord(b) && !Array.isArray(a) && !Array.isArray(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of [...keys].sort()) walk(a[k], b[k], path ? `${path}.${k}` : k, out, max);
    return;
  }
  out.push(path || '(root)');
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
