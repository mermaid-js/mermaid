/** The fold toggle of flowchart subgraphs in a real browser (#5508). */
import { expect, test } from '@playwright/test';

const SOURCE = `flowchart LR
  subgraph outer [Outer]
    subgraph inner [Inner]
      A --> B
    end
  end
  outer@{ view: collapsed }
  inner@{ view: collapsed }
`;

test('the text sets the first view, and a click opens or folds one level', async ({ page }) => {
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.mermaid.run === 'function');
  await page.evaluate(async (text) => {
    await window.mermaid.registerPlugins([window.mermaidInteractions]);
    const pre = document.createElement('pre');
    pre.id = 'd';
    pre.textContent = text;
    document.body.appendChild(pre);
    await window.mermaid.run({ nodes: [pre] });
  }, SOURCE);
  const group = (id: string) => page.locator(`#d g[data-id="${id}"]`);
  await expect(group('inner')).toHaveCount(0);
  await group('outer').click();
  await expect(group('inner')).toHaveClass(/collapsed/);
  await group('inner').click();
  await expect(group('A')).toHaveCount(1);
  // A click on a node in an open subgraph does not fold it.
  await group('A').click();
  await expect(group('A')).toHaveCount(1);
  await group('outer').locator('.fold-badge').click();
  await expect(group('inner')).toHaveCount(0);
});
