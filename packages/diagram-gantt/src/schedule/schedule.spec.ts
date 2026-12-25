import { describe, expect, it } from 'vitest';
import { LimitError } from '@mermaid-js/core/limits';
import { Steps } from '../steps.ts';
import { FixtureDb } from './fixtures.ts';
import { schedule } from './schedule.ts';
import { ScheduleError, type ScheduledTask } from './types.ts';

// Spec #293 T3: the schedule seam. Expected dates are v12's (`ganttDb.spec.ts` at fa796a943
// and the v12 oracle), written as local dates, so every case holds in both zones the gantt
// projects run in (UTC, America/Los_Angeles).
const NOW = new Date(2031, 4, 6, 9, 30).getTime();
const TODAY = new Date(2031, 4, 6).getTime();
const d = (y: number, m: number, day: number, h = 0, min = 0): number =>
  new Date(y, m - 1, day, h, min).getTime();
const run = (db: FixtureDb, now = NOW) => schedule(db.input(), { now });
const times = (t: ScheduledTask): [number?, number?] => [t.start, t.end];
const ymd = () => new FixtureDb().setDateFormat('YYYY-MM-DD');

describe('schedule follows v12 getTasks()', () => {
  it('reads fixed dates and durations', () => {
    const s = run(
      ymd()
        .addTask('a', 'id1,2013-01-01,2013-01-12')
        .addTask('b', 'id2,2013-01-01,2h')
        .addTask('c', 'id3,2013-01-01,2w')
        .addTask('d', '2013-01-01,4d')
    );
    expect(s.tasks.map(times)).toEqual([
      [d(2013, 1, 1), d(2013, 1, 12)],
      [d(2013, 1, 1), d(2013, 1, 1, 2)],
      [d(2013, 1, 1), d(2013, 1, 15)],
      [d(2013, 1, 1), d(2013, 1, 5)],
    ]);
    expect(s.tasks.map((t) => [t.task.id, t.order])).toEqual([
      ['id1', 0],
      ['id2', 1],
      ['id3', 2],
      ['task1', 3],
    ]);
  });

  it('starts a one-field task where the one before ends', () => {
    const s = run(ymd().addTask('a', 'id1,2013-01-01,2w').addTask('b', '2d'));
    expect(times(s.tasks[1]!)).toEqual([d(2013, 1, 15), d(2013, 1, 17)]);
  });

  it('resolves after and until across sections and forward references', () => {
    const s = run(
      ymd()
        .addSection('sec1')
        .addTask('t1', 'id1,2013-01-01,2w')
        .addTask('t2', 'id2,after id3,1d')
        .addSection('sec2')
        .addTask('t3', 'id3,after id1,2d')
        .addTask('t4', 'id4,2013-01-01,until id3')
    );
    expect(s.tasks.map(times)).toEqual([
      [d(2013, 1, 1), d(2013, 1, 15)],
      [d(2013, 1, 17), d(2013, 1, 18)],
      [d(2013, 1, 15), d(2013, 1, 17)],
      [d(2013, 1, 1), d(2013, 1, 15)],
    ]);
  });

  it('takes the latest end of several after ids and the earliest start of several until ids', () => {
    const s = run(
      ymd()
        .addTask('t1', 'id1,after id2 id3 id4,1d')
        .addTask('t2', 'id2,2013-01-01,1d')
        .addTask('t3', 'id3,2013-02-01,3d')
        .addTask('t4', 'id4,2013-02-01,2d')
        .addTask('t5', 'id5,2013-01-01,until id2 id3 id4')
    );
    expect(s.tasks[0]!.end).toBe(d(2013, 2, 5));
    expect(s.tasks[4]!.end).toBe(d(2013, 1, 1));
  });

  it('waits for every after id defined later, even when an earlier id is already resolved (#4424)', () => {
    const s = run(
      ymd()
        .addTask('node1', 'node1,2000-01-01,1d')
        .addTask('node2', 'node2,after node1 node3,1d')
        .addTask('node3', 'node3,after node1,1d')
    );
    expect(times(s.tasks[2]!)).toEqual([d(2000, 1, 2), d(2000, 1, 3)]);
    expect(times(s.tasks[1]!)).toEqual([d(2000, 1, 3), d(2000, 1, 4)]);
  });

  it('waits for every until id defined later, even when an earlier id is already resolved (#4424)', () => {
    const s = run(
      ymd()
        .addTask('task1', 'id1,2013-02-10,1d')
        .addTask('task2', 'id2,2013-01-01,until id1 id3')
        .addTask('task3', 'id3,2013-01-20,1d')
    );
    expect(times(s.tasks[1]!)).toEqual([d(2013, 1, 1), d(2013, 1, 20)]);
  });

  it('resolves a long chain of forward-referenced after ids past eleven tasks', () => {
    const db = ymd().addTask('seed', 'seed,2000-01-01,1d');
    for (let i = 1; i < 15; i++) {
      db.addTask(`t${i}`, `t${i},after seed t${i + 1},1d`);
    }
    db.addTask('t15', 't15,after seed,1d');
    const s = run(db);
    expect(s.tasks).toHaveLength(16);
    expect(s.unresolvedIds).toEqual([]);
    // t15 starts Jan 2 (after seed), t14 starts Jan 3 (after t15), ..., t1 starts Jan 16.
    expect(times(s.tasks[15]!)).toEqual([d(2000, 1, 2), d(2000, 1, 3)]);
    expect(times(s.tasks[1]!)).toEqual([d(2000, 1, 16), d(2000, 1, 17)]);
  });

  it('resolves mutual until references, combined forward after+until, duplicate ids and one-field tasks', () => {
    const s = run(
      ymd()
        .addTask('mutualA', 'ma,2020-01-01,until mb')
        .addTask('mutualB', 'mb,2020-01-20,until ma')
        .addTask('both', 'both,after later1 later1,until later2')
        .addTask('follow', '2d')
        .addTask('later1', 'later1,2020-01-02,1d')
        .addTask('later2', 'later2,after later3,1d')
        .addTask('later3', 'later3,2020-01-10,1d')
    );
    expect(s.unresolvedIds).toEqual([]);
    expect(times(s.tasks[0]!)).toEqual([d(2020, 1, 1), d(2020, 1, 20)]);
    expect(times(s.tasks[1]!)).toEqual([d(2020, 1, 20), d(2020, 1, 1)]);
    expect(times(s.tasks[2]!)).toEqual([d(2020, 1, 3), d(2020, 1, 11)]);
    expect(times(s.tasks[3]!)).toEqual([d(2020, 1, 11), d(2020, 1, 13)]);
  });

  it('falls back to local midnight of now for unknown ids, and lists them once', () => {
    const s = run(
      ymd()
        .addTask('t1', 'id1,2013-01-01,2w')
        .addTask('t2', 'id2,after id9 id8,1d')
        .addTask('t3', 'id3,2013-01-01,until id9')
    );
    expect(s.tasks[1]!.start).toBe(TODAY);
    expect(s.tasks[2]!.end).toBe(TODAY);
    expect(s.unknownIds).toEqual(['id9', 'id8']);
  });

  it('records the statement and the task kind that named each unknown id', () => {
    const s = run(
      ymd()
        .addTask('t1', 'id1,2013-01-01,2w')
        .addTask('t2', 'id2,after id9 id8,1d')
        .addTask('t3', 'id3,2013-01-01,until id9')
        .addTask('t4', 'milestone, m1, after id9, 0d')
        .addTask('t5', 'id5,after id9,1d')
    );
    expect(s.unknownRefs).toEqual([
      { id: 'id9', kind: 'after', milestone: true },
      { id: 'id8', kind: 'after', milestone: false },
      { id: 'id9', kind: 'until', milestone: false },
    ]);
    expect(s.unknownIds).toEqual(['id9', 'id8']);
  });

  it('records a __proto__ reference with its statement', () => {
    const s = run(ymd().addTask('a', 'a,2020-01-01,until __proto__'));
    expect(s.unknownRefs).toEqual([{ id: '__proto__', kind: 'until', milestone: false }]);
  });

  it('lists data that is neither a date nor a duration, and gives the task no duration', () => {
    const s = run(ymd().addTask('M1', 'milestone, 2023-01-01, m1'));
    expect(times(s.tasks[0]!)).toEqual([d(2023, 1, 1), d(2023, 1, 1)]);
    expect(s.badDurations).toEqual(['m1']);
  });

  it('lists the bad durations a milestone wrote apart from the others', () => {
    const s = run(
      ymd().addTask('M1', 'milestone, 2023-01-01, m1').addTask('t', 't1, 2023-01-01, soon')
    );
    expect(s.badDurations).toEqual(['m1', 'soon']);
    expect(s.milestoneBadDurations).toEqual(['m1']);
  });

  it('pushes ends past excluded days, keeping where the bar ends', () => {
    const s = run(
      ymd()
        .setExcludes('weekends 2019-02-06,friday')
        .addTask('test1', 'id1,2019-02-01,1d')
        .addTask('test2', 'id2,after id1,2d')
        .addTask('test3', 'id3,after id2,7d')
        .addTask('test4', 'id4,2019-02-01,2019-02-20')
        .addTask('test5', 'id5,after id4,1d')
        .addTask('test6', 'id6,2019-02-13,2d')
        .addTask('test7', 'id7,after id6,1d')
    );
    expect(s.tasks.map((t) => [t.start, t.end, t.renderEnd])).toEqual([
      [d(2019, 2, 1), d(2019, 2, 4), d(2019, 2, 2)],
      [d(2019, 2, 4), d(2019, 2, 7), d(2019, 2, 6)],
      [d(2019, 2, 7), d(2019, 2, 20), d(2019, 2, 20)],
      [d(2019, 2, 1), d(2019, 2, 20), undefined],
      [d(2019, 2, 20), d(2019, 2, 21), d(2019, 2, 21)],
      [d(2019, 2, 13), d(2019, 2, 18), d(2019, 2, 15)],
      [d(2019, 2, 18), d(2019, 2, 19), d(2019, 2, 19)],
    ]);
    expect(s.tasks[3]!.manualEnd).toBe(true);
  });

  it('starts weekends on friday when told to', () => {
    const s = run(
      ymd().setExcludes('weekends').setWeekend('friday').addTask('t', 'id1,2024-02-28, 3d')
    );
    expect(s.tasks[0]!.end).toBe(d(2024, 3, 4));
  });

  it('never pushes an end written as YYYY-MM-DD, whatever the format', () => {
    // `2019-02-08` is not a `DD/MM/YYYY` date, so it is read as a duration (invalid: no
    // duration), yet v12 still marks it manual and skips the excludes.
    const s = run(
      new FixtureDb()
        .setDateFormat('DD/MM/YYYY')
        .setExcludes('weekends')
        .addTask('t', 'id1,01/02/2019,2019-02-08')
    );
    expect(s.tasks[0]!.manualEnd).toBe(true);
    expect(s.tasks[0]!.end).toBe(d(2019, 2, 1));
  });

  it('adds a day to end dates under inclusiveEndDates, not to durations', () => {
    const s = run(
      ymd()
        .enableInclusiveEndDates()
        .addTask('a', 'id1,2019-02-01,1d')
        .addTask('b', 'id2,2019-02-01,2019-02-03')
    );
    expect(s.tasks.map(times)).toEqual([
      [d(2019, 2, 1), d(2019, 2, 2)],
      [d(2019, 2, 1), d(2019, 2, 4)],
    ]);
  });

  it('reads x as milliseconds', () => {
    const s = run(
      new FixtureDb()
        .setDateFormat('x')
        .addTask('a', 'id1,0,20ms')
        .addTask('b', 'id2,after id1,5ms')
        .addTask('c', 'id4,after id2,0.005s')
    );
    expect(s.tasks.map(times)).toEqual([
      [0, 20],
      [20, 25],
      [25, 30],
    ]);
  });

  it('gives vert markers no row', () => {
    const s = run(
      ymd().addTask('a', '2020-01-01,1d').addTask('v', 'vert, 2020-01-02,0d').addTask('b', '1d')
    );
    expect(s.tasks.map((t) => t.order)).toEqual([0, -1, 1]);
  });

  it('leaves a cycle of references unresolved and lists their ids', () => {
    const s = run(
      ymd()
        .addTask('seed', 'seed,2000-01-01,1d')
        .addTask('a', 'a,after seed b,1d')
        .addTask('b', 'b,after a,1d')
    );
    expect(s.tasks[0]!.end).toBe(d(2000, 1, 2));
    expect(s.tasks.slice(1).map((t) => t.start)).toEqual([undefined, undefined]);
    expect(s.unresolvedIds).toEqual(['a', 'b']);
  });

  it('cannot find a __proto__ id, as v12 stored ids on a plain object', () => {
    const s = run(
      ymd().addTask('a', '__proto__,2020-01-01,1d').addTask('b', 'b,after __proto__,1d')
    );
    expect(s.tasks[1]!.start).toBe(TODAY);
    expect(s.unknownIds).toEqual(['__proto__']);
  });

  it('is pure: the same input and now give the same schedule', () => {
    const db = ymd().addTask('a', 'a,after nope,1d');
    expect(run(db, NOW)).toEqual(run(db, NOW));
    expect(run(db, NOW + 86_400_000).tasks[0]!.start).toBe(TODAY + 86_400_000);
  });
});

