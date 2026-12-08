import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { fixturePath } from '../helpers/mmd-snapshots.ts';
import { openHarness } from './page.ts';

const source = readFileSync(
  fixturePath('state-diagram-v2/nightly-check/transitions-into-composite.mmd'),
  'utf8'
);

test('transitions to an enclosing composite clear its child and reach their own labels', async ({
  page,
}) => {
  await openHarness(page);
  const routes = await page.evaluate(async (code) => {
    const { div } = await window.v13.mount(code);
    const child = div.querySelector<SVGRectElement>('[data-id="T4"] rect')!;
    return ['A1', 'A3'].map((member) => {
      const edge = div.querySelector<SVGGElement>(`[data-ast="e:${member}>Target"]`)!;
      const path = edge.querySelector('path')!;
      const label = div.querySelector<SVGRectElement>(
        `g.edgeLabels [data-id="${edge.dataset.id}"] rect`
      )!;
      const toChild = child.getScreenCTM()!.inverse().multiply(path.getScreenCTM()!);
      const toLabel = label.getScreenCTM()!.inverse().multiply(path.getScreenCTM()!);
      const box = label.getBBox();
      let intersectsChild = false;
      let distance = Infinity;
      const length = path.getTotalLength();
      for (let d = 0; d <= length; d++) {
        const point = path.getPointAtLength(d);
        const local = point.matrixTransform(toChild);
        intersectsChild ||= child.isPointInFill(local) || child.isPointInStroke(local);
        const { x, y } = point.matrixTransform(toLabel);
        distance = Math.min(
          distance,
          Math.hypot(
            Math.max(box.x - x, 0, x - box.x - box.width),
            Math.max(box.y - y, 0, y - box.y - box.height)
          )
        );
      }
      return { member, intersectsChild, distance };
    });
  }, source);
  for (const route of routes) {
    expect(route.intersectsChild, route.member).toBe(false);
    expect(route.distance, route.member).toBeLessThan(0.1);
  }
});
