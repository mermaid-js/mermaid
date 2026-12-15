import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';

async function drawing(type: string) {
  const src = readFileSync(
    new URL('./fixtures/styled-primitives/' + type + '.mmd', import.meta.url),
    'utf8'
  );
  const m = createMermaid();
  const plain = await m.render('d', src, { format: 'ascii' });
  const result = m.renderSync(src, { format: 'ascii', styled: true, id: 'd' });
  expect(result.text).toBe(plain.text);
  return result.styledRows;
}

it.each(['c4', 'usecase'])(
  'keeps each repeated %s label on its own colored shape',
  async (type) => {
    const rows = await drawing(type);
    for (const [ink, fill, stroke] of [
      ['#135', '#abc', '#def'],
      ['#531', '#cba', '#fed'],
    ]) {
      const row = rows.find((cells) =>
        cells.some((run) => run.text.includes('Review') && run.style?.foreground === ink)
      )!;
      const label = row.findIndex(
        (run) => run.text.includes('Review') && run.style?.foreground === ink
      );
      expect(row[label]).toMatchObject({ role: 'label', style: { background: fill } });
      for (const adjacent of [row.slice(0, label).reverse(), row.slice(label + 1)]) {
        expect(adjacent.find((run) => run.role === 'border')?.style?.foreground).toBe(stroke);
      }
    }
  }
);

it('clears usecase connector ink from the padding around a relation label', async () => {
  const rows = await drawing('usecase-relation');
  const row = rows.find((r) => r.some((run) => run.text === 'rel'))!;
  const label = row.findIndex((run) => run.text === 'rel');
  expect(row[label - 1]?.text).toMatch(/ $/);
  expect(row[label + 1]?.text).toMatch(/^ /);
  for (const adjacent of [row[label - 1], row[label + 1]]) {
    expect(adjacent?.role).not.toBe('connector');
    expect(adjacent?.style?.foreground).toBeUndefined();
  }
  expect(
    rows.flat().some((run) => run.role === 'connector' && run.style?.foreground === '#ff0000')
  ).toBe(true);
});

it('draws the head and limbs of an actor with its stroke and its name with the text color', async () => {
  const rows = await drawing('usecase');
  const runs = rows.flat();
  for (const ch of ['O', '/', '|', '\\']) {
    expect(
      runs.some((r) => r.role === 'border' && r.style?.foreground === '#a02' && r.text.includes(ch))
    ).toBe(true);
  }
  expect(runs.find((r) => r.text.includes('Visitor'))?.style?.foreground).toBe('#304050');
});

it('keeps C4 relation labels and their line strokes distinct', async () => {
  const runs = (await drawing('c4')).flat();
  expect(runs.find((r) => r.text.includes('first'))?.style).toMatchObject({
    foreground: '#123',
    italic: true,
  });
  expect(runs.find((r) => r.text.includes('next'))?.style).toMatchObject({
    foreground: '#321',
    bold: true,
  });
  for (const [text, stroke] of [
    ['#123', '#345'],
    ['#321', '#543'],
  ]) {
    expect(
      runs.some(
        (r) => r.text.includes('Checks') && r.role === 'label' && r.style?.foreground === text
      )
    ).toBe(true);
    expect(
      runs.some((r) => r.text.trim() && r.role === 'connector' && r.style?.foreground === stroke)
    ).toBe(true);
  }
});

it('retains authored emphasis on C4 names and relation labels', async () => {
  const src = readFileSync(
    new URL('../../../../e2e/diagrams/c4/nightly-check/label-syntax.mmd', import.meta.url),
    'utf8'
  );
  const result = await createMermaid().render('c4', src, { format: 'ascii', styled: true });
  const runs = result.styledRows.flat();
  expect(runs.some((r) => r.text.includes('ital') && r.style?.italic)).toBe(true);
  expect(runs.some((r) => r.text.includes('bold') && r.style?.bold)).toBe(true);
  const ids = result.warnings.find((w) => w.feature === 'emphasis')?.astIds;
  expect(ids).toEqual(['boundary:b5', 'element:c5', 'rel:c5->s5']);
});

it('uses the postLayout coordinates of a usecase actor when the extension returns public graph fields', async () => {
  const src = readFileSync(
    new URL('./fixtures/styled-primitives/usecase.mmd', import.meta.url),
    'utf8'
  );
  const m = createMermaid();
  const relative = (text: string) => {
    const rows = text.split('\n');
    return (
      rows.findIndex((r) => r.includes('Visitor')) - rows.findIndex((r) => r.includes('Review'))
    );
  };
  const initial = await m.render('d', src, { format: 'ascii' });
  await m.registerPlugins([
    {
      id: 'lower-actor',
      postLayout(laid) {
        if (laid.kind !== 'graph' || laid.units !== 'cell') return laid;
        const { nodes: previous, width, height, edges, direction, groups } = laid.layout;
        const nodes = new Map(previous);
        const actor = [...nodes.keys()].find((id) => id.includes('Buyer'))!;
        const node = nodes.get(actor)!;
        nodes.set(actor, { ...node, y: node.y + 5 });
        return { ...laid, layout: { nodes, width, height: height + 5, edges, direction, groups } };
      },
    },
  ]);
  const after = await m.render('d', src, { format: 'ascii' });
  expect(relative(after.text)).toBe(relative(initial.text) + 5);
});

it('uses c4-beta relation fills as a fallback line color', async () => {
  const src = readFileSync(
    new URL('./fixtures/styled-primitives/c4-beta-relations.mmd', import.meta.url),
    'utf8'
  );
  const m = createMermaid();
  const plain = await m.render('d', src, { format: 'ascii' });
  const result = m.renderSync(src, { id: 'd', format: 'ascii', styled: true });
  expect(result.text).toBe(plain.text);
  const runs = result.styledRows.flat();
  for (const stroke of ['#345678', '#abcdef'])
    expect(runs.some((run) => run.role === 'connector' && run.style?.foreground === stroke)).toBe(
      true
    );
  for (const label of ['First', 'Second'])
    expect(runs.find((run) => run.text.includes(label))?.style?.background).toBeUndefined();
  expect(runs.find((run) => run.text.includes('Second'))?.style?.foreground).toBe('#643210');
  expect(runs.some((r) => r.style?.foreground === '#123456')).toBe(false);
  expect(result.warnings.filter((w) => w.feature === 'style')).toEqual([]);
  expect(plain.warnings.filter((w) => w.feature === 'style').map((w) => w.astIds)).toEqual([
    ['style:1', 'style:2'],
  ]);
  const solid = await m.render('d', src.replace('color:#643210', 'color:#643210, line:solid'), {
    format: 'ascii',
    styled: true,
  });
  expect(solid.warnings.filter((w) => w.feature === 'style')).toEqual([]);
  const partial = await m.render('d', src.replace('color:#643210', 'color:#643210, line:dashed'), {
    format: 'ascii',
    styled: true,
  });
  expect(partial.warnings.filter((w) => w.feature === 'style').map((w) => w.astIds)).toEqual([
    ['style:2'],
  ]);
});
