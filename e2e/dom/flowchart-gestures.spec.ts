import { expect, test, type Page } from '@playwright/test';

const SOURCE = `flowchart LR
  A -->|request| B
  B -->|reply| C
  X -.-> Y
  click C "#existing" "Existing link"
`;

async function mount(page: Page, allow: boolean, color: 'neutral' | 'dark' = 'neutral') {
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.mermaid.render === 'function');
  return page.evaluate(
    async ({ enabled, src, theme }) => {
      const config = {
        theme,
        flowchart: { curve: 'linear' as const },
        interactions: { flowchartGestures: enabled },
      };
      window.mermaid.initialize(config);
      await window.mermaid.registerPlugins([window.mermaidInteractions]);
      const { svg, bindFunctions } = await window.mermaid.render('d1', src);
      const host = document.createElement('div');
      host.id = 'd';
      host.innerHTML = svg;
      const before = host.innerHTML;
      document.body.appendChild(host);
      bindFunctions?.(host);
      bindFunctions?.(host);
      const marker = document.createElement('p');
      marker.id = 'existing';
      document.body.appendChild(marker);
      return { svg, before };
    },
    { enabled: allow, src: SOURCE, theme: color }
  );
}

const node = (page: Page, id: string) => page.locator(`#d g.node[data-id="${id}"]`);
const edge = (page: Page, id: string) => page.locator(`#d g.edge[data-id="${id}"]`);
const pathData = (page: Page, id: string) =>
  edge(page, id).locator('path:not(.marker)').getAttribute('d');

test('flowchart gestures are inert unless enabled by the host', async ({ page }) => {
  const { before } = await mount(page, false);
  await node(page, 'B').click();
  await expect(node(page, 'B')).not.toHaveAttribute('aria-pressed', 'true');
  expect(await page.locator('#d').innerHTML()).toBe(before);
});

for (const theme of ['neutral', 'dark'] as const) {
  test(`selection and connected drag coexist in the ${theme} theme`, async ({ page }) => {
    const { svg: sourceSvg } = await mount(page, true, theme);
    expect(sourceSvg).not.toContain('aria-pressed=');
    const b = node(page, 'B');
    const old = await b.getAttribute('transform');
    const incoming = await pathData(page, 'L_A_B_0');
    const outgoing = await pathData(page, 'L_B_C_0');
    const control = await edge(page, 'L_X_Y_0').evaluate((el) => el.outerHTML);
    const label = page.locator('g.edgeLabel[data-id="L_A_B_0"]');
    const oldLabel = await label.getAttribute('transform');
    await b.click();
    await expect(b).toHaveAttribute('aria-pressed', 'true');
    await expect(edge(page, 'L_A_B_0').locator('path:not(.marker)')).toHaveCSS(
      'stroke-width',
      '3px'
    );
    await expect(edge(page, 'L_X_Y_0').locator('path:not(.marker)')).not.toHaveCSS(
      'stroke-width',
      '3px'
    );
    const box = (await b.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 - 20, box.y + box.height / 2 + 24, { steps: 10 });
    await page.mouse.up();
    await expect(b).not.toHaveAttribute('transform', old!);
    await expect(b).toHaveAttribute('aria-pressed', 'true');
    expect(await pathData(page, 'L_A_B_0')).not.toBe(incoming);
    expect(await pathData(page, 'L_B_C_0')).not.toBe(outgoing);
    expect(await label.getAttribute('transform')).not.toBe(oldLabel);
    expect(await edge(page, 'L_X_Y_0').evaluate((el) => el.outerHTML)).toBe(control);
    await b.focus();
    await page.keyboard.press('Escape');
    await expect(b).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Enter');
    await expect(b).toHaveAttribute('aria-pressed', 'true');
    await expect(node(page, 'C')).not.toHaveAttribute('role', 'button');
    await node(page, 'C').locator('a').click();
    await expect(page).toHaveURL(/#existing$/);
  });
}
