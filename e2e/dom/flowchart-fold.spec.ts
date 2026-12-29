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
  // The corner of the box, below the badge's top edge: no fill and no text there.
  await block.click({ position: { x: 6, y: 13 } });
  await expect(block.locator('g.participant')).toHaveCount(2);
  await block.locator('> text').click();
  await expect(page.locator('#d g.folded[data-id="login"]')).toHaveCount(1);
});

test('the text in the page says what is folded at first, at every depth', async ({ page }) => {
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.mermaid.run === 'function');
  await page.evaluate(async () => {
    window.mermaid.initialize({ startOnLoad: false });
    await window.mermaid.registerPlugins([window.mermaidInteractions]);
    // What a Markdown renderer makes of a ```mermaid block.
    const pre = document.createElement('pre');
    pre.id = 'd';
    pre.className = 'mermaid';
    pre.textContent = `flowchart LR
  subgraph chain [Protein chain]
    ala[Alanine] --- nitrogen
    subgraph gly [Glycine]
      subgraph nitrogen [Nitrogen atom]
        electrons[7 electrons]
      end
      nitrogen --- alpha[Alpha carbon]
    end
  end
  subgraph open [Open]
    X --> Y
  end
  chain@{ view: collapsed }
  gly@{ view: collapsed }
  nitrogen@{ view: collapsed }
`;
    document.body.appendChild(pre);
    await window.mermaid.run({ nodes: [pre] });
  });
  const folded = (id: string) => page.locator(`#d g.collapsed[data-id="${id}"]`);
  const badge = (id: string) => page.locator(`#d g[data-id="${id}"] > .fold-badge`);
  await expect(folded('chain')).toHaveCount(1);
  await expect(badge('chain')).toHaveText('+3');
  await expect(badge('open')).toHaveText('−');
  // One level at a time: what is inside stays folded, as its own statement says.
  await folded('chain').click();
  await expect(folded('gly')).toHaveCount(1);
  await folded('gly').click();
  await expect(folded('nitrogen')).toHaveCount(1);
  // Folding and opening the outer one leaves the inner ones as the reader left them.
  await badge('chain').click();
  await expect(badge('chain')).toHaveText('+3');
  await folded('chain').click();
  await expect(badge('gly')).toHaveText('−');
  await expect(folded('nitrogen')).toHaveCount(1);
});

test('interactions.foldToggle: false binds nothing', async ({ page }) => {
  await mount(page, { interactions: { foldToggle: false } });
  await page.locator('#d g.collapsed[data-id="one"]').click();
  await expect(inner(page)).toHaveCount(0);
});
