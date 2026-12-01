import { expect, test } from '@playwright/test';
import { diagramSvg, renderGraph } from '../../../helpers/util.js';

const diagram = (databaseLabel = 'Database') => `architecture-beta
  group api(cloud)[API]
  service server(server)[Server] in api
  service db(database)[${databaseLabel}] in api
  service storage1(disk)[Storage] in api
  service storage2(disk)[Storage] in api
  server:R -- L:db
  server:B -- T:storage1
  db:B -- T:storage2`;

for (const { theme, background, fill } of [
  { theme: 'default', background: undefined, fill: 'rgb(255, 255, 255)' },
  { theme: 'dark', background: undefined, fill: 'rgb(51, 51, 51)' },
  { theme: 'base', background: '#0c2238', fill: 'rgb(12, 34, 56)' },
] as const) {
  test(`uses the ${theme} theme background for architecture labels`, async ({ page }, testInfo) => {
    await renderGraph(page, testInfo, diagram(), {
      theme,
      themeVariables: background ? { background } : undefined,
      architecture: { seed: 1 },
      screenshot: false,
    });
    const labels = diagramSvg(page).locator('.architecture-service-label');
    await expect(labels).toHaveCount(4);
    for (const label of await labels.all()) {
      const rect = label.locator('rect.background');
      await expect(rect).toHaveCSS('fill', fill);
      await expect(rect).toHaveCSS('fill-opacity', '1');
      const coversText = await label.evaluate((element) => {
        const text = element.querySelector<SVGGraphicsElement>('text')!.getBBox();
        const background = element.querySelector<SVGGraphicsElement>('rect.background')!.getBBox();
        return (
          background.x < text.x &&
          background.y < text.y &&
          background.x + background.width > text.x + text.width &&
          background.y + background.height > text.y + text.height
        );
      });
      expect(coversText).toBe(true);
    }
  });
}

test('covers every line of a wrapped architecture label', async ({ page }, testInfo) => {
  await renderGraph(page, testInfo, diagram('Database with a longer label'), {
    architecture: { seed: 1 },
    screenshot: false,
  });
  const label = diagramSvg(page)
    .locator('.architecture-service-label')
    .filter({ hasText: 'Database' });
  const heights = await label.evaluate((element) => ({
    text: element.querySelector<SVGGraphicsElement>('text')!.getBBox().height,
    background: element.querySelector<SVGGraphicsElement>('rect.background')!.getBBox().height,
  }));
  expect(heights.text).toBeGreaterThan(30);
  expect(heights.background).toBeGreaterThan(heights.text);
});
