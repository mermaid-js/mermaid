// Kanban card and column icons with the real icons extension (D291, D293, D297, D299, D816),
// through the public `createMermaid` API: resolved glyphs in `textColor`, unknown-icon `?` square
// + one `ICON_NOT_RENDERED` when unresolved, and an empty slot while a pack loads.
import { assertInert } from '@mermaid-js/core/svg';
import { createMermaid, type Mermaid } from 'mermaid';
import { describe, expect, it } from 'vitest';
import { icons } from './index.ts';

const mdi = {
  prefix: 'mdi',
  width: 24,
  height: 24,
  icons: { fire: { body: '<path fill="currentColor" d="M0 0H5V24z"/>' } },
};

async function api(): Promise<Mermaid> {
  const m = createMermaid();
  m.initialize({ deterministic: true });
  await m.registerExternalDiagrams([icons]);
  m.registerIconPacks([{ name: 'mdi', loader: () => Promise.resolve(mdi) }]);
  await m.preload({ types: ['kanban'] });
  return m;
}

const codes = (r: { warnings: readonly { code: string }[] }) => r.warnings.map((w) => w.code);
const THEMED = '---\nconfig:\n  theme: classic\n  themeVariables:\n    textColor: "#123456"\n---\n';

describe('kanban card and column icons with the icons extension (D816)', () => {
  it('draws resolved column and card glyphs in textColor with no warning', async () => {
    const m = await api();
    const src = [
      `${THEMED}kanban`,
      '  todo[Todo]',
      '  ::icon(mdi:fire)',
      '    a[Card one]@{ icon: "mdi mdi-fire" }',
      '    b[Card two]',
      '    ::icon(mdi:fire)',
    ].join('\n');
    const r = await m.render('x', src, { config: { output: { cssVariables: false } } });
    expect(codes(r)).toEqual([]);
    expect(r.svg.match(/<g class="kanban-icon"/g)).toHaveLength(3);
    expect(
      r.svg.match(/color="#123456"><path fill="currentColor" d="M0 0H5V24z"\/>/g)
    ).toHaveLength(3);
    expect(r.svg).not.toContain('#087ebf');
    assertInert(r.svg);
  });

  it('draws the unknown-icon square for unresolved glyphs and warns once with ICON_NOT_RENDERED', async () => {
    const m = await api();
    const src = [
      'kanban',
      '  todo[Todo]@{ icon: "mdi:nope" }',
      '    a[Card one]@{ icon: "mdi:fire" }',
    ].join('\n');
    const r = await m.render('x', src);
    expect(codes(r)).toEqual(['ICON_NOT_RENDERED']);
    expect(r.warnings[0]!.message).toContain('mdi:nope');
    expect(r.svg.match(/<g class="kanban-icon"/g)).toHaveLength(2);
    expect(r.svg).toContain('#087ebf');
    expect(r.svg).toContain('d="M0 0H5V24z"');
    assertInert(r.svg);
  });

  it('leaves the icon slot empty in a placeholder render while the pack loads (D299)', async () => {
    const m = createMermaid();
    m.initialize({ deterministic: true });
    await m.registerExternalDiagrams([icons]);
    m.registerIconPacks([{ name: 'mdi', loader: () => Promise.resolve(mdi) }]);
    await m.preload({ types: ['kanban'] });
    const r = m.renderSync('kanban\n  todo[Todo]\n    a[Card]@{ icon: "mdi:fire" }', {
      placeholders: true,
    });
    expect(codes(r)).toEqual(['PLACEHOLDER']);
    expect(r.svg).not.toContain('kanban-icon');
  });
});
