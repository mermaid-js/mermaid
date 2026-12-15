/**
 * What `perf` counts on this machine, for a run whose instruction counts come out flat (the same
 * count for one pass and for many; #1480). Logged only, never gated: it is the evidence for
 * whether the runner's counters work, and which events and modes do.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const LOOP = 'let s = 0; for (let i = 0; i < 5e7; i++) s += i; if (s < 0) console.log(s);';

const tail = (text: string): string => text.trim().split('\n').slice(-3).join(' | ');

function attempt(perf: string, args: readonly string[]): string {
  const r = spawnSync(perf, args, { encoding: 'utf8' });
  return `status ${String(r.status)}: ${tail(r.stderr || r.stdout || '')}`;
}

/** Runs a few `perf stat` variants on a busy loop and returns one line for each. */
export function probePerf(perf: string): string[] {
  const node = process.execPath;
  const read = (path: string): string => {
    try {
      return readFileSync(path, 'utf8').trim();
    } catch (error) {
      return `unreadable (${(error as Error).message})`;
    }
  };
  const stat = (events: string, ...cmd: string[]): string[] => [
    'stat',
    '-x,',
    '-e',
    events,
    '--',
    ...cmd,
  ];
  return [
    `perf --version: ${attempt(perf, ['--version'])}`,
    `perf_event_paranoid: ${read('/proc/sys/kernel/perf_event_paranoid')}`,
    `instructions:u, node loop: ${attempt(perf, stat('instructions:u', node, '-e', LOOP))}`,
    `instructions:u, node --single-threaded loop: ${attempt(perf, stat('instructions:u', node, '--single-threaded', '-e', LOOP))}`,
    `instructions (user+kernel), node loop: ${attempt(perf, stat('instructions', node, '-e', LOOP))}`,
    `cycles:u, node loop: ${attempt(perf, stat('cycles:u', node, '-e', LOOP))}`,
    `task-clock, node loop: ${attempt(perf, stat('task-clock', node, '-e', LOOP))}`,
    `instructions:u, sh -c node loop: ${attempt(perf, stat('instructions:u', '/bin/sh', '-c', `"${node}" -e '${LOOP}'`))}`,
    `instructions:u, /bin/true: ${attempt(perf, stat('instructions:u', '/bin/true'))}`,
  ];
}
