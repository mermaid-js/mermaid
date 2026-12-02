import { afterEach, describe, expect, it } from 'vitest';
import type { Oracle } from '../oracle.ts';
import { captureSymbols, forgetReadBacks } from '../symbols-capture.ts';
import type { SymbolsCapture } from '../symbols-capture.ts';
import type { CaptureLine } from './format.ts';
import { CLOCK_SHIFT, captureInZones, ZONE_CHECK } from './zones.ts';

const TZ = process.env.TZ;
afterEach(() => {
  if (TZ === undefined) delete process.env.TZ;
  else process.env.TZ = TZ;
});

/** The local hour of the epoch: 0 in UTC, 16 in Los Angeles (UTC−8 in January). */
const localHour = () => new Date(0).getHours();

/** Today, as a day number: it moves when the clock moves by {@link CLOCK_SHIFT}. */
const today = () => Math.floor(Date.now() / 86_400_000);

const line = (fields: Record<string, unknown>): CaptureLine =>
  ({ id: 'e2e/a.mmd', hash: 'sha256:0123456789abcdef', ...fields }) as CaptureLine;

/**
 * Decision 4 of the #1044 review (D863): a result that depends on the time zone is captured
 * under a `tz` setting, or the capture command stops.
 */
describe('captureInZones', () => {
  it('keeps the lines captured in the first zone when no result depends on the zone', async () => {
    const zones: string[] = [];
    const result = await captureInZones(['UTC', 'America/Los_Angeles'], () => {
      zones.push(process.env.TZ!);
      return Promise.resolve([line({ parse: { accepted: true, diagramType: 'pie' } })]);
    });
    expect(zones).toEqual(['UTC', 'America/Los_Angeles']);
    expect(result).toEqual({
      lines: [line({ parse: { accepted: true, diagramType: 'pie' } })],
      dependent: [],
    });
  });

  it('names each line and field whose result changes with the zone', async () => {
    const result = await captureInZones(['UTC', 'America/Los_Angeles'], () =>
      Promise.resolve([
        line({ parse: { accepted: true, diagramType: 'gantt' }, model: localHour() }),
      ])
    );
    expect(result.dependent).toEqual(['e2e/a.mmd: model (UTC: 0, America/Los_Angeles: 16)']);
  });

  it('accepts a result that changes with the zone in a field captured under a tz setting', async () => {
    const result = await captureInZones(['UTC', 'America/Los_Angeles'], () =>
      Promise.resolve([line({ 'layout@now=2026-11-05T12:00;tz=UTC': localHour() })])
    );
    expect(result.dependent).toEqual([]);
  });

  it('names a line one zone has and the other has not', async () => {
    let calls = 0;
    const result = await captureInZones(['UTC', 'America/Los_Angeles'], () =>
      Promise.resolve(calls++ === 0 ? [line({ parse: null })] : [])
    );
    expect(result.dependent).toEqual([
      'e2e/a.mmd: the line (UTC: present, America/Los_Angeles: absent)',
    ]);
  });

  it('restores TZ after each run', async () => {
    process.env.TZ = 'Asia/Tokyo';
    await captureInZones(['UTC', 'America/Los_Angeles'], () => Promise.resolve([]));
    expect(process.env.TZ).toBe('Asia/Tokyo');
  });

  it('checks two zones whose wall clocks differ, both from UTC and from each other', () => {
    const offsets = ZONE_CHECK.map((tz) => {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        hour: 'numeric',
        hourCycle: 'h23',
      })
        .formatToParts(new Date(0))
        .find((p) => p.type === 'hour')!.value;
      return Number(parts);
    });
    expect(ZONE_CHECK).toHaveLength(2);
    expect(new Set([0, ...offsets]).size).toBe(3);
  });

  it('names a result that changes with the clock: the second run reads it shifted', async () => {
    const result = await captureInZones(['UTC', 'America/Los_Angeles'], () =>
      Promise.resolve([line({ model: today() })])
    );
    expect(result.dependent).toHaveLength(1);
    expect(result.dependent[0]).toMatch(
      /^e2e\/a\.mmd: model \(UTC: \d+, America\/Los_Angeles: \d+\)$/
    );
    expect(CLOCK_SHIFT).toBeGreaterThan(86_400_000);
  });

  it('accepts a result that changes with the clock in a field captured under a now setting', async () => {
    const result = await captureInZones(['UTC', 'America/Los_Angeles'], () =>
      Promise.resolve([line({ 'layout@now=2026-11-05T12:00': today() })])
    );
    expect(result.dependent).toEqual([]);
  });

  it('puts the clock back after the run', async () => {
    const before = globalThis.Date;
    await captureInZones(['UTC', 'America/Los_Angeles'], () => Promise.resolve([]));
    expect(globalThis.Date).toBe(before);
    expect(Math.abs(Date.now() - new Date().getTime())).toBeLessThan(1000);
  });

  it("computes each run's symbols read-backs itself, so a zone-dependent read-back shows", async () => {
    const item = { id: 'e2e/a.mmd', source: 'pie' };
    // v12's read of the source is the same in every zone; its read-back of a rename is not.
    const oracle = {
      version: '12.2.0',
      detect: () => 'pie',
      parse: (text: string) =>
        Promise.resolve({ accepted: true as const, diagramType: 'pie', db: { text } }),
    } satisfies Oracle;
    const capture: SymbolsCapture<string, number> = {
      types: ['pie'],
      read: (db) => (db as { text: string }).text,
      readBack: () => localHour(),
      check: async (v12) => v12.readBack(item, 'pie renamed'),
    };
    const result = await captureInZones(['UTC', 'America/Los_Angeles'], async () => {
      forgetReadBacks();
      const symbols = await captureSymbols(item, oracle, capture);
      return [line({ symbols })];
    });
    expect(result.dependent).toHaveLength(1);
    expect(result.dependent[0]).toMatch(/^e2e\/a\.mmd: symbols /);
  });
});
