import { decodeEntities } from '@mermaid-js/core/text';
import type { GitLayout } from '@mermaid-js/diagram-gitgraph/testing';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';

const source = readFileSync(
  new URL('../../../../e2e/diagrams/git/baseline/config/geometry-override.mmd', import.meta.url),
  'utf8'
);
textFixtureProperties('git', (_source, result, _charset, capture) => {
  const layout = capture.layout as GitLayout;
  const rows = result.text.split('\n');
  for (const [i, commit] of layout.commits.entries()) {
    const key = String(i + 1) + '  ' + decodeEntities(commit.id);
    expect(rows.some((line) => line.startsWith(key))).toBe(true);
    for (const tag of commit.tags)
      expect(result.text).toContain('[' + tag.text.lines.join(' ') + ']');
  }
  for (const lane of layout.lanes) {
    const name = decodeEntities(lane.branch).split('\n');
    const start = rows.findIndex((line) =>
      layout.direction === 'LR'
        ? line.startsWith(name[0]!)
        : line.startsWith('Lane ') && line.endsWith('  ' + name[0]!)
    );
    expect(start, _source).toBeGreaterThanOrEqual(0);
    for (const [i, line] of name.slice(1).entries())
      expect(rows[start + i + 1]!.startsWith(line)).toBe(true);
  }
});

it.each(['ascii', 'unicode'] as const)(
  'traces both parents of a tagged merge in %s',
  async (charset) => {
    const r = await createMermaid().render('history', source, {
      format: 'ascii',
      ascii: { charset },
    });
    expect(r.text).toContain('[v1]');
    const rows = r.text.split('\n');
    const main = rows.find((row) => row.startsWith('main'))!;
    const feature = rows.find((row) => row.startsWith('develop'))!;
    const [a, b, c] = ['1', '2', '3'].map((n) => rows[0]!.indexOf(n));
    expect(main[a!]).toBe(charset === 'ascii' ? 'o' : '●');
    expect(feature[b!]).toBe(charset === 'ascii' ? '*' : '◆');
    expect(main[c!]).toBe(charset === 'ascii' ? 'M' : '◎');
    const last = rows.indexOf('') + 1;
    expect(rows[last + 5]!.slice(a! + 1, c)).toBe(charset === 'ascii' ? '+---#-+' : '└───╪─┤');
    expect(rows[last + 6]!.slice(b! + 1, c)).toBe(charset === 'ascii' ? '+-+' : '└─┘');
    await expect(r.text).toMatchFileSnapshot('./goldens/merge.' + charset + '.txt');
  }
);

it.each(['TB', 'BT'] as const)(
  'identifies the cherry-pick source and destination on %s branch lanes',
  async (direction) => {
    const m = createMermaid();
    const history = `gitGraph ${direction}:\n commit id: "a"\n branch feature\n commit id: "b"\n checkout main\n commit id: "c"\n cherry-pick id: "b"`;
    const r = await m.render('git', history, {
      format: 'ascii',
      styled: true,
      ascii: { maxWidth: 6 },
    });
    expect(r.text).toContain('pick b onto c');
    expect(r.warnings.map((w) => w.code)).toContain('ASCII_TOO_WIDE');
    const rows = r.text.split('\n');
    const first = rows.findIndex((row) => row.startsWith('1 ') && row.includes('●'));
    const picked = rows.findIndex((row) => row.startsWith('4 ') && row.includes('★'));
    expect(first).toBeGreaterThan(-1);
    expect(picked).toBeGreaterThan(-1);
    expect(first < picked).toBe(direction === 'TB');
    expect(r.styledRows.flat().some((run) => run.role === 'series' && run.series === 1)).toBe(true);
  }
);

it('retains explicit branch and key colors in styled history', async () => {
  const src = readFileSync(
    new URL('../../../../e2e/diagrams/git/baseline/config/palette-override.mmd', import.meta.url),
    'utf8'
  );
  const out = await createMermaid().render('history', src, { format: 'ascii', styled: true });
  const runs = out.styledRows.flat();
  expect(
    runs.filter((r) => r.role === 'series' && r.series === 1).map((r) => r.style?.foreground)
  ).toContain('#00aa00');
  expect(runs.filter((r) => r.text.includes('develop')).map((r) => r.style?.foreground)).toContain(
    '#ffffff'
  );
  expect(runs.filter((r) => r.role === 'label').map((r) => r.style?.foreground)).toContain(
    '#0000ff'
  );
});

it('reuses a finished detour track for a later fork', async () => {
  const fixture = readFileSync(
    new URL(
      '../../../../e2e/diagrams/git/nightly-check/39-should-render-gitgraph-with-branch-and-sub-branch-neither-of-which-used-immediately-vertical-branch.mmd',
      import.meta.url
    ),
    'utf8'
  );
  const { text } = await createMermaid().render('history', fixture, { format: 'ascii' });
  const rows = text.split('\n');
  const outgoingTrack = (commit: number) => {
    const row = rows.findIndex((line) => line.startsWith(commit + ' ') && line.includes('●'));
    return rows[row + 1]!.indexOf('┐');
  };
  expect(outgoingTrack(1)).toBeGreaterThan(0);
  expect(outgoingTrack(5)).toBe(outgoingTrack(1));
});

