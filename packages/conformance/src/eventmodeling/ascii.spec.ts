import type { EventModelLayout } from '@mermaid-js/diagram-eventmodeling/testing';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';

const source = readFileSync(
  new URL(
    '../../../../e2e/diagrams/eventmodeling/pr-check/with-multiple-source-relations.mmd',
    import.meta.url
  ),
  'utf8'
);
textFixtureProperties('eventmodeling', (_source, result, charset, capture) => {
  const layout = capture.layout as EventModelLayout;
  const rows = result.text.split('\n');
  let previous = -1;
  for (const box of layout.boxes) {
    const id = box.ast.slice('frame:'.length);
    const header = rows.findIndex((line, y) => y > previous && line.includes(' ' + id + ' '));
    expect(header).toBeGreaterThan(previous);
    const lane = layout.lanes[box.lane]!.label.text.lines.flatMap((line) =>
      line.map((run) => run.text)
    ).join('');
    expect(rows[header + 1]).toContain(lane);
    previous = header;
  }
  const head = charset === 'ascii' ? '>+' : '►┤';
  expect(rows.filter((line) => line.includes(head))).toHaveLength(layout.relations.length);
});

it.each(['ascii', 'unicode'] as const)(
  'connects both commands to frame 04 (%s)',
  async (charset) => {
    const result = await createMermaid().render('events', source, {
      format: 'ascii',
      ascii: { charset },
      styled: true,
    });
    expect(result.text).toContain('04 evt ItemChanged');
    const lines = result.text.split('\n');
    const target = lines.findIndex((row) => row.includes('04 evt'));
    const horizontal = charset === 'ascii' ? '-' : '─';
    const ends = lines.slice(target + 1, target + 3);
    for (const [i, id] of ['02 cmd', '03 cmd'].entries()) {
      const sourceRow = lines.find((row) => row.includes(id))!;
      const start = sourceRow.indexOf(horizontal) - 1;
      expect(ends[i]![start]).toBe(charset === 'ascii' ? '+' : '└');
      expect(ends[i]!.slice(start + 1)).toContain(charset === 'ascii' ? '>+' : '►┤');
    }
    expect(result.styledRows.flat().some((run) => run.role === 'connector')).toBe(true);
    await expect(result.text).toMatchFileSnapshot('./goldens/multiple-sources.' + charset + '.txt');
  }
);

it('keeps a wide label and returns the complete drawing at a narrow width', async () => {
  const m = createMermaid();
  const result = await m.render('e', 'eventmodeling\ntf 01 cmd Name "漢字"', {
    format: 'ascii',
    ascii: { maxWidth: 4 },
  });
  expect(result.text).toContain('漢字');
  expect(result.warnings.map((w) => w.code)).toContain('ASCII_TOO_WIDE');
});

it('applies override colors to command frames and to their relations', async () => {
  const out = await createMermaid().render('events', source, {
    format: 'ascii',
    styled: true,
    config: { themeVariables: { emCommandFill: '#ffeecc', emRelationStroke: '#226622' } },
  });
  const runs = out.styledRows.flat();
  expect(runs.filter((r) => r.role === 'fill').map((r) => r.style?.background)).toContain(
    '#ffeecc'
  );
  expect(runs.filter((r) => r.role === 'connector').map((r) => r.style?.foreground)).toContain(
    '#226622'
  );
});

it('applies derived frame colours to the names of the matching UI, command and event', async () => {
  const m = createMermaid();
  const tints = Array.from({ length: 11 }, () => '#555555');
  tints[2] = '#bba002';
  tints[10] = '#bb0010';
  m.initialize({ theme: 'default', themeVariables: { mainBkg: '#135724', bkgColorArray: tints } });
  const result = await m.render('frames', source, { format: 'ascii', styled: true });
  for (const [name, background] of [
    ['CartScreen', '#135724'],
    ['AddItem', '#bb0010'],
    ['ItemChanged', '#bba002'],
  ] as const) {
    const row = result.styledRows.find((r) =>
      r
        .map((v) => v.text)
        .join('')
        .includes(name)
    )!;
    expect(
      row
        .filter((r) => r.role === 'label' && r.style?.background === background)
        .map((r) => r.text)
        .join('')
    ).toContain(name);
  }
});

it.each([
  ['eventmodeling/pr-check/with-data-block-reference', 'productId: 7'],
  ['flowchart/baseline/embedded/eventmodeling-data-indented', 'a: 1'],
])('uses ASCII spacing for literal data in %s', async (path, field) => {
  const src = readFileSync(
    new URL('../../../../e2e/diagrams/' + path + '.mmd', import.meta.url),
    'utf8'
  );
  const m = createMermaid();
  const options = { format: 'ascii', ascii: { charset: 'ascii' } } as const;
  const plain = await m.render('data', src, options);
  expect(plain.text).toContain(field);
  expect(plain.text).toMatch(/^[\n\x20-\x7e]*$/u);
  const rich = m.renderSync(src, { ...options, styled: true });
  expect(rich.styledRows.map((row) => row.map((run) => run.text).join('')).join('\n')).toBe(
    plain.text
  );
});

it('keeps author-written spaces, nonbreaking spaces and markup in literal data', async () => {
  const src = readFileSync(new URL('./fixtures/literal-spacing.mmd', import.meta.url), 'utf8');
  const m = createMermaid();
  const result = await m.render('literal', src, { format: 'ascii', ascii: { charset: 'ascii' } });
  expect(result.text).toContain('amount:   50\u00a0EUR,');
  expect(result.text).toContain('text: "<br>&amp;"');
});