describe('schedule errors are where v12 threw (D274)', () => {
  const fails = (db: FixtureDb) => {
    try {
      run(db);
    } catch (e) {
      if (e instanceof ScheduleError) return [e.kind, e.index, e.message];
      throw e;
    }
    return undefined;
  };

  it('rejects an invalid date and a year past 10000', () => {
    expect(fails(ymd().addTask('a', 'a,2020-01-01,1d').addTask('b', 'b,nonsense,1d'))).toEqual([
      'invalidDate',
      1,
      expect.stringContaining('Invalid date:nonsense'),
    ]);
    expect(
      fails(new FixtureDb().setDateFormat('YYYYMMDD').addTask('t', 'id1,202304,1d'))![2]
    ).toContain('Invalid date:202304');
  });

  it('rejects a first task with no start', () => {
    expect(fails(ymd().addTask('a', '1d'))!.slice(0, 2)).toEqual(['noStart', 0]);
  });

  it('rejects more than three fields', () => {
    expect(fails(ymd().addTask('a', 'a,b,2020-01-01,1d'))!.slice(0, 2)).toEqual([
      'tooManyFields',
      0,
    ]);
  });

  it('rejects excludes that leave no day after 10,000 tries', () => {
    const all = ymd().setExcludes('weekends,monday,tuesday,wednesday,thursday,friday');
    expect(fails(all.addTask('t', 'id1,2019-02-01,7d'))).toEqual([
      'excluded',
      0,
      expect.stringContaining('after 10,000 iterations'),
    ]);
    const fridays = ymd().setExcludes('weekends,monday,tuesday,wednesday,thursday');
    expect(fails(fridays.addTask('t', 'id1,2019-02-01,7d'))).toBeUndefined();
  });

  it('rejects a timestamp past the Date range rather than drawing NaN', () => {
    expect(
      fails(new FixtureDb().setDateFormat('x').addTask('t', 't,99999999999999999,1d'))![0]
    ).toBe('invalidDate');
  });
});

