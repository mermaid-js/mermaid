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

it.each(['mindmap-title', 'packet-title'])(
  'keeps title zero-width spaces and emphasis across line breaks in %s',
  async (fixture) => {
    for (const width of [6, 40]) {
      const result = await draw(fixture, width);
      const rows = result.styledRows;
      expect(result.text).toContain('\u200bRoad');
      expect(result.text.split('\u200b')).toHaveLength(4);
      expect(rows.some((row) => row.map((run) => run.text).join('') === '\u200b')).toBe(true);
      expect(result.text).toContain(width === 6 ? 'Next\u200b\n' : 'Next\u200bStep');
      const runs = rows.flat();
      expect(runs.find((r) => r.text.includes('\u200bRoad'))?.style?.bold).toBe(true);
      expect(runs.find((r) => r.text.includes('Next'))?.style?.italic).toBe(true);
      expect(runs.find((r) => r.text.includes('Step'))?.style?.italic).toBe(true);
      expect(runs.find((r) => r.text.includes('👩‍💻'))?.style?.bold).toBe(true);
      expect(runs.find((r) => r.text.includes('Z'))?.style?.italic).toBe(true);
      if (width === 6) {
        expect(rows.findIndex((row) => row.some((r) => r.text.includes('Next')))).toBeGreaterThan(
          rows.findIndex((row) => row.some((r) => r.text.includes('Road')))
        );
      }
      expect(rows.map((row) => row.map((run) => run.text).join('')).join('\n')).toBe(result.text);
    }
  }
);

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

it('assigns bold to the exact treeView cells for formatting and literal occurrences of the same tag', async () => {
  const { text, styledRows } = await draw('treeview-occurrences');
  expect(text.split('\n')).toEqual([
    '<b>b</b> <b>',
    '<b> <b>b</b>',
    '<b><b></b>',
    '<b>`<b>`</b>',
    "<b title='`A'>A</b>`",
    '<b>\\`B</b>`',
  ]);
  const boldCells = styledRows.map((row) =>
    row.map((run) => (run.style?.bold ? '^' : '.').repeat(run.text.length)).join('')
  );
  expect(boldCells).toEqual([
    '...^........',
    '.......^....',
    '...^^^....',
    '....^^^.....',
    '..............^.....',
    '....^^.....',
  ]);
});

it.each([false, true])(
  'styles treeView tag contents according to imageLabels=%s',
  async (imageLabels) => {
    const api = createMermaid();
    api.initialize({ imageLabels });
    const source = readFileSync(
      new URL('./fixtures/styled-labels/treeview-image-alt.mmd', import.meta.url),
      'utf8'
    );
    const { text, styledRows } = await api.render('tree', source, {
      format: 'ascii',
      styled: true,
    });
    expect(text).toContain("<img alt='<b>X</b>'>");
    const bold = styledRows
      .flat()
      .filter((run) => run.style?.bold)
      .map((run) => run.text)
      .join('');
    expect(bold).toBe(imageLabels ? '' : 'X');
  }
);
