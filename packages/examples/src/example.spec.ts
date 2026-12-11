import { describe, expect, it } from 'vitest';
import mermaid from 'mermaid';
import { diagramData } from './index.ts';

describe('examples', () => {
  it('should have examples for each diagram', () => {
    const skippedDiagrams = new Set([
      // These diagrams have no examples
      'error',
      'info',
      '---',
      // These diagrams have v2 versions, with examples
      'class',
      'graph',
      'flowchart-elk',
      'flowchart',
      'state',
      'swimlane', // reuses flowchart parser/db/renderer; examples covered by flowchart
      // Beta, and deliberately not announced: no entry in the examples registry
      // and no sidebar link until the syntax is declared stable.
      'agentflow',
      // v13 diagram types without entries in @mermaid-js/examples yet
      'c4beta',
      'zenuml',
    ]);
    const diagrams = mermaid
      .getRegisteredDiagramsMetadata()
      .filter((d) => !skippedDiagrams.has(d.id));
    expect(diagrams.length).toBeGreaterThan(0);
    for (const diagram of diagrams) {
      const data = diagramData.find((d) => d.id === diagram.id);
      expect(data, `Example for ${diagram.id} is not defined`).toBeDefined();
      expect(data!.examples.length).toBeGreaterThan(0);
      expect(data!.examples.filter((e) => e.isDefault).length).toBe(1);
    }
  });

  const usecaseExamples = diagramData.find(({ id }) => id === 'usecase')!.examples;

  for (const [index, example] of usecaseExamples.entries()) {
    it(`should parse and render the use-case registry example "${example.title}"`, async () => {
      const diagramId = `usecase-example-${index}`;
      await expect(mermaid.parse(example.code)).resolves.toBeTruthy();

      const { svg } = await mermaid.render(diagramId, example.code);
      expect(svg).toContain('<svg');
    });
  }

  describe('should have valid examples', () => {
    for (const diagram of diagramData) {
      for (const example of diagram.examples) {
        it(`${diagram.name}: ${example.title}`, async () => {
          await expect(
            mermaid.parse(example.code),
            `Example "${example.title}" of ${diagram.id} does not parse`
          ).resolves.toBeTruthy();
        });
      }
    }
  });
});
