import { expect, test } from '@playwright/test';
import { diagramSvg, renderGraph } from '../../../helpers/util.js';

for (const look of ['classic', 'neo'] as const) {
  test(`uses individual sequence font sizes with the ${look} look`, async ({ page }, testInfo) => {
    await renderGraph(
      page,
      testInfo,
      `sequenceDiagram
        participant Alice
        participant Bob
        Alice->>Bob: Message
        Note right of Bob: Note`,
      {
        look,
        screenshot: false,
        sequence: { actorFontSize: 24, messageFontSize: 20, noteFontSize: 12 },
      }
    );

    const svg = diagramSvg(page);
    await expect(svg.locator('text.actor').first()).toHaveCSS('font-size', '24px');
    await expect(svg.locator('.messageText')).toHaveCSS('font-size', '20px');
    await expect(svg.locator('.noteText')).toHaveCSS('font-size', '12px');
  });
}