it('cycles a short author palette across distinct branch series and their labels', async () => {
  const m = createMermaid();
  m.initialize({
    theme: 'classic',
    themeVariables: { git: ['#513abc'], gitBranchLabel: ['#024511'] },
  });
  const data = source.slice(source.indexOf('gitGraph\n'));
  const r = await m.render('git', data, { format: 'ascii', styled: true });
  for (const series of [0, 1]) {
    const cells = r.styledRows.flat().filter((run) => run.series === series);
    expect(cells.some((run) => run.role === 'series' && run.style?.foreground === '#513abc')).toBe(
      true
    );
    expect(cells.some((run) => run.role === 'axis' && run.style?.foreground === '#024511')).toBe(
      true
    );
  }
});

it('uses node and border palette colours on the branches that select them', async () => {
  const m = createMermaid();
  m.initialize({
    theme: 'default',
    themeVariables: {
      gitInk: '#192a3b',
      mainBkg: '#303040',
      borderColorArray: ['#ffcc01', '#ffcc02'],
    },
  });
  const data = source.slice(source.indexOf('gitGraph\n'));
  const r = await m.render('git', data, { format: 'ascii', styled: true });
  const marks = r.styledRows.flat().filter((run) => run.role === 'series');
  expect(marks.find((run) => run.series === 0)?.style?.foreground).toBe('#192a3b');
  expect(marks.find((run) => run.series === 1)?.style?.foreground).toBe('#ffcc02');
  expect(
    r.styledRows.flat().find((run) => run.role === 'axis' && run.series === 0)?.style?.background
  ).toBe('#303040');
});

it.each(['ascii', 'unicode'] as const)(
  'uses the custom %s merge symbol and identifies both parents',
  async (charset) => {
    const fixture = source.replace('merge develop', 'merge develop type: REVERSE');
    const { text } = await createMermaid().render('history', fixture, {
      format: 'ascii',
      ascii: { charset },
    });
    const rows = text.split('\n');
    expect(rows.find((row) => row.startsWith('main'))![rows[0]!.indexOf('3')]).toBe(
      charset === 'ascii' ? 'O' : '○'
    );
    expect(text).toContain('merge a + b');
  }
);

it('draws the surviving commit without a self-parent route', async () => {
  const fixture = readFileSync(
    new URL(
      '../../../../e2e/diagrams/git/nightly-check/104-should-render-two-commits-with-the-same-id.mmd',
      import.meta.url
    ),
    'utf8'
  );
  const result = await createMermaid().render('history', fixture, {
    format: 'ascii',
    styled: true,
  });
  expect(result.text).toContain('1  A');
  expect(result.styledRows.flat().filter((r) => r.role === 'connector')).toHaveLength(0);
});

it('keeps an overlapping backward parent edge and a forward branch edge on separate tracks', async () => {
  const fixture = readFileSync(new URL('./fixtures/backward-parent.mmd', import.meta.url), 'utf8');
  const { text } = await createMermaid().render('history', fixture, { format: 'ascii' });
  const rows = text.split('\n');
  const index = rows[0]!;
  // A -> B travels backward and C -> X forward. Each track turns toward its own commit.
  const backwards = rows.findIndex((r) => r[index.indexOf('3') + 1] === '┘');
  const forwards = rows.findIndex((r) => r[index.indexOf('4') - 1] === '┘');
  expect(backwards).toBeGreaterThan(rows.findIndex((r) => r.startsWith('temp')));
  expect(forwards).toBeGreaterThan(backwards);
  expect(rows[backwards]![index.indexOf('2') + 1]).toBe('╪');
});

it.each(['redux', 'redux-dark', 'redux-color', 'neo', 'neo-dark'] as const)(
  'reports no author color for %s defaults',
  async (theme) => {
    const m = createMermaid();
    m.initialize({ theme, themeVariables: {} });
    const data = source.slice(source.indexOf('gitGraph\n'));
    const plain = await m.render('git', data, { format: 'ascii' });
    expect(plain.warnings.filter((w) => w.feature === 'style')).toEqual([]);
    const styled = m.renderSync(data, { id: 'git', format: 'ascii', styled: true });
    expect(styled.text).toBe(plain.text);
    expect(styled.styledRows.flat().some((r) => r.style)).toBe(false);
  }
);

it.each(['TB', 'BT'])('keeps three-digit lane numbers separate on %s', async (direction) => {
  const branches = Array.from({ length: 99 }, (_, i) => 'branch b' + i).join('\n');
  const src = 'gitGraph ' + direction + ':\ncommit id: "Root"\n' + branches;
  const out = await createMermaid().render('history', src, { format: 'ascii' });
  expect(out.text.split('\n')[0]!.trim().split(/ +/u)).toEqual(
    Array.from({ length: 100 }, (_, i) => String(i + 1))
  );
});

it('uses the SVG title text color and attributes its loss to the title in plain mode', async () => {
  const m = createMermaid();
  m.initialize({ themeVariables: { textColor: '#123456', titleColor: '#654321' } });
  const src = readFileSync(
    new URL(
      '../../../../e2e/diagrams/git/nightly-check/118-should-render-an-in-text-title-with-acctitle-and-accdescr.mmd',
      import.meta.url
    ),
    'utf8'
  );
  const svg = await m.render('git', src);
  expect(svg.svg).toContain('class="gitTitleText" fill="var(--_tx)"');
  expect(svg.svg).toContain('--_tx:var(--mermaid-textColor,#123456)');
  const styled = await m.render('git', src, { format: 'ascii', styled: true });
  expect(styled.styledRows[0]?.find((r) => r.text === 'Release flow')?.style?.foreground).toBe(
    '#123456'
  );
  const plain = m.renderSync(src, { format: 'ascii' });
  expect(plain.warnings.find((w) => w.feature === 'style')?.astIds).toContain('st:2');
});
