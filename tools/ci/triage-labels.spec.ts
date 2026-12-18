import { describe, it, expect } from 'vitest';
import { detectLabels, diagramPackages, findMismatches, loadConfig } from './triage-labels.ts';

const config = loadConfig();
const fence = (code: string) => '```mermaid\n' + code + '\n```';

describe('triage labels (D886)', () => {
  it('has an entry for every diagram package, and a package for every entry', () => {
    expect(findMismatches(config, diagramPackages())).toEqual({ unlabelled: [], stale: [] });
  });

  it('reports packages without an entry and entries without a package', () => {
    const { unlabelled, stale } = findMismatches(config, ['flowchart', 'brandNew']);
    expect(unlabelled).toEqual(['brandNew']);
    expect(stale).toContain('sequence');
    // Swimlane is flowchart's, so it is not stale while flowchart is there.
    expect(stale).not.toContain('swimlane');
    expect(stale).not.toContain('flowchart');
  });

  it.each([
    ['flowchart LR\n  A --> B', 'Graph: Flow'],
    ['graph TD\n  A --> B', 'Graph: Flow'],
    ['flowchart-elk LR\n  A --> B', 'Graph: Flow'],
    ['gitGraph\n  commit', 'Graph: Git'],
    ['stateDiagram-v2\n  [*] --> A', 'Graph: State'],
    ['block-beta\n  a b', 'Graph: Block'],
    ['swimlane-beta LR\n  A --> B', 'Graph: Swimlane'],
    ['yaml-beta\n  a: 1', 'Graph: JSON'],
    ['treeView-beta\n  root', 'Graph: TreeView'],
    ['railroad-ebnf-beta\n  a = b ;', 'Graph: Railroad'],
    ['orgchart\n  CEO', 'Graph: Org Chart'],
    ['orgchart-beta\n  CEO', 'Graph: Org Chart'],
  ])('detects %j as %s', (code, label) => {
    expect(detectLabels(config, fence(code))).toEqual([label]);
  });

  it('skips front matter, directives and comments', () => {
    const code =
      '---\ntitle: x\n---\n%%{init: {"theme": "classic-dark"}}%%\n%% note\nsequenceDiagram\n  A->>B: hi';
    expect(detectLabels(config, fence(code))).toEqual(['Graph: Sequence']);
  });

  it('collects every diagram type in the issue and ignores other code', () => {
    const body = `${fence('pie\n  "a": 1')}\n${fence('gantt\n  title x')}\n${fence('const graph = 1;')}`;
    expect(detectLabels(config, body)).toEqual(['Graph: Pie', 'Graph: Gantt']);
  });

  it('handles Windows line endings', () => {
    const code = '---\r\ntitle: x\r\n---\r\nsequenceDiagram\r\n  A->>B: hi';
    expect(detectLabels(config, '```mermaid\r\n' + code + '\r\n```')).toEqual(['Graph: Sequence']);
  });

  it('accepts untagged fences and skips fences in another language', () => {
    expect(detectLabels(config, '```\ngantt\n  title x\n```')).toEqual(['Graph: Gantt']);
    expect(detectLabels(config, '```yaml\nblock: x\n```')).toEqual([]);
  });

  it('reads the diagram source an issue form submits in a text fence', () => {
    const body = '### Diagram source\n\n```text\nflowchart LR\n  A --> B\n```\n\n### Expected\n\nx';
    expect(detectLabels(config, body)).toEqual(['Graph: Flow']);
  });

  it('returns nothing without a recognised diagram', () => {
    expect(detectLabels(config, 'The graph looks wrong.')).toEqual([]);
    expect(detectLabels(config, null)).toEqual([]);
  });
});
