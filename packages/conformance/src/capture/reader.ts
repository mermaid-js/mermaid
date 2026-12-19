/**
 * The reader the specs use for v12's results (D863): the checked-in capture
 * `captured/v12/<type>.jsonl` (format in `format.ts`), never a live `mermaid@12`.
 *
 * The staleness check is here: an item the capture has no line for, an item whose source hashes
 * otherwise than when it was captured, and a kind its line was captured without all fail, and
 * the error names the command that brings the capture up to date.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inputHash } from '../divergences.ts';
import type { CorpusItem } from '../types.ts';
import { decodeModel, parseCapture, settingField } from './format.ts';
import type { CaptureKind, CaptureKinds, CaptureLine, Setting } from './format.ts';

/** The folder of the checked-in capture files. */
export const CAPTURED_V12_DIR = fileURLToPath(new URL('../../captured/v12/', import.meta.url));

/** The command that writes `type`'s capture file. */
export const captureCommand = (type: string): string => `pnpm capture:v12 ${type}`;

/** What a stale read's message ends with: the command for `type`, or for every type. */
export const recaptureHint = (type = '--all'): string =>
  `run \`${captureCommand(type)}\` in packages/conformance`;

/** A capture that does not hold what a spec asked for. Its message names the command. */
export class StaleCaptureError extends Error {
  override name = 'StaleCaptureError';
}

/** One type's capture. */
export interface Capture {
  readonly type: string;
  /** The file's lines, sorted by id. */
  readonly lines: readonly CaptureLine[];
  /**
   * v12's result of `kind` for `item`. Throws {@link StaleCaptureError} when the capture has no
   * line for the item's id, when the item's source is not the one captured under that id, or
   * when the line has no `kind`.
   */
  get<K extends CaptureKind>(item: CorpusItem, kind: K): CaptureKinds[K];
  /**
   * Like {@link get}, for a result captured under `setting` (a clock, a time zone, a config):
   * the field `settingField(kind, setting)` (`format.ts`). A setting the line was not captured
   * under is stale too.
   */
  getAt<K extends CaptureKind>(item: CorpusItem, kind: K, setting: Setting): CaptureKinds[K];
}

/** `type`'s capture file, from `captured/v12/` unless `dir` names another folder. */
export function loadCapture(type: string, { dir = CAPTURED_V12_DIR } = {}): Capture {
  const path = join(dir, `${type}.jsonl`);
  const hint = recaptureHint(type);
  if (!existsSync(path)) throw new StaleCaptureError(`${path} does not exist: ${hint}`);
  const lines = parseCapture(readFileSync(path, 'utf8'), path);
  const byId = new Map(lines.map((line) => [line.id, line]));
  const field = (item: CorpusItem, name: string): unknown => {
    const line = byId.get(item.id);
    if (!line) throw new StaleCaptureError(`${type}.jsonl has no line for "${item.id}": ${hint}`);
    const hash = inputHash(item.source);
    if (line.hash !== hash)
      throw new StaleCaptureError(
        `"${item.id}" was captured from another source (${line.hash}, now ${hash}): ${hint}`
      );
    const result = (line as Record<string, unknown>)[name];
    if (result === undefined)
      throw new StaleCaptureError(`"${item.id}" has no "${name}" in ${type}.jsonl: ${hint}`);
    return result;
  };
  return {
    type,
    lines,
    get: (item, kind) => field(item, kind) as CaptureKinds[typeof kind],
    getAt: (item, kind, setting) =>
      field(item, settingField(kind, setting)) as CaptureKinds[typeof kind],
  };
}

/**
 * Several types' captures read as one, for a run whose items come from every type (the main
 * parity run, `fuzz/decided.spec.ts`): an item is read from the capture whose line has its id
 * and its source's hash. Ids are per type, so two types may hold one id with two sources.
 */
export function joinCaptures(captures: readonly Capture[]): Capture {
  const byId = new Map<string, Capture[]>();
  for (const capture of captures)
    for (const line of capture.lines) {
      const holders = byId.get(line.id) ?? [];
      holders.push(capture);
      byId.set(line.id, holders);
    }
  const holder = (item: CorpusItem): Capture => {
    const holders = byId.get(item.id);
    if (!holders)
      throw new StaleCaptureError(`no capture has a line for "${item.id}": ${recaptureHint()}`);
    const hash = inputHash(item.source);
    const exact = holders.find((c) => c.lines.some((l) => l.id === item.id && l.hash === hash));
    return exact ?? holders[0]!;
  };
  return {
    type: captures.map((c) => c.type).join(','),
    lines: captures.flatMap((c) => c.lines),
    get: (item, kind) => holder(item).get(item, kind),
    getAt: (item, kind, setting) => holder(item).getAt(item, kind, setting),
  };
}

/**
 * A hand-written source as a capture item, id `<list>/<hash>`: a spec that compares sources
 * written in its code finds each one's line from the source alone, and a changed source is a
 * new id the capture lacks.
 */
export const listedSource = (list: string, source: string): CorpusItem => ({
  id: `${list}/${inputHash(source).replace(/^sha256:/, '')}`,
  source,
});

/** v12's answer for one item as a spec reads it: the verdict and, where it accepted, a model. */
export type CapturedV12 =
  | { accepted: true; diagramType: string; model: unknown }
  | { accepted: false; error: string };

/**
 * v12's verdict on `item` and, where v12 accepted it, adapter `adapterId`'s model of it
 * (decoded, before any bridge). With `setting`, both as captured under it (`getAt`). Throws
 * {@link StaleCaptureError}, naming the command, when the line has no model by that adapter,
 * as the runner does.
 */
export function capturedV12(
  capture: Capture,
  item: CorpusItem,
  adapterId: string,
  setting?: Setting
): CapturedV12 {
  const parse = setting ? capture.getAt(item, 'parse', setting) : capture.get(item, 'parse');
  if (!parse.accepted) return parse;
  const models = setting ? capture.getAt(item, 'model', setting) : capture.get(item, 'model');
  const entry = models[adapterId];
  if (!entry)
    throw new StaleCaptureError(
      `"${item.id}" has no model by adapter "${adapterId}" in ${capture.type}.jsonl: ${recaptureHint(capture.type)}`
    );
  if ('error' in entry)
    throw new Error(`"${item.id}": v12 rejected it with ${adapterId}'s config: ${entry.error}`);
  return { ...parse, model: decodeModel(entry.model) };
}
