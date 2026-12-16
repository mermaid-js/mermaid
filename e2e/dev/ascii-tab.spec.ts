/**
 * The ASCII tab (#9310): the SVG beside the text output of the same diagram, with charset,
 * padding and max-width controls kept in the URL. It asserts behaviour, not pixels. Which types
 * have text output is conformance's business, so this spec uses only a flowchart.
 */
import { expect, test, type Page } from '@playwright/test';
import { startExplorerServer, type ExplorerServer } from './explorer-server.ts';

const FILES = {
  'a/flow.mmd': 'flowchart LR\n  A[Alpha] --> B[Beta]\n',
};

let explorer: ExplorerServer;

test.beforeAll(async () => {
  explorer = await startExplorerServer(FILES);
});

test.afterAll(async () => {
  await explorer.close();
});

const tab = (page: Page) => page.locator('dev-tab-ascii');
const text = (page: Page) => tab(page).locator('[data-ascii-text]');

test('shows the text output beside the SVG and follows the charset control', async ({ page }) => {
  await page.goto(`${explorer.url('a/flow.mmd')}&tab=ascii`);
  await expect(tab(page).locator('.canvas > svg')).toContainText('Alpha');
  await expect(text(page)).toContainText('Alpha');
  // The default charset is unicode: box-drawing characters.
  await expect(text(page)).toContainText('┌');
  await expect(tab(page).locator('[data-ascii-summary]')).toHaveText(/^\d+ × \d+ · \d+ warnings?$/);

  const charset = tab(page).locator('sl-select[data-setting="asciiCharset"]');
  await charset.click();
  await charset.locator('sl-option[value="ascii"]').click();
  await expect(text(page)).toContainText('+');
  await expect(text(page)).not.toContainText('┌');
  expect(new URL(page.url()).searchParams.get('asciiCharset')).toBe('ascii');

  await page.reload();
  await expect(text(page)).toContainText('Alpha');
  await expect(text(page)).not.toContainText('┌');
});
