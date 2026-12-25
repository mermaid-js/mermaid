import { beforeAll, describe, expect, it } from 'vitest';
import { createLanguageService } from './index.ts';

const service = createLanguageService();
beforeAll(() => service.preload(), 60_000);

const textOf = (code: string, id: string) => {
  const doc = service.update('file:///label.mmd', code);
  const label = doc.labelOf(id);
  if (!label) return undefined;
  return {
    text: code.slice(label.textRange.start, label.textRange.end),
    raw: code.slice(label.range.start, label.range.end),
    nodeId: label.nodeId,
  };
};

describe('DocumentSnapshot.labelOf (D887)', () => {
  it('selects flowchart node, edge, subgraph, embed, empty quoted, and shape-data labels', () => {
    const flow = [
      'flowchart TD',
      '  A[Christmas] -->|Get money| B(Go shopping)',
      '  B --> C{"Let me think"}',
      '  C -- Two --> E[fa:fa-car Car]',
      '  F["`**Bold** text`"]',
      '  G@{ label: "" }',
      '  H@{ shape: rect, label: "Shape Data" }',
      '  subgraph S[My Group]',
      '    D',
      '  end',
      '  mermaid login["Login"] {',
      '    sequenceDiagram',
      '      A->>B: hi',
      '  }',
    ].join('\n');
    expect(textOf(flow, 'n:A')).toEqual({ text: 'Christmas', raw: 'Christmas', nodeId: 'n:A' });
    expect(textOf(flow, 'e:A>B')).toEqual({
      text: 'Get money',
      raw: 'Get money',
      nodeId: 'e:A>B',
    });
    expect(textOf(flow, 'n:C')).toEqual({
      text: 'Let me think',
      raw: '"Let me think"',
      nodeId: 'n:C',
    });
    expect(textOf(flow, 'e:C>E')).toEqual({ text: 'Two', raw: 'Two', nodeId: 'e:C>E' });
    expect(textOf(flow, 'n:F')).toEqual({
      text: '**Bold** text',
      raw: '"`**Bold** text`"',
      nodeId: 'n:F',
    });
    expect(textOf(flow, 'n:G')).toEqual({ text: '', raw: '""', nodeId: 'n:G' });
    expect(textOf(flow, 'n:H')).toEqual({
      text: 'Shape Data',
      raw: '"Shape Data"',
      nodeId: 'n:H',
    });
    expect(textOf(flow, 's:S')).toEqual({ text: 'My Group', raw: 'My Group', nodeId: 's:S' });
    expect(textOf(flow, 'n:login')).toEqual({
      text: 'Login',
      raw: '"Login"',
      nodeId: 'n:login',
    });
    expect(textOf(flow, 'n:D')).toBeUndefined();
    expect(textOf(flow, 'e:B>C')).toBeUndefined();
  });

  it('resolves repeated flowchart node mentions to the last winning label', () => {
    const flow = 'flowchart TD\n  A --> B\n  B[First] --> C\n  B["Second"] --> D\n  B --> E';
    expect(textOf(flow, 'n:B')).toEqual({
      text: 'Second',
      raw: '"Second"',
      nodeId: 'n:B@3',
    });
  });

  it('selects mindmap shaped, quoted, markdown, and bare node labels', () => {
    const mindmap =
      'mindmap\n  root((Holidays))\n    A[Plan trip]\n      B["`**Book**`"]\n      Book flights';
    expect(textOf(mindmap, 'n:root')).toEqual({
      text: 'Holidays',
      raw: 'Holidays',
      nodeId: 'n:root',
    });
    expect(textOf(mindmap, 'n:A')).toEqual({ text: 'Plan trip', raw: 'Plan trip', nodeId: 'n:A' });
    expect(textOf(mindmap, 'n:B')).toEqual({
      text: '**Book**',
      raw: '"`**Book**`"',
      nodeId: 'n:B',
    });
    expect(textOf(mindmap, 'n:Book flights')).toEqual({
      text: 'Book flights',
      raw: 'Book flights',
      nodeId: 'n:Book flights',
    });
  });

  it('selects kanban column, card, shape-data, and merged column labels', () => {
    const kanban = [
      'kanban',
      '  todo[To Do]',
      '    t1[Write plan]',
      '    Bare task',
      '    t2@{ label: "From data" }',
      '  todo[Backlog]',
    ].join('\n');
    expect(textOf(kanban, 'n:todo')).toEqual({
      text: 'Backlog',
      raw: 'Backlog',
      nodeId: 'n:todo@2',
    });
    expect(textOf(kanban, 'n:t1')).toEqual({
      text: 'Write plan',
      raw: 'Write plan',
      nodeId: 'n:t1',
    });
    expect(textOf(kanban, 'n:Bare task')).toEqual({
      text: 'Bare task',
      raw: 'Bare task',
      nodeId: 'n:Bare task',
    });
    expect(textOf(kanban, 'n:t2')).toEqual({
      text: 'From data',
      raw: '"From data"',
      nodeId: 'n:t2',
    });
  });
});
