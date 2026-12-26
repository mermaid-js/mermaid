import { describe, expect, it } from 'vitest';
import type { Label, LabelsFile } from './labels.ts';
import { planSync, renderReport } from './sync.ts';

const want = (name: string, description = `${name}. Owner: o.`): Label => ({
  name,
  family: name.split(':')[0]!,
  value: name.split(': ')[1]!,
  colour: 'b7eeff',
  about: name,
  owner: 'o',
  description,
  paths: [],
  kind: 'listed',
});
const file: LabelsFile = {
  families: {},
  kept: { 'Sponsored by MermaidChart': { colour: 'ff3670' } },
  renamed: { 'Graph: Flow': 'diagram: flowchart' },
};

describe('the label sync plan (D954)', () => {
  const plan = planSync(
    file,
    [want('diagram: flowchart'), want('diagram: pie'), want('area: docs'), want('needs: info')],
    [
      { name: 'Graph: Flow', color: 'b7eeff', description: null },
      { name: 'Diagram: Pie', color: 'B7EEFF', description: 'diagram: pie. Owner: o.' },
      { name: 'area: docs', color: 'ededed', description: 'old' },
      { name: 'Sponsored by MermaidChart', color: 'ff3670', description: '' },
      { name: 'Status: Approved', color: '0e8a22', description: null },
    ]
  );

  it('renames, creates, updates and deletes, and keeps the kept labels', () => {
    expect(plan.rename).toEqual([
      { name: 'diagram: flowchart', from: 'Graph: Flow', details: ['description'] },
    ]);
    expect(plan.create).toEqual([{ name: 'needs: info' }]);
    expect(plan.update).toEqual([
      { name: 'area: docs', details: ['colour ededed → b7eeff', 'description'] },
    ]);
    expect(plan.remove).toEqual([{ name: 'Status: Approved' }]);
    expect(plan.kept).toEqual(['Sponsored by MermaidChart']);
    expect(plan.collide).toEqual([]);
    // GitHub compares label names without case.
    expect(plan.unchanged).toBe(1);
  });

  it('reports a rename whose target exists already, instead of deleting the old label', () => {
    const both = planSync(
      file,
      [want('diagram: flowchart')],
      [
        { name: 'Graph: Flow', color: 'b7eeff', description: null },
        {
          name: 'diagram: flowchart',
          color: 'b7eeff',
          description: 'diagram: flowchart. Owner: o.',
        },
      ]
    );
    expect(both.collide).toEqual([
      {
        name: 'diagram: flowchart',
        from: 'Graph: Flow',
        details: ["both exist: move the old label's issues to the new one by hand, then delete it"],
      },
    ]);
    expect(both.remove).toEqual([]);
    expect(both.unchanged).toBe(1);
    expect(renderReport(both, 'o/r')).toContain(
      '### Rename blocked: the new label exists already (1)'
    );
  });

  it('reports the plan and says it changed nothing', () => {
    const report = renderReport(plan, 'o/r');
    expect(report).toContain('report only');
    expect(report).toContain('This run changed nothing.');
    expect(report).toContain('- `Graph: Flow` → `diagram: flowchart` (description)');
    expect(report).toContain('### Would delete (1)');
  });
});
