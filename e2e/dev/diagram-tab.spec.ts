/**
 * The Diagram tab (#60): the svg and the Messages panel side by side in a resizable split.
 * The panel lists the render's warnings and parse diagnostics (clicking a diagnostic opens the
 * Editor tab at its line) and captures `console.*` with level toggles, a filter and clear.
 */
import { expect, test, type Page } from '@playwright/test';
import { startExplorerServer, type ExplorerServer } from './explorer-server.ts';

const FILES = {
  'a/warn.mmd':
    'flowchart LR\n  A@{ icon: "fa:not-a-real-icon-xyz", label: "User" } --> B[Beta]\n',
  // The `[` on line 3 is never closed: UNCLOSED at 3:10.
  'a/error.mmd': 'flowchart LR\n  A --> B\n  B --> C[oops\n',
  // Two rows folded by statement (D796); the fold toggle (D833) opens one through the explorer.
  'a/fold.mmd':
    'json\nfruits[0]@{ view: collapsed }\nfruits[1]@{ view: collapsed }\n{"fruits":[{"name":"Apple","size":1},{"name":"Banana","size":2}]}\n',
  'a/fold-yaml.mmd': [
    'yaml',
    'fruits[0]@{ view: collapsed }',
    'fruits[1]@{ view: collapsed }',
    '---',
    'fruits:',
    '  - name: Apple',
    '    size: 1',
    '  - name: Banana',
    '    size: 2',
    '',
  ].join('\n'),
  'a/ok.mmd': 'flowchart LR\n  A[Alpha] --> B[Beta]\n',
  // A theme with the default stack (D895): the redux themes put Recursive first (D914).
  'a/arimo.mmd': '---\nconfig:\n  theme: default\n---\nflowchart LR\n  A[Alpha] --> B[Beta]\n',
  // The e2e page's plugins (#391): `fa:fa-bell` is in the static packs, `look: handDrawn` sketches.
  'a/icon.mmd': 'flowchart LR\n  A["fa:fa-bell Alert"] --> B[Beta]\n',
  'a/hand.mmd': '---\nconfig:\n  look: handDrawn\n---\nstateDiagram-v2\n  [*] --> A\n  A --> B\n',
};

let explorer: ExplorerServer;

test.beforeAll(async () => {
  explorer = await startExplorerServer(FILES);
});

test.afterAll(async () => {
  await explorer.close();
});

const tab = (page: Page) => page.locator('dev-tab-diagram');
const diagramSvg = (page: Page) => tab(page).locator('.canvas > svg');
const messages = (page: Page) => tab(page).locator('[data-message]');
const logs = (page: Page) => tab(page).locator('dev-console-panel .logline');

test('a render warning is listed with its code and message', async ({ page }) => {
  await page.goto(explorer.url('a/warn.mmd'));
  await expect(diagramSvg(page)).toContainText('User');
  // The icons extension is registered (#391); `not-a-real-icon-xyz` is in neither CDN nor static packs.
  const warning = messages(page).filter({ hasText: 'has no icon "not-a-real-icon-xyz"' });
  await expect(warning).toHaveCount(1);
  await expect(warning).toHaveAttribute('data-severity', 'warning');
  await expect(warning).toContainText('ICON_NOT_RENDERED');
});

test('renders HTML labels by default via @mermaid-js/plugin-html-labels and toggles via header selector', async ({
  page,
}) => {
  await page.goto(explorer.url('a/ok.mmd'));
  await expect(diagramSvg(page).locator('foreignObject').first()).toBeVisible();

  const select = page.locator('sl-select[data-setting="htmlLabels"]');
  await select.click();
  await select.locator('sl-option[value="off"]').click();
  await expect(diagramSvg(page).locator('foreignObject')).toHaveCount(0);
  await expect(diagramSvg(page)).toContainText('Alpha');
  expect(new URL(page.url()).searchParams.get('htmlLabels')).toBe('off');
  await expect(select.locator('sl-option[value="off"]')).toBeHidden();

  await select.click();
  await select.locator('sl-option[value="on"]').click();
  await expect(diagramSvg(page).locator('foreignObject').first()).toBeVisible();
  expect(new URL(page.url()).searchParams.get('htmlLabels')).toBe('on');
});

