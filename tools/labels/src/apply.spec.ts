import { describe, expect, it } from 'vitest';
import { applyCalls, renderApply, sendInOrder, type LabelCall } from './apply.ts';
import type { Label, LabelsFile } from './labels.ts';
import { planSync, type RepoLabel } from './sync.ts';

const want = (name: string): Label => ({
  name,
  family: name.split(':')[0]!,
  value: name.split(': ')[1]!,
  colour: 'b7eeff',
  about: name,
  owner: 'o',
  description: `${name}. Owner: o.`,
  paths: [],
  kind: 'listed',
});
const wanted = ['diagram: flowchart', 'diagram: pie', 'area: docs', 'needs: info'].map(want);
const file: LabelsFile = {
  families: {},
  kept: { 'Sponsored by MermaidChart': { colour: 'ff3670' } },
  renamed: {
    'Graph: Flow': 'diagram: flowchart',
    'Graph: Pie': 'diagram: pie',
    'Area: Documentation': 'area: docs',
  },
};
const start: RepoLabel[] = [
  { name: 'Graph: Flow', color: 'ededed', description: null },
  { name: 'Graph: Pie', color: 'ededed', description: null },
  // Both exist: the rename is blocked.
  { name: 'Area: Documentation', color: 'ededed', description: null },
  { name: 'area: docs', color: 'c2e0c6', description: 'area: docs. Owner: o.' },
  { name: 'Type: Bug / Error', color: 'ff0000', description: null },
  { name: 'Sponsored by MermaidChart', color: 'ff3670', description: '' },
];
const calls = (repo: readonly RepoLabel[]) =>
  applyCalls(planSync(file, wanted, repo), wanted, 'o/r');

/** What GitHub's labels would be after `sent`: a test double of the labels API. */
function github(repo: readonly RepoLabel[], sent: readonly LabelCall[]): RepoLabel[] {
  let labels = [...repo];
  for (const call of sent) {
    const label = { color: call.body.color!, description: call.body.description! };
    if (call.method === 'POST') labels.push({ name: call.body.name!, ...label });
    else {
      const from = decodeURIComponent(call.path.split('/labels/')[1]!);
      labels = labels.map((l) => (l.name === from ? { name: call.body.new_name!, ...label } : l));
    }
  }
  return labels;
}

describe('applying migration step 2 (D954)', () => {
  it('renames first, then creates, with name, colour and description', () => {
    expect(calls(start).map((c) => c.about)).toEqual([
      'rename "Graph: Flow" → "diagram: flowchart"',
      'rename "Graph: Pie" → "diagram: pie"',
      'create "needs: info"',
    ]);
    expect(calls(start)[0]).toEqual({
      method: 'PATCH',
      path: 'repos/o/r/labels/Graph%3A%20Flow',
      body: {
        new_name: 'diagram: flowchart',
        color: 'b7eeff',
        description: 'diagram: flowchart. Owner: o.',
      },
      about: 'rename "Graph: Flow" → "diagram: flowchart"',
    });
  });

  it('never deletes, never updates, and leaves a blocked rename alone', () => {
    const all = calls(start);
    expect([...new Set(all.map((c) => c.method))]).toEqual(['PATCH', 'POST']);
    const touched = all.map((c) => c.path);
    expect(touched).not.toContain('repos/o/r/labels/Area%3A%20Documentation');
    expect(touched).not.toContain('repos/o/r/labels/Type%3A%20Bug%20%2F%20Error');
    expect(touched).not.toContain('repos/o/r/labels/area%3A%20docs');
    // Every label that was there is still there, under its old or its new name.
    const after = github(start, all).map((l) => l.name);
    expect(after).toHaveLength(start.length + 1);
  });

  it('stops at the first failure and says what it did', () => {
    const all = calls(start);
    const result = sendInOrder(all, (call) => {
      if (call.about.includes('Pie')) throw new Error('HTTP 502');
    });
    expect(result.done).toEqual([all[0]]);
    expect(result.failed).toEqual({ call: all[1], error: 'HTTP 502' });
    expect(renderApply(result, all.length)).toContain(
      'FAILED: rename "Graph: Pie" → "diagram: pie": HTTP 502'
    );
  });

  it('is safe to run again after a partial apply: it sends only what is left', () => {
    const all = calls(start);
    const partway = github(start, all.slice(0, 1));
    expect(calls(partway)).toEqual(all.slice(1));
    const done = github(start, all);
    expect(calls(done)).toEqual([]);
    const plan = planSync(file, wanted, done);
    expect([plan.rename.length, plan.create.length]).toEqual([0, 0]);
    expect(plan.collide.map((c) => c.from)).toEqual(['Area: Documentation']);
  });
});
