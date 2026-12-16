import { describe, expect, it } from 'vitest';
import { splitTeam } from './teamActivity.js';

const member = { github: 'example', name: 'Example Name', lastActive: '2024-12-10' };
const now = new Date('2026-12-12T05:00:00Z'); // Dec 11 in California

describe('homepage team activity', () => {
  it.each(['2024-12-10', '2026-12-11'])(
    'keeps the creator first even when listed last with activity on %s',
    (lastActive) => {
      const current = { ...member, github: 'current', lastActive: '2026-12-11' };
      const creator = { github: 'knsv', name: 'Knut Sveidqvist', lastActive };
      expect(splitTeam([current, member, creator], now, '')).toEqual({
        coreTeam: [creator, current],
        emeritusTeam: [member],
      });
    }
  );

  it('orders each team by all-time commit rank while keeping the creator first', () => {
    const creator = { ...member, github: 'knsv' };
    const recent = { ...member, github: 'recent', lastActive: '2026-10-21' };
    const active = { ...recent, github: 'active' };
    const former = { ...member, github: 'Former' };
    const roster = [recent, member, creator, active, former];
    const ranked = ['former', 'active', 'unlisted', 'recent', 'example', 'knsv'];

    expect(splitTeam(roster, now, '', ranked)).toEqual({
      coreTeam: [creator, active, recent],
      emeritusTeam: [former, member],
    });
    expect(roster).toEqual([recent, member, creator, active, former]);
  });

  it('keeps members missing from GitHub at the end in roster order', () => {
    const other = { ...member, github: 'other' };
    const ranked = { ...member, github: 'ranked' };
    expect(splitTeam([member, other, ranked], now, '', ['ranked']).emeritusTeam).toEqual([
      ranked,
      member,
      other,
    ]);
  });

  it('includes the two-year anniversary and excludes the preceding day without Git history', () => {
    const other = { ...member, github: 'other', lastActive: '2024-12-11' };
    expect(splitTeam([member, other], now, '')).toEqual({
      coreTeam: [other],
      emeritusTeam: [member],
    });
  });

  it('uses the last day of February for a leap day anniversary', () => {
    const leapDay = new Date('2028-02-29T20:00:00Z');
    const other = { ...member, lastActive: '2026-02-28' };
    expect(splitTeam([other], leapDay, '').coreTeam).toEqual([other]);
  });

  it('prefers GitHub handles over ambiguous author names', () => {
    const history = (name: string, login: string) =>
      [now.getTime() / 1000, name, `123+${login}@users.noreply.github.com`, 'a', 'Change'].join(
        '\t'
      );
    expect(splitTeam([member], now, history('Alias', 'example')).coreTeam).toEqual([member]);
    expect(splitTeam([member], now, history('Example Name', 'other')).coreTeam).toEqual([]);
  });

  it.each([
    ['2024-12-11T07:59:59Z', 'Example Name', 'a', 'Change', false],
    ['2024-12-11T08:00:00Z', 'Example Name', 'a', 'Change', true],
    ['2026-11-01T08:00:00Z', 'EXAMPLE', 'a b', 'Merge pull request #42 from owner/topic', true],
    ['2026-11-01T08:00:00Z', 'example', 'a b', 'Merge branch develop', false],
    ['2026-11-01T08:00:00Z', 'someone', 'a', 'Change', false],
  ] as const)('checks %s by %s (%s, %s)', (date, author, parents, subject, expected) => {
    const log = [Date.parse(date) / 1000, author, '', parents, subject].join('\t');
    expect(splitTeam([member], now, log).coreTeam.length).toBe(expected ? 1 : 0);
  });
});