test('renders with the e2e page\'s plugins: icons from the static packs (#391)', async ({ page }) => {
  await page.goto(explorer.url('a/icon.mmd'));
  await expect(diagramSvg(page)).toContainText('Alert');
  await expect(diagramSvg(page)).not.toContainText('fa:fa-bell');
  await expect(messages(page).filter({ hasText: 'ICON_NOT_RENDERED' })).toHaveCount(0);
});

test('renders with the e2e page\'s plugins: look handDrawn is sketched (#391)', async ({ page }) => {
  await page.goto(explorer.url('a/hand.mmd'));
  const a = diagramSvg(page).locator('g.node[data-id="A"]');
  await expect(a.locator('path').first()).toBeAttached();
  await expect(a.locator('rect')).toHaveCount(0);
  await expect(messages(page).filter({ hasText: 'LOOK_REMOVED' })).toHaveCount(0);
});

test('a syntax error lists its diagnostic at line:column; clicking opens Editor there', async ({
  page,
}) => {
  await page.goto(explorer.url('a/error.mmd'));
  await expect(diagramSvg(page)).toHaveCount(0);
  const diagnostic = messages(page).filter({ hasText: 'UNCLOSED' });
  await expect(diagnostic).toHaveCount(1);
  await expect(diagnostic).toHaveAttribute('data-severity', 'error');
  await expect(diagnostic).toContainText('3:10');
  await expect(diagnostic).toContainText('Unclosed node label');

  await diagnostic.click();
  await expect(page).toHaveURL(/[?&]tab=editor\b/);
  await expect
    .poll(() =>
      page
        .locator('dev-tab-editor')
        .evaluate((el) => (el as unknown as { position: unknown }).position)
    )
    .toEqual({ line: 3, column: 10 });
});

test('a clean render says there are no messages', async ({ page }) => {
  await page.goto(explorer.url('a/ok.mmd'));
  await expect(diagramSvg(page)).toContainText('Alpha');
  await expect(messages(page)).toHaveCount(0);
  await expect(tab(page).locator('[data-messages-empty]')).toBeVisible();
});

test('the Messages panel has v12 controls: checkboxes, a clearable filter, icon buttons', async ({
  page,
}) => {
  await page.goto(explorer.url('a/ok.mmd'));
  await expect(diagramSvg(page)).toContainText('Alpha');
  const panel = tab(page).locator('dev-console-panel');
  await expect(panel.locator('sl-checkbox[data-toggle]')).toHaveCount(4);
  await expect(panel.locator('sl-input[data-filter][clearable]')).toHaveCount(1);
  await expect(panel.locator('sl-button[data-action="copy"] sl-icon[name="clipboard"]')).toHaveCount(1);
  await expect(panel.locator('sl-button[data-action="clear"] sl-icon[name="trash"]')).toHaveCount(1);
  // Icons draw svgs; the diagram is still the one svg on the canvas.
  await expect(tab(page).locator('.canvas > svg')).toHaveCount(1);
});

test('console output is captured; toggles, the filter and clear narrow it', async ({ page }) => {
  await page.goto(explorer.url('a/ok.mmd'));
  await expect(diagramSvg(page)).toContainText('Alpha');
  await page.evaluate(() => {
    console.warn('dev-capture alpha', { n: 1 });
    console.warn('%cdev-capture beta', 'color: red');
    console.error('dev-capture gamma');
  });
  const captured = logs(page).filter({ hasText: 'dev-capture' });
  await expect(captured).toHaveCount(3);
  await expect(captured.nth(0)).toContainText('dev-capture alpha {"n":1}');
  // `%c` and its css argument are stripped.
  await expect(captured.nth(1).locator('.message')).toHaveText('dev-capture beta');
  await expect(captured.nth(1)).toHaveAttribute('data-level', 'warn');

  const filter = tab(page).locator('dev-console-panel sl-input[data-filter] input');
  await filter.fill('beta');
  await expect(captured).toHaveCount(1);
  await expect(captured).toContainText('dev-capture beta');
  await filter.fill('dev-capture');
  await expect(captured).toHaveCount(3);

  await tab(page).locator('dev-console-panel sl-checkbox[data-toggle="warn"]').click();
  await expect(captured).toHaveCount(1);
  await expect(captured).toContainText('dev-capture gamma');
  await tab(page).locator('dev-console-panel sl-checkbox[data-toggle="warn"]').click();
  await expect(captured).toHaveCount(3);

  await tab(page).locator('dev-console-panel sl-button[data-action="clear"]').click();
  await expect(captured).toHaveCount(0);
});

