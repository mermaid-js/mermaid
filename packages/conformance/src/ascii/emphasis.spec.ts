import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';

const sourceOf = (type: string) =>
  readFileSync(new URL('./fixtures/emphasis/' + type + '.mmd', import.meta.url), 'utf8');

it.each([
  ['flowchart', ['n:A', 'e:A>B']],
  ['agentflow', ['n:A', 'e:A>B']],
  ['kanban', ['n:todo', 'n:card']],
  ['class', ['n:A', 'e:A>C']],
] as const)('attributes unsupported inline emphasis to its %s labels', async (type, ids) => {
  const m = createMermaid();
  const result = await m.render('d', sourceOf(type), { format: 'ascii', styled: true });
  expect(result.warnings.filter((w) => w.feature === 'emphasis').map((w) => w.astIds)).toEqual([
    ids,
  ]);
});

it.each(['flowchart', 'sequence'])(
  'keeps %s title runs and warns only for unsupported markup',
  async (type) => {
    const m = createMermaid();
    const src = sourceOf(type)
      .replace('<b>kept</b>', 'kept')
      .replace(/<s>|<\/s>|<sub>|<\/sub>/gu, '');
    const options = { format: 'ascii', styled: true } as const;
    const before = await m.render('d', src, options);
    const title = before.styledRows[0]!;
    expect(title.find((r) => r.text === 'Bold')).toMatchObject({
      role: 'label',
      style: { bold: true },
    });
    expect(title.find((r) => r.text === 'Italic')).toMatchObject({
      role: 'label',
      style: { italic: true },
    });
    expect(title.find((r) => r.text.includes('Under'))?.style).toBeUndefined();
    expect(before.warnings.filter((w) => w.feature === 'emphasis').map((w) => w.astIds)).toEqual([
      [],
    ]);
    expect(m.renderSync(src, { id: 'd', format: 'ascii' }).text).toBe(before.text);
    const plain = m.renderSync(src, { id: 'd', format: 'ascii' });
    expect(plain.warnings.filter((w) => w.feature === 'emphasis').map((w) => w.astIds)).toEqual([
      [],
    ]);
    const supported = await m.render('d', src.replace('<u>Under</u>', 'Under'), options);
    expect(supported.warnings.filter((w) => w.feature === 'emphasis')).toEqual([]);
    const plainTitle = await m.render('d', src.replace(/<\/?[biu]>/gu, ''), { format: 'ascii' });
    expect(plainTitle.warnings.filter((w) => w.feature === 'emphasis')).toEqual([]);
  }
);

it('reports author formatting on plain class names and leaves the default name font alone', async () => {
  const result = await createMermaid().render('d', sourceOf('class'), { format: 'ascii' });
  expect(result.warnings.filter((w) => w.feature === 'emphasis').map((w) => w.astIds)).toEqual([
    ['n:A', 'n:B', 'e:A>C'],
  ]);
});

it('reports dropped emphasis separately for a host heading and an embedded diagram', async () => {
  const result = await createMermaid().render('d', sourceOf('embedded'), {
    format: 'ascii',
    styled: true,
  });
  const losses = result.warnings.filter((w) => w.feature === 'emphasis').map((w) => w.astIds);
  expect(losses).toHaveLength(2);
  expect(losses).toEqual(expect.arrayContaining([['n:A'], ['n:B']]));
});

it('uses the sequence label grammar and title-statement precedence for Markdown titles (D927)', async () => {
  const src = sourceOf('sequence-markdown');
  const m = createMermaid();
  const options = { format: 'ascii', styled: true } as const;
  const statement = await m.render('d', src, options);
  expect(statement.styledRows[0]?.find((r) => r.text === 'Statement')?.style).toEqual({
    italic: true,
  });
  expect(statement.text).not.toContain('Front');
  const yaml = src.replace('  title "`*Statement* title`"\n', '');
  const front = await m.render('d', yaml, options);
  expect(front.styledRows[0]?.find((r) => r.text === 'Front')?.style).toEqual({ bold: true });
  expect(
    m
      .renderSync(yaml, { id: 'd', format: 'ascii' })
      .warnings.filter((w) => w.feature === 'emphasis')
  ).toHaveLength(1);
  const literal = await m.render(
    'd',
    yaml.replace('"`**Front** title`"', '`**Front** title`'),
    options
  );
  expect(literal.styledRows[0]?.find((r) => r.text.includes('`**Front** title`'))).toEqual({
    role: 'label',
    text: '`**Front** title`',
  });
});

it.each(['mindmap', 'state-diagram-v2', 'sequence'])(
  'reports unsupported body formatting in %s in both output modes',
  async (diagram) => {
    const fixture = new URL(
      '../../../../e2e/diagrams/' + diagram + '/nightly-check/label-syntax.mmd',
      import.meta.url
    );
    const src = readFileSync(fixture, 'utf8').replace(/<\/?[bi]>/gu, '');
    const m = createMermaid();
    const opts = { format: 'ascii' } as const;
    const rich = await m.render('rich', src, { ...opts, styled: true });
    const plain = m.renderSync(src, opts);
    const dropped = (result: typeof plain) =>
      result.warnings.find((w) => w.feature === 'emphasis')?.astIds ?? [];
    expect(dropped(rich).length).toBeGreaterThan(0);
    expect(dropped(plain)).toEqual(expect.arrayContaining([...dropped(rich)]));
  }
);

it('keeps message ownership aligned below a multiline fallback sequence title', async () => {
  const src = sourceOf('sequence')
    .replace("'<b>Bold</b> <i>Italic</i> <u>Under</u>'", '|-\n  First\n  Second')
    .replace(': words', ': <b>words</b>');
  const m = createMermaid();
  await m.registerPlugins([
    {
      id: 'omit-laid-out-title',
      postLayout(laid) {
        return {
          ...laid,
          kind: 'custom',
          layout: { ...(laid.layout as object), title: undefined },
        };
      },
    },
  ]);
  const out = await m.render('seq', src, { format: 'ascii', styled: true });
  const lines = out.text.split('\n');
  expect(lines.slice(0, 3).map((line) => line.trim())).toEqual(['First', 'Second', '']);
  const messageRow = lines.findIndex((line) => line.includes('words'));
  expect(out.styledRows[messageRow]?.find((r) => r.text === 'words')?.style?.bold).toBe(true);
});