describe.runIf(Intl.DateTimeFormat().resolvedOptions().timeZone === 'America/Los_Angeles')(
  'daylight saving time (America/Los_Angeles)',
  () => {
    it('adds one calendar day across a 25-hour day', () => {
      const s = run(ymd().addTask('dst', 'id1,2020-11-01,1d'));
      expect(s.tasks[0]!.end! - s.tasks[0]!.start!).toBe(25 * 3_600_000);
    });
  }
);

describe('scheduling work (D542)', () => {
  it('counts one step per day walked for excluded days, once per resolved task', () => {
    // 10 days, walked from the day after the start to the end: 10 steps; no excludes, none.
    expect(run(ymd().setExcludes('1999-01-01').addTask('a', 'a,2020-01-01,10d')).steps).toBe(10);
    expect(run(ymd().addTask('a', 'a,2020-01-01,10d')).steps).toBe(0);
    // A forward reference resolves on wave 2: b is walked once on pass 1, a once on wave 2.
    const two = ymd()
      .setExcludes('1999-01-01')
      .addTask('a', 'a,after b,5d')
      .addTask('b', 'b,2020-01-01,5d');
    expect(run(two).steps).toBe(5 + 5);
  });

  it('counts a day once per 10 characters of a longer dateFormat', () => {
    const long = new FixtureDb()
      .setDateFormat('YYYY-MM-DD HH:mm:ss')
      .setExcludes('1999-01-01')
      .addTask('a', 'a,2020-01-01 00:00:00,10d');
    expect(run(long).steps).toBe(20);
  });

  it('stops at the limit with a LimitError naming gantt scheduling', () => {
    const db = ymd().setExcludes('1999-01-01').addTask('a', 'a,2020-01-01,100d');
    let error: unknown;
    try {
      schedule(db.input(), { now: NOW, steps: new Steps(50) });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(LimitError);
    expect(error).toMatchObject({ limit: 'maxLayoutWork', max: 50, found: 51 });
    expect((error as Error).message).toMatch(/gantt chart's schedule needs more than 50 steps/);
  });
});

describe('relative dates (#2850)', () => {
  const rel = (unit: string) => new FixtureDb().setDateFormat(`relative ${unit}`);

  it('reads plain numbers as units since the start, durations and after as usual', () => {
    const s = run(
      rel('month')
        .addTask('a', 'wp1,0,36')
        .addTask('b', 'wp2,0,18')
        .addTask('c', 'wp3,after wp2,12M')
        .addTask('d', 'm1,1.5,0d')
    );
    expect(s.tasks.map(times)).toEqual([
      [d(2006, 1, 1), d(2009, 1, 1)],
      [d(2006, 1, 1), d(2007, 7, 1)],
      [d(2007, 7, 1), d(2008, 7, 1)],
      [d(2006, 2, 15), d(2006, 2, 15)],
    ]);
  });

  it('counts in days when no unit is given, and ignores now', () => {
    const s = run(new FixtureDb().setDateFormat('relative').addTask('a', 'a,2,5'), 0);
    expect(times(s.tasks[0]!)).toEqual([d(2006, 1, 3), d(2006, 1, 6)]);
  });

  it('adds one unit, not one day, for inclusiveEndDates', () => {
    const s = run(rel('weeks').enableInclusiveEndDates().addTask('a', 'a,0,2'));
    expect(times(s.tasks[0]!)).toEqual([d(2006, 1, 1), d(2006, 1, 22)]);
  });

  it('adds one to a numeric end for inclusiveEndDates, also a fractional one', () => {
    const s = run(rel('month').enableInclusiveEndDates().addTask('a', 'a,0,1.5'));
    // Offset 2.5: halfway through March, which has 31 days.
    expect(times(s.tasks[0]!)).toEqual([d(2006, 1, 1), d(2006, 3, 16, 12)]);
  });

  it('rejects a signed or other non-plain number as a start, as an invalid date', () => {
    for (const start of ['+1', '-1', '.5', '1e3']) {
      let kind: string | undefined;
      try {
        run(rel('day').addTask('a', `a,${start},2`));
      } catch (e) {
        if (e instanceof ScheduleError) kind = e.kind;
      }
      expect(kind, start).toBe('invalidDate');
    }
  });

  it('ignores excludes: a relative timeline has no weekdays or calendar dates', () => {
    const s = run(rel('day').setExcludes('weekends,2006-01-03').addTask('a', 'a,0,5'));
    expect(times(s.tasks[0]!)).toEqual([d(2006, 1, 1), d(2006, 1, 6)]);
  });

  it('rejects a number too far out to draw, as an invalid date', () => {
    let kind: string | undefined;
    try {
      run(rel('year').addTask('a', 'a,0,100000'));
    } catch (e) {
      if (e instanceof ScheduleError) kind = `${e.kind} ${e.message}`;
    }
    expect(kind).toMatch(/^invalidDate Invalid date:100000/);
  });
});