test('the split position is remembered across reloads', async ({ page }) => {
  await page.goto(explorer.url('a/ok.mmd'));
  const split = tab(page).locator('sl-split-panel');
  await expect(split).toHaveAttribute('position', '75');
  await split.evaluate((el) => {
    (el as unknown as { position: number }).position = 40;
  });
  await page.reload();
  await expect(diagramSvg(page)).toContainText('Alpha');
  await expect(split).toHaveAttribute('position', '40');
});

test('the JSON fold toggle opens a row: the editor loses the fold statement and the drawing re-renders (D833)', async ({
  page,
}) => {
  await page.goto(explorer.url('a/fold.mmd'));
  const collapsed = diagramSvg(page).locator('.json-collapsed');
  await expect(collapsed).toHaveCount(2);
  await expect(diagramSvg(page)).not.toContainText('Apple');
  await collapsed.first().click();
  await expect(collapsed).toHaveCount(1);
  await expect(diagramSvg(page)).toContainText('Apple');
  await page.getByRole('tab', { name: 'Editor' }).click();
  await expect(page.locator('dev-tab-editor .cm-content')).not.toContainText('fruits[0]@{');
  await expect(page.locator('dev-tab-editor .cm-content')).toContainText('fruits[1]@{ view: collapsed }');
});

test('the YAML fold toggle opens and folds a row before `---` and re-renders (D833, #1634)', async ({
  page,
}) => {
  await page.goto(explorer.url('a/fold-yaml.mmd'));
  const collapsed = diagramSvg(page).locator('.json-collapsed');
  await expect(collapsed).toHaveCount(2);
  await expect(diagramSvg(page)).not.toContainText('Apple');
  await collapsed.first().click();
  await expect(collapsed).toHaveCount(1);
  await expect(diagramSvg(page)).toContainText('Apple');
  await diagramSvg(page).locator('g.json-row[data-id="fruits"]').click();
  await expect(collapsed).toHaveCount(1);
  await expect(diagramSvg(page)).not.toContainText('Apple');
  await page.getByRole('tab', { name: 'Editor' }).click();
  const cm = page.locator('dev-tab-editor .cm-content');
  await expect(cm).not.toContainText('fruits[0]@{');
  await expect(cm).toContainText('fruits[1]@{ view: collapsed }');
  await expect(cm).toContainText('fruits@{ view: collapsed }');
  const code = await cm.innerText();
  expect(code.indexOf('fruits@{ view: collapsed }')).toBeLessThan(code.indexOf('---'));
});

test('the explorer loads Arimo and draws diagram labels in Arimo (D895, mermaid-js/mermaid-v13#1692)', async ({
  page,
}) => {
  await page.goto(explorer.url('a/arimo.mmd'));
  await expect(diagramSvg(page)).toContainText('Alpha');
  const { checks, loadedKeys } = await page.evaluate(() => ({
    checks: [
      document.fonts.check('16px Arimo'),
      document.fonts.check('700 16px Arimo'),
      document.fonts.check('italic 400 16px Arimo'),
      document.fonts.check('italic 700 16px Arimo'),
    ],
    loadedKeys: [
      ...new Set(
        [...document.fonts]
          .filter((f) => f.family.replace(/^["']|["']$/g, '') === 'Arimo' && f.status === 'loaded')
          .map((f) => `${f.style}:${f.weight}`)
      ),
    ].sort(),
  }));
  expect(checks).toEqual([true, true, true, true]);
  expect(loadedKeys).toEqual(['italic:400', 'italic:700', 'normal:400', 'normal:700']);

  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const { result } = await cdp.send('Runtime.evaluate', {
      expression:
        "document.querySelector('dev-tab-diagram')?.shadowRoot?.querySelector('.canvas > svg .node foreignObject div, .canvas > svg .node text')",
    });
    expect(result.objectId).toBeTruthy();
    const { nodeId } = await cdp.send('DOM.requestNode', { objectId: result.objectId! });
    const { fonts } = (await cdp.send('CSS.getPlatformFontsForNode', { nodeId })) as {
      fonts: { familyName: string; isCustomFont: boolean }[];
    };
    expect(fonts[0]?.familyName).toBe('Arimo');
    expect(fonts[0]?.isCustomFont).toBe(true);
  } finally {
    await cdp.detach();
  }
});
