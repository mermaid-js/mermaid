import { afterEach, describe, expect, it } from 'vitest';
import type { CaptureLine } from './format.ts';
import { captureInZones, ZONE_CHECK } from './zones.ts';

const TZ = process.env.TZ;
afterEach(() => {
  if (TZ === undefined) delete process.env.TZ;
  else process.env.TZ = TZ;
});

/** The local hour of the epoch: 0 in UTC, 16 in Los Angeles (UTC−8 in January). */
const localHour = () => new Date(0).getHours();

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
});
