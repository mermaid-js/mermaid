import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { fixture } from '../edge-label-centre.ts';

it.each([
  ['agentflow/baseline/palette/style-beats-the-palette.mmd', 'think', '#bbf7d0', '#15803d'],
  ['er-diagram/baseline/styles.mmd', 'CUSTOMER', '#ffd6d6', '#cc0000'],
  ['requirement/baseline/styles/classes-and-title.mmd', 'fast', '#ffcccc', '#cc0000'],
])(
  'preserves author fill, stroke and styled graph labels for %s',
  async (path, label, fill, stroke) => {
    const source = fixture(path),
      m = createMermaid();
    const plain = await m.render('graph', source, { format: 'ascii' });
    const rich = await m.render('graph', source, { format: 'ascii', styled: true });
    expect(rich.text).toBe(plain.text);
    const runs = rich.styledRows.flat();
    expect(runs.find((r) => r.role === 'label' && r.text.includes(label))?.style?.background).toBe(
      fill
    );
    expect(runs.some((r) => r.role === 'border' && r.style?.foreground === stroke)).toBe(true);
    expect(runs.some((r) => r.role === 'connector')).toBe(true);
    const styleWarning = (w: { code: string }) =>
      w.code === 'ASCII_DROPPED' && 'feature' in w && w.feature === 'style';
    expect(rich.warnings.find(styleWarning)).toBeDefined();
    const supported = source.replace(/,stroke-width:\d+px/g, '').replace(/font-size:\d+px,/g, '');
    const fully = await m.render('graph', supported, { format: 'ascii', styled: true });
    expect(fully.warnings.find(styleWarning)).toBeUndefined();
  }
);
