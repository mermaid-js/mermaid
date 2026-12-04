import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { formatCapture, type CaptureLine } from './capture/format.ts';
import { StaleCaptureError } from './capture/reader.ts';
import { inputHash } from './divergences.ts';
import { captureLayout, layoutItems, layoutV12, planLayout } from './layout-capture.ts';
import type { LayoutCapture } from './layout-capture.ts';
import { literalOracle } from './capture/literal-oracle.ts';
import type { Setting } from './capture/format.ts';

const a = { id: 'a', source: 'pie\n"a" : 1' };
const b = { id: 'b', source: 'pie\n"b" : 2' };
const other = { id: 'c', source: 'pie\n"c" : 3' };
const oracle = literalOracle({});

/** A type whose specs compare `a` plainly and `a`, `b` at two instants. */
const capture: LayoutCapture = {
  runs: [
    { items: () => Promise.resolve([a]) },
    {
      items: () => Promise.resolve([a, b]),
      settings: [{ now: '2026-11-05T12:00' }, { now: '2019-02-03T08:15' }],
    },
  ],
  v12: (item, _oracle, setting?: Setting) =>
    Promise.resolve({ source: item.source.length, now: setting?.now ?? null }),
};

describe('the layout capture', () => {
  it('holds every item of every run, once', async () => {
    expect((await layoutItems(capture)).map((i) => i.id)).toEqual(['a', 'a', 'b']);
  });

  it("captures v12's values for each run an item is in, a field per setting", async () => {
    const plan = await planLayout(capture);
    expect(await captureLayout(a, oracle, capture, plan)).toEqual({
      plain: { source: 11, now: null },
      at: [
        [{ now: '2026-11-05T12:00' }, { source: 11, now: '2026-11-05T12:00' }],
        [{ now: '2019-02-03T08:15' }, { source: 11, now: '2019-02-03T08:15' }],
      ],
    });
    expect(await captureLayout(b, oracle, capture, plan)).toEqual({
      plain: undefined,
      at: [
        [{ now: '2026-11-05T12:00' }, { source: 11, now: '2026-11-05T12:00' }],
        [{ now: '2019-02-03T08:15' }, { source: 11, now: '2019-02-03T08:15' }],
      ],
    });
  });

  it('captures null for an item no run holds, or one a run holds with another source', async () => {
    const plan = await planLayout(capture);
    expect(await captureLayout(other, oracle, capture, plan)).toEqual({ plain: null, at: [] });
    const changed = { id: 'a', source: 'pie' };
    expect(await captureLayout(changed, oracle, capture, plan)).toEqual({ plain: null, at: [] });
  });

  it('keeps the numbers JSON cannot hold, and reads them back', async () => {
    const plan = await planLayout(capture);
    const odd: LayoutCapture = {
      ...capture,
      v12: () => Promise.resolve({ sizes: [Infinity, -Infinity, NaN, 1], text: 'NaN' }),
    };
    const { plain = null } = await captureLayout(a, oracle, odd, plan);
    const dir = mkdtempSync(join(tmpdir(), 'captured-layout-'));
    try {
      writeFileSync(
        join(dir, 'pie.jsonl'),
        formatCapture([{ id: 'a', hash: inputHash(a.source), layout: plain }])
      );
      expect(layoutV12('pie', { dir }).get(a)).toEqual({
        sizes: [Infinity, -Infinity, NaN, 1],
        text: 'NaN',
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses a null result for an item a run holds', async () => {
    const plan = await planLayout(capture);
    const empty: LayoutCapture = { ...capture, v12: () => Promise.resolve(null) };
    await expect(captureLayout(a, oracle, empty, plan)).rejects.toThrow(/"a": v12 gave no layout/);
  });
});

describe('the layout reader', () => {
  const dir = mkdtempSync(join(tmpdir(), 'captured-layout-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const at = { now: '2026-11-05T12:00' };
  const lines: CaptureLine[] = [
    {
      id: 'a',
      hash: inputHash(a.source),
      layout: { x: 1 },
      'layout@now=2026-11-05T12:00': { x: 2 },
    },
    { id: 'c', hash: inputHash(other.source), layout: null },
  ];
  writeFileSync(join(dir, 'pie.jsonl'), formatCapture(lines));
  const v12 = layoutV12('pie', { dir });

  it("gives v12's values for an item, plain or under a setting", () => {
    expect(v12.get(a)).toEqual({ x: 1 });
    expect(v12.getAt(a, at)).toEqual({ x: 2 });
  });

  it('fails as stale where the layout specs never asked for the item, naming the command', () => {
    expect(() => v12.get(other)).toThrow(StaleCaptureError);
    expect(() => v12.get(other)).toThrow(/"c" has no layout.*pnpm capture:v12 pie/);
    expect(() => v12.getAt(a, { now: '2019-02-03T08:15' })).toThrow(StaleCaptureError);
  });
});
