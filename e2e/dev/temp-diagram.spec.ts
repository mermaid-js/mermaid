/**
 * Temporary (unsaved) diagram mode (mermaid-js/mermaid#9143): accessible via the "Temp diagram"
 * header button or `/dev/?temp=1`, opens in the Editor tab, persists drafts in localStorage across
 * reloads and Back navigation (without a discard prompt), supports Reset, works across all four
 * tabs, and saves via a folder + filename picker dialog without overwriting existing files.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { startExplorerServer, type ExplorerServer } from './explorer-server.ts';

const FILES = {
  'dev-diagrams/existing.mmd': 'flowchart LR\n  Existing --> Node\n',
  'other/sub/sample.mmd': 'flowchart LR\n  Sample --> End\n',
};

let explorer: ExplorerServer;

test.beforeEach(async () => {
  explorer = await startExplorerServer(FILES);
});

test.afterEach(async () => {
  await explorer.close();
});

const editor = (page: Page) => page.locator('dev-tab-editor .cm-content');
const previewSvg = (page: Page) => page.locator('dev-tab-editor .canvas > svg');
const diagramSvg = (page: Page) => page.locator('dev-tab-diagram .canvas > svg');
const saveDialog = (page: Page) => page.locator('dev-save-dialog sl-dialog[data-role="save-dialog"]');

async function replaceText(page: Page, text: string): Promise<void> {
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(text);
}

test('Temp diagram button opens Editor with starter diagram and Prev/Next disabled', async ({
  page,
}) => {
  await page.goto(`${explorer.origin}/dev/`);
  await page.locator('dev-file-explorer sl-button[data-action="temp-diagram"]').click();

  expect(new URL(page.url()).searchParams.get('temp')).toBe('1');
  await expect(page.locator('dev-tab-editor')).toHaveAttribute('active', '');
  await expect(editor(page)).toContainText('Start');
  await expect(previewSvg(page)).toContainText('Start');
  await expect(page.locator('sl-button[data-nav="prev"]')).toHaveAttribute('disabled', '');
  await expect(page.locator('sl-button[data-nav="next"]')).toHaveAttribute('disabled', '');
  await expect(page.locator('dev-tab-editor [data-status]')).toHaveAttribute('data-status', 'temp');
});

test('Temp diagram button opens in Editor even after returning Back from Compare tab', async ({
  page,
}) => {
  await page.goto(`${explorer.url('dev-diagrams/existing.mmd')}&tab=compare`);
  await expect(page.locator('dev-tab-compare')).toHaveAttribute('active', '');
  await page.locator('dev-diagram-viewer sl-button', { hasText: 'Back' }).click();
  await expect(page.locator('dev-file-explorer')).toBeVisible();

  await page.locator('dev-file-explorer sl-button[data-action="temp-diagram"]').click();
  await expect(page.locator('dev-tab-editor')).toHaveAttribute('active', '');
  expect(new URL(page.url()).searchParams.get('tab')).toBeNull();
});

test('direct /dev/?temp=1 persists draft across reload and Back, and Reset clears it', async ({
  page,
}) => {
  await page.goto(`${explorer.origin}/dev/?temp=1`);
  await expect(previewSvg(page)).toContainText('Start');

  const draft = 'flowchart LR\n  DraftA[My Draft] --> DraftB\n';
  await replaceText(page, draft);
  await expect(previewSvg(page)).toContainText('My Draft');

  // Survives a full page reload.
  await page.reload();
  await expect(editor(page)).toContainText('My Draft');
  await expect(previewSvg(page)).toContainText('My Draft');

  // Clicking Back returns silently (no confirm prompt) and keeps the draft for next time.
  let prompted = false;
  page.on('dialog', (d) => {
    prompted = true;
    void d.dismiss();
  });
  await page.locator('dev-diagram-viewer sl-button', { hasText: 'Back' }).click();
  await expect(page.locator('dev-file-explorer')).toBeVisible();
  expect(prompted).toBe(false);

  await page.locator('dev-file-explorer sl-button[data-action="temp-diagram"]').click();
  await expect(editor(page)).toContainText('My Draft');

  // Reset restores the starter diagram.
  await page.locator('dev-tab-editor sl-button[data-action="reset"]').click();
  await expect(editor(page)).toContainText('Start');
  await expect(previewSvg(page)).toContainText('Start');
});

test('works across Diagram, Editor, Profile, and Compare tabs', async ({ page }) => {
  await page.goto(`${explorer.origin}/dev/?temp=1`);
  await replaceText(page, 'flowchart LR\n  Scratch[Scratchpad] --> Out\n');
  await expect(previewSvg(page)).toContainText('Scratchpad');

  // Diagram tab (Mod-s also opens the Save dialog from non-Editor tabs in temp mode)
  await page.locator('sl-tab[panel="diagram"]').click();
  await expect(diagramSvg(page)).toContainText('Scratchpad');
  await page.keyboard.press('ControlOrMeta+s');
  await expect(saveDialog(page)).toHaveAttribute('open', '');
  await saveDialog(page).locator('sl-button', { hasText: 'Cancel' }).click();
  await expect(saveDialog(page)).not.toHaveAttribute('open', '');

  // Profile tab (runs on single temporary diagram even if localStorage previously had folder scope)
  await page.evaluate(() => localStorage.setItem('devExplorer.profile.scope', 'folder'));
  await page.locator('sl-tab[panel="profile"]').click();
  const profileTab = page.locator('dev-tab-profile');
  await expect(profileTab.locator('sl-select[data-profile="scope"]')).toHaveAttribute(
    'disabled',
    ''
  );
  await profileTab.locator('sl-input[data-profile="iterations"]').evaluate((el) => {
    (el as HTMLElement & { value: string }).value = '2';
    el.dispatchEvent(new Event('sl-change', { bubbles: true, composed: true }));
  });
  await profileTab.locator('sl-button[data-profile="run"]').click();
  await expect(profileTab.locator('table.stages')).toBeVisible({ timeout: 30_000 });
  await expect(profileTab.locator('table.files')).toHaveCount(0);

  // Compare tab (v13 dev right pane renders the unsaved text)
  await page.locator('sl-tab[panel="compare"]').click();
  const rightSvg = page
    .locator('dev-tab-compare iframe[data-side="right"]')
    .contentFrame()
    .locator('#svg-host svg');
  await expect(rightSvg).toContainText('Scratchpad');
});

test('Save / Mod-s opens folder picker, refuses overwrite, and transitions to saved file', async ({
  page,
}) => {
  // Launch from subfolder `other/sub` so Save defaults to that folder.
  await page.goto(`${explorer.origin}/dev/?path=other/sub`);
  await page.locator('dev-file-explorer sl-button[data-action="temp-diagram"]').click();

  const text = 'flowchart LR\n  SavedNode[Saved From Temp] --> End\n';
  await replaceText(page, text);
  await expect(previewSvg(page)).toContainText('Saved From Temp');

  // Mod-s opens the Save dialog with `other/sub` pre-selected.
  await page.keyboard.press('ControlOrMeta+s');
  await expect(saveDialog(page)).toHaveAttribute('open', '');
  await expect(page.locator('dev-save-dialog sl-select[data-save="folder"]')).toHaveJSProperty(
    'value',
    'other/sub'
  );

  // Switch folder to `dev-diagrams` and try an existing filename: refused without overwrite.
  await page.locator('dev-save-dialog sl-select[data-save="folder"]').evaluate((el) => {
    (el as HTMLElement & { value: string }).value = 'dev-diagrams';
    el.dispatchEvent(new Event('sl-change', { bubbles: true, composed: true }));
  });
  await page.locator('dev-save-dialog sl-input[data-save="filename"] input').fill('existing');
  await page.locator('dev-save-dialog sl-button[data-save="submit"]').click();
  await expect(page.locator('dev-save-dialog [data-save="error"]')).toContainText(
    'already exists'
  );
  expect(readFileSync(explorer.path('dev-diagrams/existing.mmd'), 'utf8')).toBe(
    FILES['dev-diagrams/existing.mmd']
  );

  // Save into a new subfolder with a new name: succeeds and transitions to file-backed mode.
  await page.locator('dev-save-dialog sl-input[data-save="subfolder"] input').fill('notes');
  await page.locator('dev-save-dialog sl-input[data-save="filename"] input').fill('brand-new');
  await page.locator('dev-save-dialog sl-button[data-save="submit"]').click();

  await expect(saveDialog(page)).not.toHaveAttribute('open', '');
  const expectedFile = 'dev-diagrams/notes/brand-new.mmd';
  await expect
    .poll(() => new URL(page.url()).searchParams.get('file'))
    .toBe(expectedFile);
  expect(new URL(page.url()).searchParams.get('temp')).toBeNull();
  await expect(page.locator('dev-tab-editor')).toHaveAttribute('active', '');
  await expect(page.locator('.current-file')).toHaveText(expectedFile);
  await expect(page.locator('dev-tab-editor [data-status]')).toHaveAttribute('data-status', 'saved');
  expect(readFileSync(explorer.path(expectedFile), 'utf8')).toBe(text);
});
