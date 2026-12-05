import { describe, expect, it } from 'vitest';
import { layoutV12 } from '../layout-capture.ts';
import {
  ganttV12,
  GANTT_NOWS,
  localInstant,
  SCHEDULE_CHECKS,
  scheduleSetting,
  type GanttV12,
} from './layout-capture.ts';

/**
 * The schedule helper's own checks (spec #293 T3), on what the capture command wrote with it
 * (`v12-schedule.ts`, `layout-capture.ts`, D863, #1615): v12's getTasks() at the oracle's
 * instant, in local time. Removed with the command at 13.0 (#1619).
 */
const [ORACLE_NOW] = GANTT_NOWS;
const TODAY = new Date(new Date(localInstant(ORACLE_NOW)).setHours(0, 0, 0, 0)).getTime();
const captured = layoutV12('gantt');
const v12 = (check: keyof typeof SCHEDULE_CHECKS): GanttV12 =>
  ganttV12(captured, SCHEDULE_CHECKS[check], scheduleSetting(ORACLE_NOW));

describe('v12 schedule oracle', () => {
  it('schedules in local time', () => {
    expect(v12('localTime')).toEqual({
      ok: true,
      tasks: [
        expect.objectContaining({ id: 'a', start: new Date(2014, 0, 1).getTime(), order: 0 }),
        expect.objectContaining({ id: 'task1', start: new Date(2014, 0, 3).getTime() }),
      ],
    });
  });

  it('falls back to today for an undeclared id, even after a diagram that declared it', () => {
    // Without the flush, v12's stale `taskDb.yy` (0) would name `b` itself, which never resolves.
    expect(v12('declares')).toMatchObject({ ok: true });
    const s = v12('undeclared');
    expect(s.ok && s.tasks[0]!.start).toBe(TODAY);
  });

  it('reports where v12 failed', () => {
    expect(v12('noStart')).toMatchObject({ ok: false });
    expect(v12('invalidDate')).toMatchObject({
      ok: false,
      error: expect.stringContaining('Invalid date:nope') as unknown,
    });
    expect(v12('noDuration')).toMatchObject({ ok: false });
  });
});
