/**
 * #764, D643: v12's deprecated `getRegisteredDiagramsMetadata()` lists the detectors in v12's
 * order, `error` and `---` first. v13 lists the same ids in the same order, plus the types only
 * v13 has, in their detection slots.
 */
import { createMermaid } from 'mermaid';
import { describe, expect, it } from 'vitest';

/**
 * The ids of mermaid 12.2.0's `getRegisteredDiagramsMetadata()`, in its order: a bounded value,
 * written here as a literal (D863, #1618).
 */
const V12_IDS = [
  'error',
  '---',
  'flowchart-elk',
  'mindmap',
  'architecture',
  'agentflow',
  'c4',
  'kanban',
  'classDiagram',
  'er',
  'gantt',
  'info',
  'pie',
  'requirement',
  'sequence',
  'swimlane',
  'flowchart-v2',
  'timeline',
  'gitGraph',
  'stateDiagram',
  'journey',
  'quadrantChart',
  'sankey',
  'packet',
  'xychart',
  'block',
  'eventmodeling',
  'treeView',
  'radar',
  'ishikawa',
  'treemap',
  'railroad',
  'railroadEbnf',
  'railroadAbnf',
  'railroadPeg',
  'venn',
  'wardley',
  'cynefin',
  'usecase',
];

/** First-party types v12 12.2.0 does not have. */
const V13_ONLY = ['c4beta', 'json', 'yaml', 'zenuml', 'orgchart'];

describe('getRegisteredDiagramsMetadata against mermaid@12 (#764, D643)', () => {
  it("lists v12's detector ids in v12's order", () => {
    const want = V12_IDS;
    const got = createMermaid()
      .getRegisteredDiagramsMetadata()
      .map((d) => d.id);
    expect(got.filter((id) => !V13_ONLY.includes(id))).toEqual(want);
    expect(got.filter((id) => !want.includes(id))).toEqual(V13_ONLY);
  });
});
