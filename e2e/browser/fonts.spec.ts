/**
 * Font loading on the e2e page (mermaid-js/mermaid-v13#1692, D895, D929): Arimo (400 and 700,
 * normal and italic) and Recursive Variable are loaded before any fixture is rendered or
 * photographed, and rendered labels actually draw in the theme's first font rather than falling
 * through to Liberation Sans or Arial.
 */
import { expect, test, type Page } from '@playwright/test';
import { mermaidUrl } from '../helpers/util.ts';
import { openHarness } from './page.ts';

const FONT_FACES = [
  '16px Arimo',
  '700 16px Arimo',
  'italic 400 16px Arimo',
  'italic 700 16px Arimo',
  '16px "Recursive Variable"',
  '600 16px "Recursive Variable"',
] as const;

interface PlatformFont {
  familyName: string;
  isCustomFont: boolean;
  glyphCount: number;
}

/** Uses CDP to ask Blink which platform font actually shaped the glyphs of `selector`. */
async function platformFontsFor(page: Page, selector: string): Promise<PlatformFont[]> {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    if (!nodeId) throw new Error(`No element matched ${selector}`);
    const { fonts } = (await cdp.send('CSS.getPlatformFontsForNode', { nodeId })) as {
      fonts: PlatformFont[];
    };
    return fonts;
  } finally {
    await cdp.detach();
  }
}

/**
 * `document.fonts.check(...)` is vacuously true when no `@font-face` exists, so assert both
 * `check()` and that loaded Arimo (400/700 normal/italic) and Recursive Variable faces are present.
 */
async function assertFontsLoaded(page: Page): Promise<void> {
  const { checks, arimoKeys, recursiveLoaded } = await page.evaluate(
    (faces) => {
      const strip = (s: string) => s.replace(/^["']|["']$/g, '');
      const loaded = [...document.fonts].filter((f) => f.status === 'loaded');
      const arimo = loaded
        .filter((f) => strip(f.family) === 'Arimo')
        .map((f) => `${f.style}:${f.weight}`);
      const recursive = loaded.some((f) => strip(f.family) === 'Recursive Variable');
      return {
        checks: faces.map((f) => document.fonts.check(f)),
        arimoKeys: [...new Set(arimo)].sort(),
        recursiveLoaded: recursive,
      };
    },
    [...FONT_FACES]
  );
  expect(checks).toEqual(FONT_FACES.map(() => true));
  expect(arimoKeys).toEqual(['italic:400', 'italic:700', 'normal:400', 'normal:700']);
  expect(recursiveLoaded).toBe(true);
}

test('Arimo and Recursive Variable are loaded before any fixture is photographed on e2e.html', async ({
  page,
}) => {
  await page.goto(mermaidUrl('flowchart LR\n  A[Alpha] --> B[Beta]', {}, false));
  await page.waitForFunction(() => window.rendered === true);
  await assertFontsLoaded(page);
});

/**
 * Renders a flowchart in `theme` and asserts which font its first node label draws in: `family`
 * is the CSS name, `platformName` how Blink names the font file (Recursive's variable file calls
 * itself "Recursive Sans Linear …").
 */
async function assertLabelDrawsIn(
  page: Page,
  theme: string,
  family: string,
  platformName: RegExp
): Promise<void> {
  await page.goto(mermaidUrl('flowchart LR\n  A[Alpha] --> B[Beta]', { theme }, false));
  await page.waitForFunction(() => window.rendered === true);

  const fontFamily = await page.evaluate(() => {
    const label = document.querySelector('#block svg .node text');
    if (!label) throw new Error('No rendered node text');
    return getComputedStyle(label).fontFamily;
  });
  expect(
    fontFamily
      .split(',')[0]
      ?.trim()
      .replace(/^["']|["']$/g, '')
  ).toBe(family);

  const used = await platformFontsFor(page, '#block svg .node text');
  expect(used.length).toBeGreaterThan(0);
  expect(used[0]?.familyName).toMatch(platformName);
  expect(used[0]?.isCustomFont).toBe(true);
}

test('a rendered label draws in Arimo (not Liberation Sans or Arial)', async ({ page }) => {
  await assertLabelDrawsIn(page, 'default', 'Arimo', /^Arimo$/);
});

test('a rendered label in a redux theme draws in Recursive (D929)', async ({ page }) => {
  await assertLabelDrawsIn(page, 'redux', 'Recursive Variable', /^Recursive /);
});

test('openHarness waits for Arimo and Recursive Variable before exposing window.v13', async ({
  page,
}) => {
  await openHarness(page);
  await assertFontsLoaded(page);
});

test('a font load failure records window.renderError and signals window.rendered', async ({
  page,
}) => {
  const pageErrors: Error[] = [];
  page.on('pageerror', (err) => pageErrors.push(err));
  await page.route('**/fonts/arimo-*.woff*', (route) => route.abort());

  await page.goto(mermaidUrl('flowchart LR\n  A[Alpha] --> B[Beta]', {}, false));
  await page.waitForFunction(() => window.rendered === true);

  const renderError = await page.evaluate(() => window.renderError);
  expect(renderError).toBeTruthy();
  expect(pageErrors).toEqual([]);
});

declare global {
  interface Window {
    rendered?: boolean;
    renderError?: string;
  }
}
