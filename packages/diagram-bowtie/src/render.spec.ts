import { describe, expect, it } from 'vitest';
import { bowtieFixture } from './bowtie.fixtures.ts';
import { renderBowtieForTest } from './testing.ts';

describe('Bowtie layout and SVG', () => {
  it('draws each declaration once and retains accessible names and AST mappings', async () => {
    const { svg, layout, warnings } = await renderBowtieForTest(bowtieFixture());
    expect(warnings).toEqual([]);
    expect(layout.boxes).toHaveLength(6);
    expect(svg).toContain('mermaid-bowtie');
    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-labelledby=');
    expect(svg).toContain('aria-describedby=');
    expect(svg).toContain('data-ast="n:TOP"');
    expect(svg).toContain('Notification barriers');
  });

  it('keeps ordered controls distinct, all boxes in bounds and no boxes overlapping', async () => {
    const { layout } = await renderBowtieForTest(bowtieFixture('independent'));
    for (const box of layout.boxes) {
      expect([box.x, box.y, box.width, box.height].every(Number.isFinite)).toBe(true);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(layout.width);
      expect(box.y + box.height).toBeLessThanOrEqual(layout.height);
      for (const other of layout.boxes) {
        if (other === box) continue;
        const overlap =
          box.x < other.x + other.width &&
          other.x < box.x + box.width &&
          box.y < other.y + other.height &&
          other.y < box.y + box.height;
        expect(overlap).toBe(false);
      }
    }
    const check = layout.boxes.find((box) => box.node.id === 'CHECK')!;
    const confirm = layout.boxes.find((box) => box.node.id === 'CONFIRM')!;
    expect(check.x + check.width).toBeLessThan(confirm.x);
    expect(check.label.lines.length).toBeGreaterThan(1);
  });

  it('is deterministic and uses the provided theme', async () => {
    const source = bowtieFixture();
    const first = await renderBowtieForTest(source);
    const second = await renderBowtieForTest(source);
    const dark = await renderBowtieForTest(source, { config: { theme: 'dark' } });
    expect(first.svg).toBe(second.svg);
    expect(dark.svg).not.toBe(first.svg);
    expect(dark.warnings).toEqual([]);
  });

  it('provides an accessible reading alternative when accessibility text is omitted', async () => {
    const source = bowtieFixture()
      .replace(/^accTitle:.*\n/m, '')
      .replace(/accDescr \{[^}]*\}\n/, '');
    const { svg } = await renderBowtieForTest(source);
    expect(svg).toContain('aria-labelledby=');
    expect(svg).toContain('aria-describedby=');
    expect(svg).toContain(
      'Threat path: Threat (T): Routing mismatch; then Preventive barrier (P): Validate the route; then Top event (TOP): Notification unavailable at review.'
    );
    expect(svg).toContain('Preventive barrier (P): Validate the route');
  });

  it('uses the reading alternative when supplied accessibility text is whitespace only', async () => {
    const source = bowtieFixture()
      .replace(/^accTitle:.*\n/m, 'accTitle: "   "\n')
      .replace(/accDescr \{[^}]*\}\n/, 'accDescr: "   "\n');
    const { svg } = await renderBowtieForTest(source);
    expect(svg).toContain('aria-labelledby=');
    expect(svg).toContain('aria-describedby=');
    expect(svg).toContain('Threat (T): Routing mismatch');
  });

  it.each([
    ['labels', 'title **bold** _ital_', 'hazard **bold** _ital_', 'threat a `code` b'],
    ['labelsCompat', 'title bold ital', 'hazard bold ital', 'threat a code b'],
  ] as const)(
    'reads formatted accessibility labels consistently in %s',
    async (name, title, hazard, threat) => {
      const source = bowtieFixture(name);
      const { svg } = await renderBowtieForTest(source);
      const description = /<desc\b[^>]*>([^]*?)<\/desc>/.exec(svg)?.[1];
      expect(svg).toContain(`>${title}</title>`);
      expect(svg).toContain(`<title>Hazard context (H): ${hazard}</title>`);
      expect(svg).toContain(`<title>Threat (T): ${threat}</title>`);
      expect(svg).toContain('<title>Preventive barrier (P): preventive bold ital next H2O</title>');
      expect(description).toContain(`Hazard context (H): ${hazard}`);
      expect(description).toContain(
        `Threat path: Threat (T): ${threat}; then Preventive barrier (P): preventive bold ital next H2O; then Top event (TOP): top bold ital.`
      );
      expect(description).toContain('Mitigative barrier (M): mitigative one two');
    }
  );

  it('retains literal tags and complete unbroken words in the reading alternative', async () => {
    const word = 'ContinuousRoutingIdentifier'.repeat(10);
    const label = `<unknown>${word}</unknown>`;
    const source = bowtieFixture()
      .replace(/^accTitle:.*\n/m, '')
      .replace(/accDescr \{[^}]*\}\n/, '')
      .replace('"Validate the route"', JSON.stringify(label));
    const { svg } = await renderBowtieForTest(source);
    const readable = `Preventive barrier (P): &lt;unknown&gt;${word}&lt;/unknown&gt;`;
    expect(svg).toContain(`<title>${readable}</title>`);
    expect(/<desc\b[^>]*>([^]*?)<\/desc>/.exec(svg)?.[1]).toContain(readable);
  });

  it('does not render structurally invalid input through the render pipeline', async () => {
    await expect(
      renderBowtieForTest(bowtieFixture().replace('threatPath T --> P', 'threatPath T --> M'))
    ).rejects.toThrow();
  });
});
