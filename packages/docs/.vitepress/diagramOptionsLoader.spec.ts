import { describe, expect, it } from 'vitest';
import { loadDiagramOptions } from './diagramOptionsLoader.js';

describe('loadDiagramOptions', () => {
  it('derives diagram packages, exports, and ASCII support from workspace manifests', () => {
    const options = loadDiagramOptions();
    expect(options.length).toBeGreaterThanOrEqual(34);

    const byId = new Map(options.map((d) => [d.id, d]));
    expect(byId.get('flowchart')).toEqual({
      id: 'flowchart',
      pkg: '@mermaid-js/diagram-flowchart',
      exportName: 'flowchart',
      label: 'Flowchart & Swimlane',
      supportsAscii: true,
    });
    expect(byId.get('class')).toEqual({
      id: 'class',
      pkg: '@mermaid-js/diagram-class',
      exportName: 'classDiagram',
      label: 'Class',
      supportsAscii: false,
    });
    expect(byId.get('quadrantChart')).toEqual({
      id: 'quadrantChart',
      pkg: '@mermaid-js/diagram-quadrant',
      exportName: 'quadrant',
      label: 'Quadrant',
      supportsAscii: false,
    });
  });
});
