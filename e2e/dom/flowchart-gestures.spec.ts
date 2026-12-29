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
    const enabledConfig = { theme: 'neutral' as const, interactions: { flowchartGestures: true } };
    api.initialize(enabledConfig);
    const enabled = await api.render('enabled', 'flowchart LR\nA --> B');
    const disabledConfig = { ...enabledConfig, interactions: { flowchartGestures: false } };
    api.initialize(disabledConfig);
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

for (const keepBinder of [false, true]) {
  test(`mount update retires lazy gestures with an identical SVG (other binder: ${keepBinder})`, async ({
    page,
  }) => {
    await openPage(page);
    const source = 'flowchart LR\nA[Pay invoice] --> B';
    await page.evaluate(
      async ({ src, keepBinder: sentinel }) => {
        const api = window.mermaid;
        const hostConfig = { flowchart: { curve: 'linear' as const } };
        const init = (enabled: boolean) => {
          const config = { ...hostConfig, interactions: { flowchartGestures: enabled } };
          api.initialize(config);
        };
        init(true);
        await api.registerPlugins([window.mermaidInteractionsLoader]);
        if (sentinel) {
          await api.registerPlugins([
            {
              kind: 'extension',
              id: 'mount-sentinel',
              afterMount(el) {
                if (el instanceof HTMLElement)
                  el.dataset.bound = String(Number(el.dataset.bound ?? 0) + 1);
              },
            },
          ]);
        }
        const host = document.createElement('div');
        host.id = 'd';
        document.body.appendChild(host);
        const diagram = api.mount(host, src);
        const initial = await diagram.ready;
        host.addEventListener('refresh', (event) => {
          const enabled = (event as CustomEvent<boolean | undefined>).detail;
          if (typeof enabled === 'boolean') init(enabled);
          void diagram.update(src).then((next) => {
            host.dataset.sameSvg = String(next.svg === initial.svg);
            host.dataset.hasBinder = String(next.bindFunctions !== undefined);
            host.dataset.updates = String(Number(host.dataset.updates ?? 0) + 1);
          });
        });
      },
      { src: source, keepBinder }
    );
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
    const host = page.locator('#d');
    const refresh = (enabled?: boolean) =>
      host.evaluate(
        (el, detail) => el.dispatchEvent(new CustomEvent('refresh', { detail })),
        enabled
      );
    const expectBinds = async (count: string) => {
      if (keepBinder) await expect(host).toHaveAttribute('data-bound', count);
    };
    await expectBinds('1');
    await refresh();
    await expect(host).toHaveAttribute('data-updates', '1');
    await expect(a).not.toHaveAttribute('transform', original!);
    await expectBinds('2');

    await refresh(false);
    await expect(host).toHaveAttribute('data-updates', '2');
    await expect(host).toHaveAttribute('data-same-svg', 'true');
    await expect(host).toHaveAttribute('data-has-binder', String(keepBinder));
    await expect(a).not.toHaveAttribute('role', 'button');
    await expect(a).toHaveAttribute('transform', original!);
    expect(await pathData(page, 'L_A_B_0')).toBe(path);
    await expectBinds('3');
    await a.click();
    await expect(a).not.toHaveAttribute('aria-pressed', 'true');
    await refresh(true);
    await expect(host).toHaveAttribute('data-updates', '3');
    await expectBinds('4');
    await expect(a).toHaveAttribute('role', 'button');
    await a.click();
    await expect(a).toHaveAttribute('aria-pressed', 'true');
  });
}

test('highlight uses the node label and restores circle and cross marker colors', async ({
  page,
}) => {
  await openPage(page);
  await page.evaluate(async () => {
    const api = window.mermaid;
    const enabledConfig = { theme: 'neutral' as const, interactions: { flowchartGestures: true } };
    api.initialize(enabledConfig);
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
