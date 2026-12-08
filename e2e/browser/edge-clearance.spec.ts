import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { fixturePath } from '../helpers/mmd-snapshots.ts';
import { openHarness } from './page.ts';

const diamond = readFileSync(
  fixturePath('flowchart/nightly-check/layered/curve-beside-diamond.mmd'),
  'utf8'
);
const note = readFileSync(
  fixturePath('state-diagram-v2/nightly-check/transition-beside-note.mmd'),
  'utf8'
);
const cases = [
  ...['basis', 'linear', 'default'].map((curve) => ({
    name: curve + ' edge beside a diamond',
    code:
      curve === 'default'
        ? diamond.slice(diamond.indexOf('flowchart TD'))
        : diamond.replace('curve: basis', 'curve: ' + curve),
    edge: '[data-ast="e:N7>N9"] path',
    obstacle: '[data-id="N6"] polygon',
  })),
  {
    name: 'transition beside a note',
    code: note,
    edge: '[data-ast="e:S3>S6"] path',
    obstacle: '[data-id="note:1"] rect',
  },
];

for (const example of cases) {
  test(example.name, async ({ page }) => {
    await openHarness(page);
    const enters = await page.evaluate(async ({ code, edge, obstacle }) => {
      const { div } = await window.v13.mount(code);
      const path = div.querySelector<SVGPathElement>(edge)!;
      const shape = div.querySelector<SVGGeometryElement>(obstacle)!;
      const toShape = shape.getScreenCTM()!.inverse().multiply(path.getScreenCTM()!);
      const length = path.getTotalLength();
      for (let at = 0; at <= length; at++) {
        const point = path.getPointAtLength(at).matrixTransform(toShape);
        if (shape.isPointInFill(point) || shape.isPointInStroke(point)) return true;
      }
      return false;
    }, example);
    expect(enters).toBe(false);
  });
}
