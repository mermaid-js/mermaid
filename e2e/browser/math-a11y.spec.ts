/**
 * Math formulas rendered by `@mermaid-js/plugin-math` expose their TeX source to assistive
 * technology via `role="math"` and `aria-label` (mermaid-js/mermaid#9224, R-A11Y-2, D932).
 */
import { expect, test } from '@playwright/test';
import { openHarness } from './page.ts';

test('exposes math formulas in the browser accessibility tree (#9224)', async ({ page }) => {
  await openHarness(page);
  await page.evaluate(() =>
    window.v13.mount('flowchart LR\n  A["$$x^2 + y^2 = z^2$$"] --> B["$$\\frac{a}{b}$$"]')
  );
  await expect(page.locator('.diagram svg')).toMatchAriaSnapshot(String.raw`
    - img:
      - math "x^2 + y^2 = z^2"
      - 'math "\\frac{a}{b}"'
  `);
});

test('keeps text and math formulas reachable in a mixed label (#9224)', async ({ page }) => {
  await openHarness(page);
  await page.evaluate(() => window.v13.mount('flowchart LR\n  A["Text and $$\\sqrt{n}$$ math"]'));
  // Known gap (mermaid-js/mermaid#9293, D932): `writeBoxed` emits all `<tspan>`s before inline
  // `<g>` boxes, so the formula follows the text here rather than interleaving in reading order.
  await expect(page.locator('.diagram svg')).toMatchAriaSnapshot(String.raw`
    - img:
      - text: Text and math
      - 'math "\\sqrt{n}"'
  `);
});

test('does not duplicate CJK fallback text inside a math formula (#9224)', async ({ page }) => {
  await openHarness(page);
  await page.evaluate(() => window.v13.mount('flowchart LR\n  A["$$\\text{日本} + x$$"]'));
  await expect(page.locator('.diagram svg')).toMatchAriaSnapshot(String.raw`
    - img:
      - 'math "\\text{日本} + x"'
  `);
});
