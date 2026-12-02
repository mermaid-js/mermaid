import { expect, test } from '@playwright/test';
import { diagramSvg, renderGraph } from '../../../helpers/util.js';

for (const layout of ['dagre', 'elk']) {
  for (const look of ['classic', 'neo', 'handDrawn'] as const) {
    test(`keeps a choice label and its connections with ${layout} and ${look}`, async ({
      page,
    }, testInfo) => {
      await renderGraph(
        page,
        testInfo,
        `stateDiagram-v2
          state "Some::call()" as one &lt;&lt;choice&gt;&gt;
          state "Other::call()" as two
          one --> two`,
        { layout, look, screenshot: false }
      );
      const svg = diagramSvg(page);
      const nodes = svg.locator('g.node, g.rough-node');
      await expect(nodes).toHaveCount(2);
      await expect(nodes.filter({ hasText: 'Some::call()' })).toHaveCount(1);
      await expect(nodes.filter({ hasText: 'Other::call()' })).toHaveCount(1);
      await expect(svg.locator('.edgePaths path')).toHaveCount(1);
    });
  }
}

test('keeps an unlabeled choice small and empty', async ({ page }, testInfo) => {
  await renderGraph(
    page,
    testInfo,
    `stateDiagram-v2
      state decision &lt;&lt;choice&gt;&gt;
      decision --> Done`,
    { layout: 'dagre', look: 'classic', screenshot: false }
  );
  const choice = diagramSvg(page).locator('g.node[id*="-decision-"]');
  await expect(choice).toHaveText('');
  const size = await choice.evaluate((node: SVGGraphicsElement) => {
    const { width, height } = node.getBBox();
    return { width, height };
  });
  expect(size.width).toBeCloseTo(28);
  expect(size.height).toBeCloseTo(28);
});
