import { describe, expect, it } from 'vitest';
import { createMermaid, NotLoadedError } from './index.ts';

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

  it('are drawn in the theme’s note colours', async () => {
    const m = createMermaid();
    m.initialize({ themeVariables: { noteBkgColor: '#abcdef', noteTextColor: '#123456' } });
    const { svg } = await m.render('notes', 'flowchart TB\n  A\n  note right of A: hello');
    expect(svg).toContain('#abcdef');
    expect(svg).toContain('#123456');
  });

  it('are tied to their node by a dashed line with no head where another box is as near', async () => {
    const line = /note-edge"[^>]*><path [^>]*stroke-dasharray="5"[^>]*\/><\/g>/;
    for (const [dir, before, across, after] of [
      ['TB', 'top', 'right', 'bottom'],
      ['RL', 'right', 'top', 'left'],
    ]) {
      const flow = [`flowchart ${dir}`, '  subgraph S', '    A', '  end', '  S --> B'];
      expect(await draw(...flow, `  note ${after} of S: as near to B`)).toMatch(line);
      expect(await draw(...flow, `  note ${before} of B: as near to S`)).toMatch(line);
      const beside = [`  note ${across} of B: text`, `  note ${after} of S: as near to it`];
      expect(await draw(...flow, ...beside)).toMatch(line);
      const sides = [`${before} of S`, `${across} of A`, `${after} of B`];
      const notes = [...sides, `${across} of B`, `${across} of B`];
      const near = await draw(...flow, ...notes.map((at) => `  note ${at}: text`));
      expect(near).not.toContain('note-edge');
    }
    const close = ['---', 'config: { flowchart: { nodeSpacing: 10 } }', '---', 'flowchart TB'];
    expect(await draw(...close, '  A', '  B', '  note right of A: nearer to B')).toMatch(line);
  });

  it('are hidden with the nodes of a collapsed subgraph', async () => {
    const flow = ['flowchart TB', '  A --> B', '  subgraph S', '    B', '  end'];
    const notes = ['  note right of S: on the subgraph', '  note right of B: on the node'];
    expect(await draw(...flow, ...notes)).toContain('on the node');
    const collapsed = await draw(...flow, ...notes, '  S@{ view: collapsed }');
    expect(collapsed).toContain('on the subgraph');
    expect(collapsed).not.toContain('on the node');
  });

  it('load with a text that has them, also in a block, or with a preload of the type', async () => {
    const plain = 'flowchart TB\n  A --> B';
    const noted = `${plain}\n  note right of A: hello`;
    const block = `flowchart TB\n  mermaid x["Block"] {\n${noted}\n  }`;
    for (const text of [noted, block]) {
      const { svg } = await createMermaid().render('notes', text);
      expect(svg).toContain('hello');
      const m = createMermaid();
      await m.prepare(plain);
      expect(() => m.renderSync(text)).toThrow(NotLoadedError);
      await m.preload({ types: ['flowchart'], embeds: true });
      expect(m.renderSync(text, { id: 'notes' }).svg).toBe(svg);
    }
  });

  it('change nothing for a label that reads as one and loads them', async () => {
    const { warnings } = await createMermaid().render(
      'd',
      '%%{init: {"flowchart": {"curve": "unknown"}}}%%\nflowchart TB\n  A["before; note right of way"] --> B\n  linkStyle default interpolate linear'
    );
    expect(warnings).toEqual([]);
  });

  it('do not load with a label that reads as one', async () => {
    const m = createMermaid();
    await m.prepare('flowchart TB\n  A --> B');
    const { svg } = m.renderSync('flowchart TB\n  A["Please note right of way"] --> B');
    expect(svg).toContain('>of way<');
  });

  it.each([
    'A; note right of A: hello',
    '%%{init: {}}%% note right of A: hello\n  A',
    'A\n  note %%{init: {}}%%right of A: hello',
  ])('load wherever a statement may start: %j', async (body) => {
    expect(await draw('flowchart TB', body)).toContain('flowchart-note');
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
