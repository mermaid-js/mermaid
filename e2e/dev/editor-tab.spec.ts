/**
 * The Editor tab (`dev-tab-editor`): CodeMirror 6 on the left and the live rendered diagram
 * on the right in a resizable split panel, with no Messages/Console panel. Unsaved edits
 * re-render the preview (debounced), transient syntax errors dim the last valid SVG instead of
 * flashing blank, Mod-s / Save writes the file and clears the dirty status, on-disk changes
 * while dirty show a conflict warning, and `ctx.goto('editor', { line, column })` opens the
 * editor at that position.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { startExplorerServer, type ExplorerServer } from './explorer-server.ts';

const FILE = 'a/one.mmd';
const SOURCE = 'flowchart LR\n  A[Alpha] --> B[Beta]\n  B --> C[Gamma]\n';

let explorer: ExplorerServer;

test.beforeEach(async () => {
  explorer = await startExplorerServer({ [FILE]: SOURCE });
});

test.afterEach(async () => {
  await explorer.close();
});

const editorTab = (page: Page) => page.locator('dev-tab-editor');
const editor = (page: Page) => page.locator('dev-tab-editor .cm-content');
const status = (page: Page) => page.locator('dev-tab-editor [data-status]');
const preview = (page: Page) => page.locator('dev-tab-editor .canvas');
const previewSvg = (page: Page) => page.locator('dev-tab-editor .canvas > svg');
const diagram = (page: Page) => page.locator('dev-tab-diagram .canvas > svg');

async function openEditor(page: Page): Promise<void> {
  await page.goto(`${explorer.url(FILE)}&tab=editor`);
  await expect(editor(page)).toContainText('Alpha');
  await expect(previewSvg(page)).toContainText('Alpha');
}

async function replaceText(page: Page, text: string): Promise<void> {
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(text);
}

const cursor = (page: Page) =>
  editorTab(page).evaluate((el) => (el as unknown as { position: unknown }).position);

test('shows code on the left and live diagram on the right with no Messages/Console panel', async ({
  page,
}) => {
  await openEditor(page);
  await expect(status(page)).toHaveAttribute('data-status', 'saved');
  // The adapter's first-paint highlighter colours the tokens.
  await expect(page.locator('dev-tab-editor .cm-line span').first()).toBeVisible();
  await expect(editorTab(page).locator('[data-messages]')).toHaveCount(0);
  await expect(editorTab(page).locator('dev-console-panel')).toHaveCount(0);

  await replaceText(page, 'flowchart LR\n  A[Delta] --> B[Beta]\n');
  await expect(status(page)).toHaveAttribute('data-status', 'dirty');
  // Live preview updates without leaving the Editor tab or saving to disk.
  await expect(previewSvg(page)).toContainText('Delta');
  expect(readFileSync(explorer.path(FILE), 'utf8')).toBe(SOURCE);

  await page.locator('sl-tab[panel="diagram"]').click();
  await expect(diagram(page)).toContainText('Delta');
});

test('keeps the last valid SVG dimmed during transient syntax errors while editing', async ({
  page,
}) => {
  await openEditor(page);
  await expect(preview(page)).toHaveAttribute('data-stale', 'false');

  await replaceText(page, 'flowchart LR\n  A[Alpha] --> B[oops\n');
  await expect(page.locator('.banner.error')).toBeVisible();
  await expect(preview(page)).toHaveAttribute('data-stale', 'true');
  await expect(previewSvg(page)).toContainText('Alpha');

  await replaceText(page, 'flowchart LR\n  A[Fixed] --> B[Beta]\n');
  await expect(page.locator('.banner.error')).toHaveCount(0);
  await expect(preview(page)).toHaveAttribute('data-stale', 'false');
  await expect(previewSvg(page)).toContainText('Fixed');
});

test('the split position is remembered across reloads', async ({ page }) => {
  await openEditor(page);
  const split = editorTab(page).locator('sl-split-panel');
  await expect(split).toHaveAttribute('position', '50');
  await split.evaluate((el) => {
    (el as unknown as { position: number }).position = 35;
  });
  await page.reload();
  await expect(previewSvg(page)).toContainText('Alpha');
  await expect(split).toHaveAttribute('position', '35');
});

test('the language service attaches: semantic tokens, diagnostics and hover', async ({
  page,
}) => {
  await openEditor(page);
  await expect(editorTab(page).locator('.mount')).toHaveAttribute('data-language', 'ready');
  await expect(
    page.locator('dev-tab-editor .cm-content .cm-mermaid-node', { hasText: /^A$/ }).first()
  ).toBeVisible();
  await expect(page.locator('dev-tab-editor .cm-lintRange-error')).toHaveCount(0);

  await replaceText(page, 'flowchart LR\n  A[Alpha] --> B[Beta]\n  A --> (\n');
  await expect(page.locator('dev-tab-editor .cm-lintRange-error')).toHaveCount(1);
  await expect(page.locator('dev-tab-editor .cm-lint-marker-error')).toHaveCount(1);

  await expect(async () => {
    const at = await editorTab(page)
      .locator('.cm-content .cm-mermaid-node', { hasText: /^B$/ })
      .first()
      .boundingBox({ timeout: 1000 });
    if (!at) throw new Error('node B is not drawn');
    const y = at.y + at.height / 2;
    await page.mouse.move(at.x + 1, y);
    await page.mouse.move(at.x + 3, y);
    await expect(page.locator('dev-tab-editor .cm-tooltip-hover')).toContainText('node', {
      timeout: 1000,
    });
  }).toPass();
});

test('Mod-s writes the file and clears the dirty status', async ({ page }) => {
  await openEditor(page);
  const next = 'flowchart LR\n  A[Saved] --> B\n';
  await replaceText(page, next);
  await expect(status(page)).toHaveAttribute('data-status', 'dirty');
  await page.keyboard.press('ControlOrMeta+s');
  await expect.poll(() => readFileSync(explorer.path(FILE), 'utf8')).toBe(next);
  await expect(status(page)).toHaveAttribute('data-status', 'saved');

  // The Save button does the same.
  await replaceText(page, 'flowchart LR\n  A[Button] --> B\n');
  await editorTab(page).locator('sl-button[data-action="save"]').click();
  await expect
    .poll(() => readFileSync(explorer.path(FILE), 'utf8'))
    .toBe('flowchart LR\n  A[Button] --> B\n');
  await expect(status(page)).toHaveAttribute('data-status', 'saved');
});

test('an on-disk change while dirty shows a warning and keeps the edits', async ({ page }) => {
  await openEditor(page);
  await page.waitForFunction(() => document.documentElement.dataset.devEvents === 'connected');
  await replaceText(page, 'flowchart LR\n  A[Mine] --> B\n');
  writeFileSync(explorer.path(FILE), 'flowchart LR\n  A[Theirs] --> B\n');

  await expect(status(page)).toHaveAttribute('data-status', 'conflict');
  await expect(editorTab(page).locator('.conflict[role="alert"]')).toBeVisible();
  await expect(editor(page)).toContainText('Mine');

  // Saving overwrites the disk version and clears the warning.
  await page.keyboard.press('ControlOrMeta+s');
  await expect
    .poll(() => readFileSync(explorer.path(FILE), 'utf8'))
    .toBe('flowchart LR\n  A[Mine] --> B\n');
  await expect(status(page)).toHaveAttribute('data-status', 'saved');
  await expect(editorTab(page).locator('.conflict')).toHaveCount(0);
});

test('an on-disk change with no edits updates the editor', async ({ page }) => {
  await openEditor(page);
  await page.waitForFunction(() => document.documentElement.dataset.devEvents === 'connected');
  writeFileSync(explorer.path(FILE), 'flowchart LR\n  A[Fresh] --> B\n');
  await expect(editor(page)).toContainText('Fresh');
  await expect(previewSvg(page)).toContainText('Fresh');
  await expect(status(page)).toHaveAttribute('data-status', 'saved');
});

test('ctx.goto opens the editor at a line and column', async ({ page }) => {
  await page.goto(explorer.url(FILE));
  await expect(diagram(page)).toBeVisible();

  // What the Messages panel (#60) does with a diagnostic.
  await page.evaluate(() => {
    const tab = document.querySelector('dev-tab-diagram') as unknown as {
      ctx: { goto(tab: string, at?: { line: number; column?: number }): void };
    };
    tab.ctx.goto('editor', { line: 3, column: 5 });
  });
  await expect(editorTab(page)).toHaveAttribute('active', '');
  expect(new URL(page.url()).searchParams.get('tab')).toBe('editor');
  await expect.poll(() => cursor(page)).toEqual({ line: 3, column: 5 });
  await expect(page.locator('dev-tab-editor .cm-lineNumbers .cm-activeLineGutter')).toHaveText('3');
  await expect(page.locator('dev-tab-editor .cm-editor')).toHaveClass(/cm-focused/);

  // Typing lands at the revealed position.
  await page.keyboard.insertText('X');
  await expect(editor(page)).toContainText('B X--> C[Gamma]');

  // A second goto to a position while Editor is already showing moves there too; a column past
  // the end of the line clamps to it, and a missing column means the line start.
  await page.evaluate(() => {
    const tab = document.querySelector('dev-tab-editor') as unknown as {
      ctx: { goto(tab: string, at?: { line: number; column?: number }): void };
    };
    tab.ctx.goto('editor', { line: 2, column: 999 });
  });
  await expect.poll(() => cursor(page)).toEqual({ line: 2, column: 23 });
  await page.evaluate(() => {
    const tab = document.querySelector('dev-tab-editor') as unknown as {
      ctx: { goto(tab: string, at?: { line: number; column?: number }): void };
    };
    tab.ctx.goto('editor', { line: 1 });
  });
  await expect.poll(() => cursor(page)).toEqual({ line: 1, column: 1 });
});
