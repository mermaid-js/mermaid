import { describe, expect, it } from 'vitest';
import { createMermaid } from './index.ts';

describe('empty comments before a diagram (#8946)', () => {
  it.each([
    ['timeline', 'timeline\n  title Test\n  2026-11-20 : Test1'],
    ['flowchart', 'flowchart LR\n  A --> B'],
    ['sequence', 'sequenceDiagram\n  Alice->>Bob: Hello'],
    ['class', 'classDiagram\n  A <|-- B'],
    ['ER', 'erDiagram\n  CUSTOMER ||--o{ ORDER : places'],
    ['pie', 'pie\n  "A" : 1'],
    ['gantt', 'gantt\n  dateFormat YYYY-MM-DD\n  One :a1, 2024-01-02, 4d'],
    ['journey', 'journey\n  title Travel\n  section A\n    Task: 5: Person'],
    ['requirement', 'requirementDiagram\n  requirement a {\n    id: 1\n  }'],
    ['sankey', 'sankey-beta\nA,B,1'],
    ['block', 'block-beta\n  columns 2\n  A B'],
    ['C4', 'C4Context\nPerson(a, "A")'],
    ['ishikawa', 'ishikawa-beta Problem\n  Cause'],
  ])('draws %s identically with or without a bare comment', async (_type, src) => {
    const plain = createMermaid();
    plain.initialize({ deterministic: true });
    const comment = createMermaid();
    comment.initialize({ deterministic: true });
    expect(await comment.render('x', '%%\n' + src)).toEqual(await plain.render('x', src));
  });

  it('keeps directive configuration and front matter when a bare comment precedes the header', async () => {
    const prefix = '---\ntitle: Test\n---\n%%{init: {"theme": "dark"}}%%\n';
    const diagram = 'timeline\n  2026-11-20 : Test1';
    const plain = createMermaid();
    plain.initialize({ deterministic: true });
    const comment = createMermaid();
    comment.initialize({ deterministic: true });
    expect(await comment.render('x', prefix + '%%\n' + diagram)).toEqual(
      await plain.render('x', prefix + diagram)
    );
  });
});
