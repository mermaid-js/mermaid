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

test('reads text and math formulas in reading order in a mixed label (#9224, #9293)', async ({
  page,
}) => {
  await openHarness(page);
  await page.evaluate(() => window.v13.mount('flowchart LR\n  A["Text and $$\\sqrt{n}$$ math"]'));
  await expect(page.locator('.diagram svg')).toMatchAriaSnapshot(String.raw`
    - img:
      - text: Text and
      - 'math "\\sqrt{n}"'
      - text: math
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
