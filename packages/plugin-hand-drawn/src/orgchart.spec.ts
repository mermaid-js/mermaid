import { createMermaid } from 'mermaid';
import { describe, expect, it } from 'vitest';
import { handDrawn } from './index.ts';

describe('organization chart hand-drawn look', () => {
  it('sketches node boxes and connectors without changing labels or bounds', async () => {
    const mermaid = createMermaid();
    mermaid.initialize({ deterministic: true });
    await mermaid.registerPlugins([handDrawn]);
    const chart = 'orgchart-beta\n  CEO\n    staff Advisor\n    Engineer';
    const plain = await mermaid.render('org', chart);
    const sketch = await mermaid.render('org', `---\nconfig:\n  look: handDrawn\n---\n${chart}`);
    const section = await mermaid.render(
      'org',
      `---\nconfig:\n  orgchart:\n    look: handDrawn\n---\n${chart}`
    );
    expect(sketch.warnings).toEqual([]);
    expect(section.warnings).toEqual([]);
    expect(section.svg).toBe(sketch.svg);
    expect(plain.svg).toContain('<rect');
    expect(sketch.svg).not.toContain('<rect');
    expect(sketch.svg).not.toContain('<line');
    expect(sketch.svg).toContain('>Advisor</text>');
    expect(/viewBox="[^"]*"/.exec(sketch.svg)?.[0]).toBe(/viewBox="[^"]*"/.exec(plain.svg)?.[0]);
  });
});
