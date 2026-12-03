import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { renderGraph } from '../../../helpers/util.ts';

test('keeps milestone dependencies in the rendered January-February range', async ({
  page,
}, testInfo) => {
  await page.clock.install({ time: new Date('1010-10-10') });
  const graph = readFileSync(
    new URL(
      '../../../diagrams/gantt/nightly-check/should-handle-multiple-dependencies-syntax-with-after-and-until.mmd',
      import.meta.url
    ),
    'utf8'
  );
  await renderGraph(page, testInfo, graph, { screenshot: false });
  const project = page.locator('svg rect[id$="-projectB"]');
  const box = await project.boundingBox();
  expect(box.width).toBeGreaterThan(20);
  const ticks = await page.locator('svg .tick text').allTextContents();
  expect(ticks.some((text) => text.endsWith('/02'))).toBe(true);
});
