/**
 * The label workflows write nothing until the repository variable LABELS_LIVE is true (D954).
 * A job that may write issues or pull requests, or that runs limit-cli or needs-cli, carries the
 * guard at job level, or each of its steps that does more than check out or set up Node does.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { ROOT } from './labels.ts';

interface Step {
  name?: string;
  if?: string;
  uses?: string;
  run?: string;
}
interface Job {
  if?: string;
  permissions?: string | Record<string, string>;
  steps?: Step[];
}
interface Workflow {
  permissions?: string | Record<string, string>;
  jobs: Record<string, Job>;
}

/** The one step that wrote before D954 and keeps running without the guard. */
const ALLOWED = 'Add "Sponsored by MermaidChart" label';
const SETUP = /^actions\/(checkout|setup-node)@/;

/** `condition` with every bracketed group and quoted string taken out: its top level. */
function topLevel(condition: string): string {
  let text = condition.replaceAll(/'[^']*'/g, "''");
  for (let before = ''; before !== text; ) {
    before = text;
    text = text.replaceAll(/\([^()]*\)/g, '_');
  }
  return text;
}

/** Starts with the guard, and no top-level `||` gets around it. */
const guarded = (condition: unknown): boolean =>
  typeof condition === 'string' &&
  /^\s*vars\.LABELS_LIVE == 'true'(\s*&&|\s*$)/.test(condition) &&
  !topLevel(condition).includes('||');

const writes = (permissions: Workflow['permissions']): boolean =>
  permissions === 'write-all' ||
  (typeof permissions === 'object' &&
    (permissions.issues === 'write' || permissions['pull-requests'] === 'write'));

const runsCli = (step: Step): boolean => /\b(limit|needs)-cli\.ts\b/.test(step.run ?? '');

/** The steps of `workflow` that could write labels without the LABELS_LIVE guard. */
function unguarded(workflow: Workflow): string[] {
  return Object.entries(workflow.jobs).flatMap(([id, job]) => {
    if (guarded(job.if)) return [];
    const writer = writes(job.permissions ?? workflow.permissions);
    return (job.steps ?? [])
      .filter((step) => runsCli(step) || (writer && !SETUP.test(step.uses ?? '')))
      .filter((step) => !guarded(step.if) && step.name !== ALLOWED)
      .map((step) => `${id}: ${step.name ?? step.uses ?? step.run ?? '?'}`);
  });
}

const read = (file: string): Workflow =>
  parse(readFileSync(join(ROOT, '.github/workflows', file), 'utf8')) as Workflow;

const files = readdirSync(join(ROOT, '.github/workflows')).filter((file) =>
  /^(labels-.*|pr-labeler)\.yml$/.test(file)
);

describe('the label workflows wait for LABELS_LIVE (D954)', () => {
  it('reads the workflows it guards', () => {
    expect(files).toEqual(
      expect.arrayContaining(['labels-limit.yml', 'labels-needs.yml', 'pr-labeler.yml'])
    );
  });

  it.each(files)('%s writes nothing without the guard', (file) => {
    expect(unguarded(read(file))).toEqual([]);
  });

  it('catches a writing job or a CLI step without the guard', () => {
    const job = (extra: Partial<Job>): Workflow => ({
      jobs: {
        j: { steps: [{ uses: 'actions/checkout@x' }, { name: 'go', run: 'gh x' }], ...extra },
      },
    });
    expect(unguarded(job({ permissions: { issues: 'write' } }))).toEqual(['j: go']);
    expect(unguarded(job({ permissions: { issues: 'read' } }))).toEqual([]);
    expect(unguarded(job({ permissions: 'write-all', if: "vars.LABELS_LIVE == 'true'" }))).toEqual(
      []
    );
    // A guard that an `||` can get around is no guard.
    const weak = job({
      permissions: { issues: 'write' },
      if: "vars.LABELS_LIVE == 'true' || true",
    });
    expect(unguarded(weak)).toEqual(['j: go']);
    const grouped = job({
      permissions: { issues: 'write' },
      if: "vars.LABELS_LIVE == 'true' && (a == 'x' || b)",
    });
    expect(unguarded(grouped)).toEqual([]);
    const cli: Workflow = { jobs: { j: { steps: [{ name: 'c', run: 'node needs-cli.ts' }] } } };
    expect(unguarded(cli)).toEqual(['j: c']);
  });
});
