import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';

async function draw(fixture: string, maxWidth?: number) {
  const src = readFileSync(
    new URL('./fixtures/styled-labels/' + fixture + '.mmd', import.meta.url),
    'utf8'
  );
  return createMermaid().render('drawing', src, {
    format: 'ascii',
    styled: true,
    ...(maxWidth && { ascii: { maxWidth } }),
  });
}

it('keeps chart label emphasis after flattening lines with a variation selector', async () => {
  const { styledRows } = await draw('quadrant');
  expect(styledRows.flat().find((r) => r.text === 'B')?.style?.bold).toBe(true);
});

it('retains inline emphasis over node font defaults and accepts an unfilled colored edge', async () => {
  const { styledRows, warnings } = await draw('flowchart');
  expect(styledRows.flat().find((r) => r.text === 'Bold')?.style?.bold).toBe(true);
  expect(styledRows.flat().find((r) => r.text === 'Italic')?.style?.italic).toBe(true);
  expect(
    styledRows.flat().some((r) => r.role === 'connector' && r.style?.foreground === 'red')
  ).toBe(true);
  expect(warnings.filter((w) => w.feature === 'style')).toEqual([]);
});

it('uses the winning C4 color per property and falls back to fill for the border', async () => {
  const { styledRows } = await draw('c4');
  for (const [name, stroke] of [
    ['First', '#abc'],
    ['Second', '#def'],
    ['Third', undefined],
  ] as const) {
    const row = styledRows.find((r) => r.some((cell) => cell.text.includes(name)))!;
    const index = row.findIndex((r) => r.text.includes(name));
    expect(
      row
        .slice(0, index)
        .reverse()
        .find((r) => r.role === 'border')?.style?.foreground
    ).toBe(stroke);
    expect(row[index]?.style?.background).toBe(name === 'Third' ? undefined : '#abc');
  }
});

it.each(['block', 'kanban'])(
  'assigns the emphasis after a split emoji to its own grapheme in %s',
  async (type) => {
    const { styledRows } = await draw(type);
    const runs = styledRows.flat();
    expect(runs.find((r) => r.text.includes('👩‍💻'))?.style?.bold ?? false).toBe(type === 'kanban');
    expect(runs.find((r) => r.text.includes('Z'))?.style?.italic).toBe(true);
  }
);

it('reports unsupported emphasis on block nodes and edges with their AST IDs', async () => {
  const { warnings } = await draw('block');
  expect(warnings.find((w) => w.feature === 'emphasis')?.astIds).toEqual(['block:a', 'edge:a->b']);
});

it('continues past zero-width requirement runs and reports unrepresented formatting', async () => {
  const { styledRows, warnings } = await draw('requirement');
  expect(styledRows.flat().find((r) => r.text.includes('X'))?.style?.italic).toBe(true);
  expect(warnings.find((w) => w.feature === 'emphasis')?.astIds).toEqual(['requirement:R']);
});

it('keeps a JSON box fill behind an independently colored row label', async () => {
  const { styledRows } = await draw('json');
  for (const word of ['city', 'Paris'])
    expect(styledRows.flat().find((r) => r.text.includes(word))?.style).toMatchObject({
      foreground: '#123456',
      background: '#eeeeee',
    });
  expect(styledRows.flat().find((r) => r.text.includes('FR'))?.style?.background).toBe('#abcdef');
});

it('uses the nonterminal text color on railroad special expressions', async () => {
  const { styledRows } = await draw('railroad');
  expect(styledRows.flat().find((r) => r.text.includes('special'))?.style?.foreground).toBe(
    '#123456'
  );
});

it.each([undefined, 11, 80])(
  'centers a mindmap title above its styled outline at width %s',
  async (maxWidth) => {
    const { text, styledRows } = await draw('mindmap', maxWidth);
    const lines = text.split('\n');
    expect(lines[0]).toBe(
      ' '.repeat(Math.floor((Math.max(...lines.slice(1).map((l) => l.length)) - 7) / 2)) + 'Roadmap'
    );
    expect(styledRows[0]?.find((r) => r.text.includes('Roadmap'))?.role).toBe('label');
    expect(styledRows.at(-1)?.find((r) => r.text === 'Milestones')?.style?.bold).toBe(true);
  }
);

it('maps a merged treeView run across literal markup boundaries', async () => {
  const { text, styledRows } = await draw('treeview');
  expect(text).toContain('<b>a</b><b>b</b>');
  expect(
    styledRows
      .at(-1)
      ?.filter((r) => r.style?.italic)
      .map((r) => r.text)
      .join('')
  ).toBe('literal <img> spelling');
  expect(
    styledRows
      .flat()
      .filter((r) => r.style?.bold)
      .map((r) => r.text)
  ).toEqual(['a', 'b']);
});
