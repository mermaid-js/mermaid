import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';

it.each(['pie', 'timeline', 'architecture'])(
  'draws complete graphemes across %s emphasis runs (D81, D931)',
  async (type) => {
    const source = readFileSync(
      new URL('./fixtures/graphemes/' + type + '.mmd', import.meta.url),
      'utf8'
    );
    const api = createMermaid();
    const plain = await api.render('g', source, { format: 'ascii' });
    const styled = api.renderSync(source, { format: 'ascii', styled: true });
    expect(plain.text).toContain('e\u0301B 👩‍🔬I');
    expect(styled.text).toBe(plain.text);
    const runs = styled.styledRows.flat();
    expect(runs.some((r) => r.text.includes('e\u0301') && !r.style?.bold)).toBe(true);
    expect(runs.some((r) => r.text.includes('B') && r.style?.bold)).toBe(true);
    expect(runs.some((r) => r.text.includes('👩‍🔬') && !r.style?.italic)).toBe(true);
    expect(runs.some((r) => r.text.includes('I') && r.style?.italic)).toBe(true);
  }
);
