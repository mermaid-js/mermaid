/**
 * The staleness check over the checked-in capture (D863): every type's `captured/v12/<type>.jsonl`
 * holds exactly the items of its capture corpus (`sources.ts`), each under the hash of its
 * source now and with every kind of `format.ts` that applies to it. A fixture added, changed or removed without
 * `pnpm capture:v12 <type>` fails here, before any spec reads a stale line. Loads no v12.
 */
import { describe, expect, it } from 'vitest';
import { inputHash } from '../divergences.ts';
import { KIND_ORDER, holdsKind, kindApplies } from './format.ts';
import { captureCommand, loadCapture } from './reader.ts';
import { CAPTURE_TYPES, captureCorpus } from './sources.ts';

describe.each(CAPTURE_TYPES)('captured/v12/%s.jsonl', (type) => {
  it('holds every item of the capture corpus, as it is now, and nothing else', async () => {
    const capture = loadCapture(type);
    const now = new Map(
      (await captureCorpus(type)).map((item) => [item.id, inputHash(item.source)])
    );
    const captured = new Map(capture.lines.map((line) => [line.id, line.hash]));
    const missing = [...now.keys()].filter((id) => !captured.has(id));
    const changed = [...now].filter(([id, hash]) => captured.has(id) && captured.get(id) !== hash);
    const gone = [...captured.keys()].filter((id) => !now.has(id));
    // Each kind on exactly the lines it applies to (`kindApplies`).
    const incomplete = capture.lines.filter((line) =>
      KIND_ORDER.some((k) => holdsKind(line, k) !== kindApplies(k, line.id, type))
    );
    const stale = {
      missing,
      changed: changed.map(([id]) => id),
      gone,
      incomplete: incomplete.map((l) => l.id),
    };
    expect(stale, `run \`${captureCommand(type)}\` in packages/conformance`).toEqual({
      missing: [],
      changed: [],
      gone: [],
      incomplete: [],
    });
    expect(now.size).toBeGreaterThan(0);
    // Builds the corpus, with the lexer gates' copies (T2): seconds, more under a full run.
  }, 60_000);
});
