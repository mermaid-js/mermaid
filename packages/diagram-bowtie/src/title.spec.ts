import { describe, expect, it } from 'vitest';
import { inlineSpans } from '@mermaid-js/core/text';
import { bowtieFixture } from './bowtie.fixtures.ts';
import { BOWTIE_METRICS } from './layout.ts';
import { renderBowtieForTest } from './testing.ts';

describe('Bowtie title bounds', () => {
  it('fits an oversized inline title and centers the unchanged asymmetric diagram beneath it', async () => {
    const source = bowtieFixture('wideTitle');
    const inline = inlineSpans([], () => {}, 'svg', undefined, [], { image: 'strict' });
    const { layout, svg } = await renderBowtieForTest(source, { inline });
    const { layout: ordinary } = await renderBowtieForTest(
      source.replace(/^title .*/m, 'title "Wide title"'),
      { inline }
    );
    const title = layout.title!;
    expect(svg).toMatch(/<image[^>]*width="4000"/);
    expect(title.width).toBe(4000);
    expect((layout.width - title.width) / 2).toBeGreaterThanOrEqual(BOWTIE_METRICS.padding);
    expect(BOWTIE_METRICS.padding + title.height).toBeLessThanOrEqual(layout.height);
    const offset = (layout.width - ordinary.width) / 2;
    expect(offset).toBeGreaterThan(0);
    for (const [index, box] of layout.boxes.entries()) {
      const before = ordinary.boxes[index]!;
      expect(box.node.id).toBe(before.node.id);
      expect(box.width).toBe(before.width);
      expect(box.x).toBeCloseTo(before.x + offset, 9);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(layout.width);
      expect(box.y + box.height).toBeLessThanOrEqual(layout.height);
    }
    for (const [index, link] of layout.links.entries()) {
      expect(link.bend).toBeCloseTo(ordinary.links[index]!.bend + offset, 9);
      expect(link.from).toBe(layout.boxes.find((box) => box.node.id === link.from.node.id));
      expect(link.to).toBe(layout.boxes.find((box) => box.node.id === link.to.node.id));
    }
    expect(layout.hazard).toBe(layout.boxes.find((box) => box.node.kind === 'hazard'));
    expect(layout.top).toBe(layout.boxes.find((box) => box.node.kind === 'topEvent'));
  });
});
