/**
 * The fold toggle of flowcharts in a real browser (mermaid-js/mermaid#5508): with
 * `@mermaid-js/plugin-interactions` registered and the diagram drawn by `mount()`, a click on a
 * folded subgraph or `mermaid` block opens it and a click on the title folds it again. No
 * screenshots: the assertions read the drawn svg.
 */
import { expect, test, type Page } from '@playwright/test';

const SOURCE = `flowchart TD
  Start --> one
  subgraph one [My Group]
    A --> B
  end
  one --> login
  mermaid login["Login"] {
    sequenceDiagram
      U->>S: hi
  }
  one@{ view: collapsed }
  login@{ view: collapsed }
`;

async function mount(page: Page, config: Record<string, unknown> = {}) {
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.mermaid.run === 'function');
  await page.evaluate(
    async ([src, extra]) => {
      window.mermaid.initialize(extra as never);
      await window.mermaid.registerPlugins([window.mermaidInteractions]);
      const el = document.createElement('div');
      el.id = 'd';
      document.body.appendChild(el);
      await window.mermaid.mount(el, src as string).ready;
    },
    [SOURCE, config]
  );
}

const inner = (page: Page) => page.locator('#d g.node[data-id="A"]');

test('a click opens a folded subgraph, and a click on its title folds it', async ({ page }) => {
  await mount(page);
  await expect(inner(page)).toHaveCount(0);
  await page.locator('#d g.collapsed[data-id="one"]').click();
  await expect(inner(page)).toHaveCount(1);
  // A click on a node inside the open subgraph is not a click on the subgraph.
  await inner(page).click();
  await expect(inner(page)).toHaveCount(1);
  await page.locator('#d g.cluster[data-id="one"] > .cluster-label').click();
  await expect(inner(page)).toHaveCount(0);
});

test('a click anywhere on a folded block opens it, and one on its title folds it', async ({
  page,
}) => {
  await mount(page);
  const block = page.locator('#d g.embed[data-id="login"]');
  // The corner of the box: no fill and no text there.
  await block.click({ position: { x: 6, y: 6 } });
  await expect(block.locator('g.participant')).toHaveCount(2);
  await block.locator('> text').click();
  await expect(page.locator('#d g.folded[data-id="login"]')).toHaveCount(1);
});

test('interactions.foldToggle: false binds nothing', async ({ page }) => {
  await mount(page, { interactions: { foldToggle: false } });
  await page.locator('#d g.collapsed[data-id="one"]').click();
  await expect(inner(page)).toHaveCount(0);
});
