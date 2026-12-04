import { expect, test } from '@playwright/test';
import { diagramSvg, renderGraph } from '../../../helpers/util.ts';

const shapes = ['doc', 'docs', 'flag', 'lin-doc', 'tag-doc'];
const graph = [
  'flowchart TD',
  ...shapes.flatMap((shape, i) =>
    [18, 30].map(
      (words) => `n${i}_${words}@{shape: ${shape}, label: "${'Long text '.repeat(words).trim()}"}`
    )
  ),
].join('\n');

for (const look of ['classic', 'neo'] as const) {
  test(`document waves stop growing with wrapped labels in the ${look} look`, async ({
    page,
  }, testInfo) => {
    await renderGraph(page, testInfo, graph, {
      look,
      flowchart: { wrappingWidth: 120 },
      screenshot: false,
    });
    const svg = diagramSvg(page);
    for (const [i, shape] of shapes.entries()) {
      const measure = (words: number) =>
        svg.locator(`g.node[id*="-n${i}_${words}-"]`).evaluate((node) => {
          const outline = node.querySelector<SVGGraphicsElement>('.basic')!.getBBox();
          const label = node.querySelector<SVGGraphicsElement>('g.label')!.getBBox();
          return {
            width: outline.width,
            labelHeight: label.height,
            decoration: outline.height - label.height,
          };
        });
      const shorter = await measure(18);
      const taller = await measure(30);
      expect(taller.width, shape).toBeCloseTo(shorter.width);
      expect(taller.labelHeight, shape).toBeGreaterThan(shorter.labelHeight);
      expect(taller.decoration, shape).toBeCloseTo(shorter.decoration, 0);
    }
  });
}
