import type { ClassLayout } from '@mermaid-js/diagram-class/testing';
import { overlaps } from '../ascii/flow-checks.ts';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';

const order = readFileSync(new URL('../../ascii/class/order.mmd', import.meta.url), 'utf8');

it('places the composition diamond and multiplicities at their own class ends', async () => {
  const { text } = await createMermaid().render('class', order, { format: 'ascii' });
  const lines = text.split('\n');
  const route = lines.find((line) => /[├┼]◆─+[┤┼]/u.test(line));
  expect(route).toBeDefined();
  const left = route!.indexOf('◆');
  const right = route!.indexOf('┤', left);
  const positionOf = (word: string) => lines.find((line) => line.includes(word))!.indexOf(word);
  expect(positionOf('Order')).toBeLessThan(left);
  expect(positionOf('Line')).toBeGreaterThan(right);
  expect(positionOf('1')).toBeGreaterThanOrEqual(left);
  expect(positionOf('*')).toBeLessThanOrEqual(right);
  expect(positionOf('1')).toBeLessThan(positionOf('*'));
});

textFixtureProperties('class-diagram', (_source, result, charset, captured) => {
  const layout = captured.layout as ClassLayout;
  const view = layout.class!;
  expect(overlaps(layout)).toEqual([]);
  const labels = [
    ...view.boxes.flatMap((b) =>
      [b.name, b.annotation, ...b.compartments.flatMap((c) => c.rows)].map((row) => row?.label)
    ),
    ...[...view.groups, ...view.notes, ...view.interfaces].map((node) => node.label),
    ...view.edges.flatMap((e) => [e.label, e.startLabel, e.endLabel]),
  ];
  for (const label of labels) {
    for (const line of label?.lines ?? []) {
      const expected = line.map((run) => run.text).join('');
      expect(result.text).toContain(
        label?.left && charset === 'ascii' ? expected.replace(/^(\s*)[•◦]/u, '$1-') : expected
      );
    }
  }
});

it.each(['ascii', 'unicode'] as const)(
  'pins the %s cardinalities and UML endpoints',
  async (charset) => {
    const name = 'cardinality-past-markers';
    const fixture = new URL(
      `../../../../e2e/diagrams/class-diagram/baseline/relationships/${name}.mmd`,
      import.meta.url
    );
    const result = await createMermaid().render('class', readFileSync(fixture, 'utf8'), {
      format: 'ascii',
      ascii: { charset },
    });
    expect(result.text + '\n').toBe(
      readFileSync(new URL(`../../ascii/class/${name}.${charset}.txt`, import.meta.url), 'utf8')
    );
  }
);

it('preserves a wide class label at a narrow width, with grouped style warnings', async () => {
  const source = readFileSync(new URL('../../ascii/class/wide-label.mmd', import.meta.url), 'utf8');
  const result = await createMermaid().render('wide', source, {
    format: 'ascii',
    ascii: { maxWidth: 4 },
  });
  expect(result.text).toContain('部品👩‍🔬');
  expect(result.warnings.map((w) => w.code)).toContain('ASCII_TOO_WIDE');
  const style = result.warnings.find((w) => w.code === 'ASCII_DROPPED' && w.feature === 'style');
  expect(style?.astIds).toContain('n:A');
});

it('renders a legal statement with no classes as zero rows', async () => {
  expect(
    await createMermaid().render('empty', 'classDiagram\ndirection LR', { format: 'ascii' })
  ).toMatchObject({
    text: '',
    columns: 0,
    rows: 0,
  });
});

