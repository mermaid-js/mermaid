import { expect, test } from '@playwright/test';
import { diagramSvg, renderGraph } from '../../../helpers/util.ts';

test('wrapped labels do not keep increasing the height of document waves', async ({
  page,
}, testInfo) => {
  const shapes = ['doc', 'docs', 'flag', 'lin-doc', 'tag-doc'];
  const nodes = shapes.flatMap((shape, i) =>
    [12, 24].map(
      (lines) =>
        `n${i}x${lines}@{ shape: ${shape}, label: "${Array(lines).fill('Same width').join('<br/>')}" }`
    )
  );
  await renderGraph(page, testInfo, `flowchart LR\n${nodes.join('\n')}`, { screenshot: false });
  const svg = diagramSvg(page);
  for (const i of shapes.keys()) {
    const extraHeight = await Promise.all(
      [12, 24].map((lines) =>
        svg.locator(`.node[id*="n${i}x${lines}-"]`).evaluate((node) => {
          const outline = node.querySelector<SVGGElement>('.label-container')!;
          const label = node.querySelector<SVGGElement>('.label')!;
          return outline.getBBox().height - label.getBBox().height;
        })
      )
    );
    expect(Math.abs(extraHeight[1] - extraHeight[0]), shapes[i]).toBeLessThan(1);
  }
});
