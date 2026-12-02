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
import { parseCapture, settingField } from './format.ts';
import type { CaptureKind, CaptureKinds, CaptureLine, Setting } from './format.ts';

/** The folder of the checked-in capture files. */
export const CAPTURED_V12_DIR = fileURLToPath(new URL('../../captured/v12/', import.meta.url));

/** The command that writes `type`'s capture file. */
export const captureCommand = (type: string): string => `pnpm capture:v12 ${type}`;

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
  const run = `run \`${captureCommand(type)}\` in packages/conformance`;
  if (!existsSync(path)) throw new StaleCaptureError(`${path} does not exist: ${run}`);
  const lines = parseCapture(readFileSync(path, 'utf8'), path);
  const byId = new Map(lines.map((line) => [line.id, line]));
  const field = (item: CorpusItem, name: string): unknown => {
    const line = byId.get(item.id);
    if (!line) throw new StaleCaptureError(`${type}.jsonl has no line for "${item.id}": ${run}`);
    const hash = inputHash(item.source);
    if (line.hash !== hash)
      throw new StaleCaptureError(
        `"${item.id}" was captured from another source (${line.hash}, now ${hash}): ${run}`
      );
    const result = (line as Record<string, unknown>)[name];
    if (result === undefined)
      throw new StaleCaptureError(`"${item.id}" has no "${name}" in ${type}.jsonl: ${run}`);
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
