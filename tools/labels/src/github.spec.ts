import { describe, expect, it } from 'vitest';
import { addLabels, definedLabels, isNotFound, undefinedLabels } from './github.ts';

describe('label writes (D954)', () => {
  it('know every label of the file', () => {
    expect(definedLabels()).toContain('needs: triage');
    expect(definedLabels()).toContain('diagram: several');
    expect(definedLabels()).toContain('Sponsored by MermaidChart');
  });

  it('finds the labels the file does not define, without case', () => {
    expect(undefinedLabels(['Needs: Triage', 'Graph: Flow'], ['needs: triage'])).toEqual([
      'Graph: Flow',
    ]);
  });

  it('refuse to add a label the file does not define, before calling GitHub', () => {
    expect(() => addLabels(7, ['needs: triage', 'diagram: flowchart '])).toThrow(
      'Refusing to add "diagram: flowchart " to #7: not in .github/labels.yml'
    );
  });

  it('treat a 404 as already removed, and nothing else', () => {
    const failed = (stderr: string) => Object.assign(new Error('Command failed'), { stderr });
    expect(isNotFound(failed('gh: Label does not exist (HTTP 404)'))).toBe(true);
    expect(isNotFound(failed('gh: Resource not accessible by integration (HTTP 403)'))).toBe(false);
    expect(isNotFound(null)).toBe(false);
  });
});
