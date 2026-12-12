import type { TeamMember } from './teamMembers.js';

export const activityYears = 2;
const pacificDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function splitTeam(roster: TeamMember[], now: Date, history: string) {
  const today = pacificDate.format(now);
  const cutoff = new Date(today);
  const month = cutoff.getUTCMonth();
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - activityYears);
  // On Feb 29 the anniversary in a non-leap year is Feb 28.
  if (cutoff.getUTCMonth() !== month) {
    cutoff.setUTCDate(0);
  }
  const since = cutoff.toISOString().slice(0, 10);
  const active = new Set<string>();
  for (const line of history.split('\n')) {
    const [timestamp, author, email, parents, subject] = line.split('\t');
    if (
      !timestamp ||
      !author ||
      (parents?.includes(' ') && !subject?.startsWith('Merge pull request #'))
    ) {
      continue;
    }
    const day = pacificDate.format(Number(timestamp) * 1000);
    if (day >= since && day <= today) {
      // GitHub's noreply address identifies the account even for short or changed names.
      const login = email?.match(/^(?:\d+\+)?([^@]+)@users\.noreply\.github\.com$/i)?.[1];
      active.add((login ?? author).toLowerCase());
    }
  }

  const coreTeam: TeamMember[] = [];
  const emeritusTeam: TeamMember[] = [];
  for (const member of roster) {
    // Mermaid's creator always leads the core team, regardless of recent activity.
    if (member.github.toLowerCase() === 'knsv') {
      coreTeam.unshift(member);
      continue;
    }
    const current =
      (member.lastActive >= since && member.lastActive <= today) ||
      active.has(member.github.toLowerCase()) ||
      active.has(member.name.toLowerCase());
    (current ? coreTeam : emeritusTeam).push(member);
  }
  return { coreTeam, emeritusTeam };
}