it('colors the styled class interior, outline and member runs, warning for the partial style only', async () => {
  const source = readFileSync(new URL('../../ascii/class/styled.mmd', import.meta.url), 'utf8');
  const m = createMermaid();
  const result = await m.render('class', source, { format: 'ascii', styled: true });
  const runs = result.styledRows.flat();
  expect(
    runs
      .filter((r) => r.role === 'label' && r.style?.foreground === '#456')
      .map((r) => r.text)
      .join('')
  ).toContain('座👨‍🔬');
  expect(runs.some((r) => r.role === 'fill' && r.style?.background === '#abc')).toBe(true);
  expect(runs.some((r) => r.role === 'border' && r.style?.foreground === '#123')).toBe(true);
  expect(runs.some((r) => r.role === 'connector')).toBe(true);
  const field = runs.find((r) => r.text.includes('field'));
  expect(field?.style).toMatchObject({ bold: true, foreground: '#456', background: '#abc' });
  expect(runs.find((r) => r.text.includes('run()'))?.style?.italic).toBe(true);
  const lost = result.warnings.find((w) => w.feature === 'style');
  expect(lost?.astIds).toContain('n:B');
  expect(lost?.astIds).not.toContain('n:A');
  expect(result.styledRows.map((row) => row.map((r) => r.text).join('')).join('\n')).toBe(
    (await m.render('class', source, { format: 'ascii' })).text
  );
});

it('keys both independent relationships at their crossing', async () => {
  const fixture = new URL(
    '../../../../e2e/diagrams/class-diagram/baseline/handdrawn/default.mmd',
    import.meta.url
  );
  const { text } = await createMermaid().render('class', readFileSync(fixture, 'utf8'), {
    format: 'ascii',
  });
  expect(text).toContain('Animal to Cat');
  expect(text).toContain('Owner to Dog');
  expect(text).toMatch(/× .+Animal to Cat/u);
});

it('prints stereotype names that resemble formatting tags literally', async () => {
  const fixture = readFileSync(
    new URL('../../ascii/class/stereotypes.mmd', import.meta.url),
    'utf8'
  );
  const m = createMermaid();
  for (const charset of ['ascii', 'unicode'] as const) {
    const { text } = await m.render('class', fixture, { format: 'ascii', ascii: { charset } });
    expect(text).toContain(charset === 'ascii' ? '<<b>>' : '«b»');
    expect(text).toContain(charset === 'ascii' ? '<<br>>' : '«br»');
  }
});

it('keeps distinct route cells distinct when they extend beyond the reported layout width', async () => {
  const source = readFileSync(
    new URL('../../ascii/class/separate-routes.mmd', import.meta.url),
    'utf8'
  );
  const m = createMermaid();
  const options = { format: 'ascii' } as const;
  const baseline = await m.render('routes', source, options);
  await m.registerPlugins([
    {
      id: 'clip',
      postLayout: (l) => (l.kind === 'graph' ? { ...l, layout: { ...l.layout, width: 0 } } : l),
    },
  ]);
  expect((await m.render('routes', source, options)).text).toBe(baseline.text);
});

it('joins the rectangular class border and leaves each borderless lollipop clear', async () => {
  const fixture = new URL(
    '../../../../e2e/diagrams/class-diagram/baseline/relationships/two-way-and-lollipop.mmd',
    import.meta.url
  );
  const { text } = await createMermaid().render('class', readFileSync(fixture, 'utf8'), {
    format: 'ascii',
  });
  const rows = text.split('\n');
  const circles = rows.flatMap((row, i) =>
    row.includes('○') && !row.includes('interface') ? [{ y: i, x: row.indexOf('○') }] : []
  );
  expect(circles).toHaveLength(2);
  for (const { x, y } of circles) {
    expect([rows[y - 1]?.[x] ?? ' ', rows[y + 1]?.[x] ?? ' '].sort()).toEqual([' ', '│']);
  }
  expect(text).toContain('┌────┴─────┐');
});
it('validates class styles in both formats and attributes only lost declarations to their statements', async () => {
  const source = readFileSync(
    new URL('../../ascii/class/style-sources.mmd', import.meta.url),
    'utf8'
  );
  const api = createMermaid();
  const plain = await api.render('class', source, { format: 'ascii' });
  const rich = api.renderSync(source, { format: 'ascii', styled: true });
  for (const output of [plain, rich])
    expect(output.warnings.filter((w) => w.code === 'STYLE_VALUE_DROPPED')).toHaveLength(1);
  const lost = rich.warnings.filter((w) => w.feature === 'style');
  expect(lost).toHaveLength(1);
  expect(new Set(lost[0]?.astIds)).toEqual(
    new Set(['n:A', 'n:B', 'n:C', 'st:4', 'st:6', 'st:7', 'st:8', 'st:10'])
  );
});
