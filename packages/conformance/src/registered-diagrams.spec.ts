/**
 * #764, D643: the deprecated `getRegisteredDiagramsMetadata()` lists the detectors in detection
 * order, `error` and `---` first. The list is 13.0's (D658): v12's ids in v12's order, with the
 * types only v13 has (`c4beta`, `json`, `yaml`, `zenuml`) in their detection slots.
 */
import { createMermaid } from 'mermaid';
import { describe, expect, it } from 'vitest';

/** The ids, in detection order. */
const IDS = [
  'error',
  '---',
  'flowchart-elk',
  'mindmap',
  'architecture',
  'agentflow',
  'c4beta',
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
  'json',
  'yaml',
  'zenuml',
];

describe('getRegisteredDiagramsMetadata (#764, D643)', () => {
  it('lists the detector ids in detection order', () => {
    const got = createMermaid()
      .getRegisteredDiagramsMetadata()
      .map((d) => d.id);
    expect(got).toEqual(IDS);
  });
});
