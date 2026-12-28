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

async function openPage(page: Page) {
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.mermaid.render === 'function');
}

test('one render does not opt in another root with identical node and edge IDs', async ({
  page,
}) => {
  await openPage(page);
  await page.evaluate(async () => {
    const api = window.mermaid;
    await api.registerPlugins([window.mermaidInteractionsLoader]);
    api.initialize({ interactions: { flowchartGestures: true } });
    const enabled = await api.render('enabled', 'flowchart LR\nA --> B');
    api.initialize({ interactions: { flowchartGestures: false } });
    const disabled = await api.render('disabled', 'flowchart LR\nA --> B');
    const host = document.createElement('div');
    host.innerHTML = enabled.svg + disabled.svg;
    document.body.appendChild(host);
    enabled.bindFunctions?.(host);
  });
  const enabled = page.locator('svg#enabled .node[data-id="A"]');
  const disabled = page.locator('svg#disabled .node[data-id="A"]');
  await enabled.click();
  await expect(enabled).toHaveAttribute('aria-pressed', 'true');
  await disabled.click();
  await expect(disabled).not.toHaveAttribute('aria-pressed', 'true');
  await expect(enabled).toHaveAttribute('aria-pressed', 'true');
});

test('mount update retires lazy gestures when the replacement SVG string is identical', async ({
  page,
}) => {
  await openPage(page);
  const source = 'flowchart LR\nA[Pay invoice] --> B';
  await page.evaluate(async (src) => {
    const api = window.mermaid;
    await api.registerPlugins([window.mermaidInteractionsLoader]);
    api.initialize({ interactions: { flowchartGestures: true }, flowchart: { curve: 'linear' } });
    const host = document.createElement('div');
    host.id = 'd';
    document.body.appendChild(host);
    const diagram = api.mount(host, src);
    const initial = await diagram.ready;
    host.addEventListener('refresh', () => {
      void diagram.update(src).then((next) => {
        host.dataset.sameSvg = String(next.svg === initial.svg);
        host.dataset.hasBinder = String(next.bindFunctions !== undefined);
      });
    });
  }, source);
  const a = node(page, 'A');
  const original = await a.getAttribute('transform');
  const path = await pathData(page, 'L_A_B_0');
  await a.click();
  await expect(a).toHaveAttribute('aria-pressed', 'true');
  const box = (await a.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 16, y + 10, { steps: 6 });
  await page.mouse.up();
  await expect(a).not.toHaveAttribute('transform', original!);
  await page.evaluate(() => {
    window.mermaid.initialize({
      interactions: { flowchartGestures: false },
      flowchart: { curve: 'linear' },
    });
    document.getElementById('d')!.dispatchEvent(new Event('refresh'));
  });
  await expect(page.locator('#d')).toHaveAttribute('data-same-svg', 'true');
  await expect(page.locator('#d')).toHaveAttribute('data-has-binder', 'false');
  await expect(a).not.toHaveAttribute('role', 'button');
  await expect(a).toHaveAttribute('transform', original!);
  expect(await pathData(page, 'L_A_B_0')).toBe(path);
  await a.click();
  await expect(a).not.toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => {
    window.mermaid.initialize({
      interactions: { flowchartGestures: true },
      flowchart: { curve: 'linear' },
    });
    document.getElementById('d')!.dispatchEvent(new Event('refresh'));
  });
  await expect(a).toHaveAttribute('role', 'button');
  await a.click();
  await expect(a).toHaveAttribute('aria-pressed', 'true');
});

test('highlight uses the node label and restores circle and cross marker colors', async ({
  page,
}) => {
  await openPage(page);
  await page.evaluate(async () => {
    const api = window.mermaid;
    api.initialize({ interactions: { flowchartGestures: true } });
    await api.registerPlugins([window.mermaidInteractionsLoader]);
    const host = document.createElement('div');
    host.id = 'd';
    document.body.appendChild(host);
    const result = await api.render('markers', 'flowchart LR\nA[Pay invoice] --o B\nA --x C');
    host.innerHTML = result.svg;
    host.querySelector('[data-id="B"]')?.setAttribute('aria-label', 'Host label');
    result.bindFunctions?.(host);
  });
  const a = page.getByRole('button', { name: 'Pay invoice' });
  await expect(page.getByRole('button', { name: 'Host label' })).toHaveCount(1);
  const circle = edge(page, 'L_A_B_0').locator('circle.marker');
  const cross = edge(page, 'L_A_C_0').locator('path.marker');
  const before = await Promise.all([circle.getAttribute('style'), cross.getAttribute('style')]);
  await a.click();
  await expect(circle).toHaveAttribute('style', /fill:/);
  await expect(cross).toHaveAttribute('style', /stroke:/);
  await a.press('Escape');
  expect((await circle.getAttribute('style')) || null).toBe(before[0]);
  expect((await cross.getAttribute('style')) || null).toBe(before[1]);
});
