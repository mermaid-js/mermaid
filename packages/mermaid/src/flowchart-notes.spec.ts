import { describe, expect, it } from 'vitest';
import { createMermaid } from './index.ts';

// Notes beside flowchart nodes (D966) through the public API.

const draw = async (...lines: string[]) =>
  (await createMermaid().render('notes', lines.join('\n'))).svg;

interface Box {
  x: number;
  y: number;
  right: number;
  bottom: number;
}

function box(svg: string, ast: string): Box {
  const m = new RegExp(
    `data-ast="${ast}" transform="translate\\(([^,]+),([^)]+)\\)"><rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"`
  ).exec(svg);
  const [cx, cy, dx, dy, w, h] = m!.slice(1).map(Number) as [number, ...number[]];
  const x = cx + dx!;
  const y = cy! + dy!;
  return { x, y, right: x + w!, bottom: y + h! };
}

const LIES: Record<string, (note: Box, node: Box) => boolean> = {
  left: (note, node) => note.right < node.x && note.y < node.bottom && note.bottom > node.y,
  right: (note, node) => note.x > node.right && note.y < node.bottom && note.bottom > node.y,
  top: (note, node) => note.bottom < node.y && note.x < node.right && note.right > node.x,
  bottom: (note, node) => note.y > node.bottom && note.x < node.right && note.right > node.x,
};

describe('flowchart notes', () => {
  it.each(['TB', 'BT', 'LR', 'RL'])('lie on the side they name in a %s flowchart', async (dir) => {
    for (const [side, lies] of Object.entries(LIES)) {
      const svg = await draw(
        `flowchart ${dir}`,
        '  A --> B',
        '  A --> C',
        '  B --> D',
        '  C --> D',
        `  note ${side} of B: Important information`
      );
      expect(lies(box(svg, 'note:1'), box(svg, 'n:B')), side).toBe(true);
    }
  });

  it('are drawn in the theme’s note colours, tied to their node by a line with no head', async () => {
    const m = createMermaid();
    m.initialize({ themeVariables: { noteBkgColor: '#abcdef', noteTextColor: '#123456' } });
    const { svg } = await m.render('notes', 'flowchart TB\n  A\n  note right of A: hello');
    expect(svg).toContain('#abcdef');
    expect(svg).toContain('#123456');
    expect(svg).toMatch(/note-edge"[^>]*><path [^>]*stroke-dasharray="5"[^>]*\/><\/g>/);
  });

  it('leave a node called `note` a node', async () => {
    const svg = await draw('flowchart TB', '  note["I am a note"]', '  note --> A');
    expect(svg).toContain('data-ast="n:note"');
    expect(svg).not.toContain('flowchart-note');
  });

  it('are written in text output', async () => {
    const { text } = await createMermaid().render(
      'notes',
      'flowchart TB\n  A --> B\n  note right of A\n    two\n    lines\n  end note',
      { format: 'ascii' }
    );
    expect(text).toMatchInlineSnapshot(`
      "        ┌───────┐
      ┌───┐   │  two  │
      │ A ├┄┄┄┤ lines │
      └─┬─┘   └───────┘
        │
        │
        │
        ▼
      ┌───┐
      │ B │
      └───┘"
    `);
  });
});
