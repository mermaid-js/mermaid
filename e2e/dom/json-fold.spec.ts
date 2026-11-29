/**
 * The JSON fold toggle in a real browser (#1528, D811, D812): with
 * `@mermaid-js/plugin-interactions` registered, a click on a summary row folds or unfolds its
 * subtree and the diagram is drawn again from the changed text, through `mount()` and through
 * `run()`; a click on a folded fan-out item's stub unfolds it; `interactions.foldToggle: false`
 * binds nothing. No screenshots: the assertions read the drawn svg.
 */
import { expect, test, type Page } from '@playwright/test';

const SOURCE = [
  'json',
  '{ "a": { "x": 1 }, "b": { "y": 2 }, "list": [ { "p": 1 }, { "q": 2 } ] }',
  '',
].join('\n');

async function open(page: Page): Promise<void> {
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.mermaid.run === 'function');
}

/** Registers the plugin and mounts `text` in `#d`. */
async function mountJson(page: Page, text: string, config: Record<string, unknown> = {}) {
  await page.evaluate(
    async ([src, extra]) => {
      window.mermaid.initialize(extra as never);
      await window.mermaid.registerExternalDiagrams([window.mermaidInteractions]);
      const el = document.createElement('div');
      el.id = 'd';
      document.body.appendChild(el);
      await window.mermaid.mount(el, src as string).ready;
    },
    [text, config]
  );
}

const boxes = (page: Page) =>
  page.locator('#d g.json-box').evaluateAll((els) => els.map((e) => e.getAttribute('data-id')));
const row = (page: Page, id: string) => page.locator(`#d g.json-row[data-id="${id}"]`);

test('mount(): a click on a summary row folds it and a second click unfolds it', async ({
  page,
}) => {
  await open(page);
  await mountJson(page, SOURCE);
  expect(await boxes(page)).toEqual(['$', 'a', 'b', 'list[0]', 'list[1]']);
  expect(await row(page, 'a').locator('.json-collapsed-dot').count()).toBe(0);
  await row(page, 'a').click();
  await expect(row(page, 'a').locator('.json-collapsed-dot')).toHaveCount(3);
  expect(await boxes(page)).toEqual(['$', 'b', 'list[0]', 'list[1]']);
  await row(page, 'a').click();
  await expect(row(page, 'a').locator('.json-collapsed-dot')).toHaveCount(0);
  expect(await boxes(page)).toEqual(['$', 'a', 'b', 'list[0]', 'list[1]']);
});

test('mount(): a folded fan-out item is a stub that a click unfolds', async ({ page }) => {
  await open(page);
  await mountJson(page, `${SOURCE}list[0]@{ view: collapsed }\n`);
  const stub = page.locator('#d g.json-box[data-id="list[0]"]');
  await expect(stub.locator('.json-collapsed-dot')).toHaveCount(3);
  expect(await stub.locator('g.json-row').count()).toBe(0);
  await stub.click();
  await expect(page.locator('#d g.json-box[data-id="list[0]"] g.json-row')).toHaveCount(1);
  await expect(page.locator('#d .json-collapsed')).toHaveCount(0);
});

test('mount(): with json.collapseDepth, a click opens a depth-folded row', async ({ page }) => {
  await open(page);
  await mountJson(page, `---\nconfig:\n  json:\n    collapseDepth: 0\n---\n${SOURCE}`);
  expect(await boxes(page)).toEqual(['$']);
  await row(page, 'a').click();
  await expect.poll(() => boxes(page)).toEqual(['$', 'a']);
});

test('run(): a click rewrites the text and draws into the element', async ({ page }) => {
  await open(page);
  await page.evaluate(async (src) => {
    await window.mermaid.registerExternalDiagrams([window.mermaidInteractions]);
    const pre = document.createElement('pre');
    pre.className = 'mermaid';
    pre.id = 'd';
    pre.textContent = src;
    document.body.appendChild(pre);
    await window.mermaid.run();
  }, SOURCE);
  await row(page, 'b').click();
  await expect(row(page, 'b').locator('.json-collapsed-dot')).toHaveCount(3);
  await row(page, 'b').click();
  await expect(row(page, 'b').locator('.json-collapsed-dot')).toHaveCount(0);
});

test('interactions.foldToggle: false binds nothing', async ({ page }) => {
  await open(page);
  await mountJson(page, SOURCE, { interactions: { foldToggle: false } });
  await row(page, 'a').click();
  expect(await boxes(page)).toEqual(['$', 'a', 'b', 'list[0]', 'list[1]']);
  await expect(page.locator('#d .json-collapsed')).toHaveCount(0);
});

test('diagram text cannot turn the toggle off', async ({ page }) => {
  await open(page);
  await mountJson(page, `---\nconfig:\n  interactions:\n    foldToggle: false\n---\n${SOURCE}`);
  await row(page, 'a').click();
  await expect(row(page, 'a').locator('.json-collapsed-dot')).toHaveCount(3);
});
