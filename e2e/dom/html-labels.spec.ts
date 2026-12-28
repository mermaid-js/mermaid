/**
 * The HTML labels plugin in a real browser (#1278, D694–D697): with
 * `@mermaid-js/plugin-html-labels` registered, labels are measured as HTML and mounted in a
 * `<foreignObject>` through `run()`, through a v12-style `render()` + `bindFunctions(el)` call
 * site and, for a stored svg string, through `mountHtmlLabels(el)`. What `render()` returns
 * holds no HTML, and what is mounted has been through the sanitizer.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { hostileLabelSources } from '../../packages/core/src/svg/testing/index.ts';

const devRequire = createRequire(join(import.meta.dirname, '../../packages/dev/package.json'));
const RECURSIVE_WOFF2 = join(
  dirname(devRequire.resolve('@fontsource-variable/recursive/package.json')),
  'files',
  'recursive-latin-wght-normal.woff2'
);

const FLOW = 'flowchart LR\n  A["Alpha <b>one</b>"] -->|goes| B("`**Beta** two`")';

/** A wardley map: its component, axis and note labels are smaller than a page's usual text. */
const TEA_SHOP = readFileSync(
  join(import.meta.dirname, '../diagrams/wardley/pr-check/1-should-render-tea-shop.mmd'),
  'utf8'
);

declare global {
  interface Window {
    pwned?: number;
  }
}

async function open(page: Page): Promise<void> {
  await page.goto('/index.html');
  // The page script sets it once its bundle has loaded.
  await page.waitForFunction(() => 'mermaidHtmlLabels' in window);
}

/** Registers the plugin and draws `source` into `#d` with `run()`. */
async function run(page: Page, source: string, config: Record<string, unknown> = {}) {
  await page.evaluate(
    async ([src, cfg]) => {
      window.mermaid.initialize(cfg);
      await window.mermaid.registerPlugins([window.mermaidHtmlLabels.htmlLabels]);
      const pre = document.createElement('pre');
      pre.className = 'mermaid';
      pre.id = 'd';
      pre.textContent = src;
      document.body.appendChild(pre);
      await window.mermaid.run();
    },
    [source, config] as const
  );
}

/** Each mounted label: its HTML, the holder's size and the size its content takes. */
const labels = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('#d g.mermaid-html-label')].map((g) => {
      const holder = g.querySelector('foreignObject');
      const wrapper = holder?.firstElementChild as HTMLElement | null | undefined;
      const box = wrapper?.getBoundingClientRect();
      return {
        html: wrapper?.innerHTML,
        holders: g.querySelectorAll('foreignObject').length,
        placeholders: g.querySelectorAll(':scope > rect, :scope > desc').length,
        width: Number(holder?.getAttribute('width')),
        height: Number(holder?.getAttribute('height')),
        contentWidth: box?.width,
        contentHeight: box?.height,
        color: wrapper && getComputedStyle(wrapper).color,
        fill: getComputedStyle(g).fill,
      };
    })
  );

test('run() mounts each label as HTML of the size it was measured at', async ({ page }) => {
  await open(page);
  await run(page, FLOW);
  const mounted = await labels(page);
  expect(mounted.map((l) => l.html)).toEqual([
    'goes',
    'Alpha <b>one</b>',
    '<strong>Beta</strong> two',
  ]);
  for (const label of mounted) {
    expect(label.holders).toBe(1);
    expect(label.placeholders).toBe(0);
    expect(label.width).toBeGreaterThan(0);
    // The content fits the box core laid the diagram out with.
    expect(label.contentWidth!).toBeLessThanOrEqual(label.width);
    expect(label.contentHeight!).toBeLessThanOrEqual(label.height);
    // The text takes the colour the SVG label would have had.
    expect(label.color).toBe(label.fill);
  }
  await expect(page.locator('#d text')).toHaveCount(0);
});

test('mounted HTML labels follow primaryTextColor without a re-render (#9551)', async ({
  page,
}) => {
  await open(page);
  await run(page, 'usecase-beta\nactor Customer');
  await page.addStyleTag({ content: '#d { --mermaid-primaryTextColor: #ab3210 }' });
  expect(await labels(page)).toMatchObject([
    { fill: 'rgb(171, 50, 16)', color: 'rgb(171, 50, 16)' },
  ]);
});

test('flowchart HTML labels keep their own theme variables and explicit colours (#9551)', async ({
  page,
}) => {
  await open(page);
  await run(page, FLOW + '\n  style B color:#123456');
  await page.addStyleTag({
    content: '#d { --mermaid-nodeTextColor: #ab3210; --mermaid-flowchartEdgeLabelColor: #234567 }',
  });
  expect(await labels(page)).toMatchObject([
    { color: 'rgb(35, 69, 103)' },
    { color: 'rgb(171, 50, 16)' },
    { color: 'rgb(18, 52, 86)' },
  ]);
});

test('a page fill wins even when it initially matches the node theme (#9551)', async ({ page }) => {
  await open(page);
  // The override matches the nodes but differs from the edge when the labels mount.
  await page.addStyleTag({
    content: `
      #d { --mermaid-nodeTextColor: #123456; --mermaid-flowchartEdgeLabelColor: #234567 }
      #d g.mermaid-html-label { fill: #123456 }
    `,
  });
  await run(page, FLOW);
  const fixed = Array(3).fill({ color: 'rgb(18, 52, 86)', fill: 'rgb(18, 52, 86)' });
  expect(await labels(page)).toMatchObject(fixed);
  await page.addStyleTag({
    content: '#d { --mermaid-nodeTextColor: #ab3210; --mermaid-flowchartEdgeLabelColor: #abcdef }',
  });
  expect(await labels(page)).toMatchObject(fixed);
});

test('page fills selected by the original placeholder children survive mounting (#9551)', async ({
  page,
}) => {
  await open(page);
  await page.addStyleTag({
    content: '#d g.mermaid-html-label:has(> desc) { fill: #123456 }',
  });
  await run(page, FLOW);
  const colours = async () => (await labels(page)).map((label) => label.color);
  expect(await colours()).toEqual(Array(3).fill('rgb(18, 52, 86)'));
  await page.addStyleTag({ content: '#d { --mermaid-nodeTextColor: #ab3210 }' });
  expect(await colours()).toEqual(Array(3).fill('rgb(18, 52, 86)'));
});

test('a page selector on the fill attribute keeps its matching override (#9551)', async ({
  page,
}) => {
  await open(page);
  await page.addStyleTag({
    content: `
      #d { --mermaid-nodeTextColor: #123456 }
      #d .nodes[fill^="var("] { fill: #123456 }
    `,
  });
  await run(page, FLOW);
  await page.addStyleTag({ content: '#d { --mermaid-nodeTextColor: #ab3210 }' });
  expect((await labels(page)).slice(1)).toMatchObject(
    Array(2).fill({ color: 'rgb(18, 52, 86)', fill: 'rgb(18, 52, 86)' })
  );
});

async function insertFlow(page: Page) {
  await page.evaluate(async (src) => {
    await window.mermaid.registerPlugins([window.mermaidHtmlLabels.htmlLabels]);
    const { svg } = await window.mermaid.render('d1', src);
    const el = document.createElement('div');
    el.id = 'd';
    el.innerHTML = svg;
    document.body.appendChild(el);
  }, FLOW);
}

test('a mount warning callback can change a shared fill before colours are read (#9551)', async ({
  page,
}) => {
  await open(page);
  await insertFlow(page);
  const fill = await page.evaluate(() => {
    const el = document.querySelector('#d')!;
    const nodes = el.querySelector('.nodes')!;
    const descriptions = nodes.querySelectorAll('g.mermaid-html-label > desc');
    descriptions[1]!.textContent = '<div><a href="https://example.com">Beta</a></div>';
    window.mermaidHtmlLabels.mountHtmlLabels(el, {
      linkSchemes: [],
      warn: () => nodes.setAttribute('fill', '#123456'),
    });
    return nodes.getAttribute('fill');
  });
  expect(fill).toBe('#123456');
  expect((await labels(page)).slice(1)).toMatchObject(
    Array(2).fill({ color: 'rgb(18, 52, 86)', fill: 'rgb(18, 52, 86)' })
  );
});

test('a nested fill overridden by inherit follows only the outer theme (#9551)', async ({
  page,
}) => {
  await open(page);
  await page.addStyleTag({
    content: `
      #d { --mermaid-nodeTextColor: #123456; --mermaid-primaryTextColor: #123456 }
      #d .inner { fill: inherit }
    `,
  });
  await insertFlow(page);
  await page.evaluate(() => {
    const el = document.querySelector('#d')!;
    // Both nodes share the outer fill. Give just the first label an inner presentation attribute.
    const inner = el.querySelector('.nodes g.mermaid-html-label')!;
    inner.setAttribute('fill', 'var(--mermaid-primaryTextColor)');
    inner.classList.add('inner');
    window.mermaidHtmlLabels.mountHtmlLabels(el);
  });
  const nodes = async () => (await labels(page)).slice(1);
  const initial = Array(2).fill({ color: 'rgb(18, 52, 86)', fill: 'rgb(18, 52, 86)' });
  expect(await nodes()).toMatchObject(initial);
  await page.addStyleTag({ content: '#d { --mermaid-primaryTextColor: #ab3210 }' });
  expect(await nodes()).toMatchObject(initial);
  await page.addStyleTag({ content: '#d { --mermaid-nodeTextColor: #234567 }' });
  expect(await nodes()).toMatchObject(
    Array(2).fill({ color: 'rgb(35, 69, 103)', fill: 'rgb(35, 69, 103)' })
  );
});

for (const fixture of ['baseline/text/labels', 'nightly-check/title-styling']) {
  test(`journey title stays above the first section: ${fixture}`, async ({ page }) => {
    await open(page);
    await run(
      page,
      readFileSync(join(import.meta.dirname, `../diagrams/journey/${fixture}.mmd`), 'utf8')
    );
    const title = await page.locator('#d .journey-title foreignObject').boundingBox();
    const band = await page.locator('#d .journey-section > rect').first().boundingBox();
    expect(title!.y + title!.height).toBeLessThanOrEqual(band!.y);
  });
}

test('a label stays at the top of its foreignObject on a page whose text is larger than the label (mermaid-js/mermaid#9341)', async ({
  page,
}) => {
  await open(page);
  // Most pages set 16 px text with a 1.5 line height. A wardley map's labels are 10 to 12.6 px,
  // and their <foreignObject> inherits the page's text: an inline-block label aligned to the
  // baseline of that taller line dropped, and the <foreignObject> clipped its bottom. `#d` is a
  // <pre>, which the browser gives smaller monospace text, so the page's style is set on it.
  await page.addStyleTag({
    content: '#d { font-family: sans-serif; font-size: 16px; line-height: 1.5; }',
  });
  await run(page, TEA_SHOP);
  const mounted = await page.evaluate(() =>
    [...document.querySelectorAll('#d g.mermaid-html-label foreignObject')].map((holder) => {
      const wrapper = holder.firstElementChild as HTMLElement;
      const box = holder.getBoundingClientRect();
      const content = wrapper.getBoundingClientRect();
      const ctm = (holder as SVGGraphicsElement).getScreenCTM();
      return {
        text: wrapper.textContent.trim(),
        // A rotated label's screen box is not its own: the axis title "Visibility".
        rotated: !ctm || Math.abs(ctm.b) > 1e-6,
        fontSize: parseFloat(getComputedStyle(wrapper).fontSize),
        top: content.top - box.top,
        bottom: box.bottom - content.bottom,
      };
    })
  );
  // The map has labels smaller than the page's text, the case that dropped.
  expect(mounted.filter((label) => label.fontSize < 16).length).toBeGreaterThan(10);
  for (const label of mounted.filter((l) => !l.rotated)) {
    expect(Math.abs(label.top), label.text).toBeLessThan(0.5);
    expect(label.bottom, label.text).toBeGreaterThan(-0.5);
  }
});

test("a node's label and an edge's carry v12's classes (D699)", async ({ page }) => {
  await open(page);
  await run(page, 'flowchart LR\n  subgraph G["Group"]\n    A["Alpha"]\n  end\n  A -->|goes| B');
  const classes = await page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('#d foreignObject > div')].map((w) => [
        w.textContent,
        w.className,
      ])
    )
  );
  expect(classes).toEqual({
    Alpha: 'html-label nodeLabel',
    B: 'html-label nodeLabel',
    Group: 'html-label nodeLabel',
    goes: 'html-label edgeLabel',
  });
  // v12's selectors find them again.
  await expect(page.locator('#d .edgeLabel .edgeLabel')).toHaveText('goes');
});

test('a node is laid out around its HTML label', async ({ page }) => {
  await open(page);
  await run(
    page,
    'flowchart LR\n  A["<table><tr><td>one</td><td>two</td></tr><tr><td>three</td><td>four</td></tr></table>"]'
  );
  const inside = await page.evaluate(() => {
    const node = document.querySelector('#d g.node rect')!.getBoundingClientRect();
    const table = document.querySelector('#d table')!.getBoundingClientRect();
    return (
      table.left >= node.left &&
      table.right <= node.right &&
      table.top >= node.top &&
      table.bottom <= node.bottom
    );
  });
  expect(inside).toBe(true);
});

test('render() returns an inert string, and bindFunctions(el) mounts it once', async ({ page }) => {
  await open(page);
  const svg = await page.evaluate(async (src) => {
    await window.mermaid.registerPlugins([window.mermaidHtmlLabels.htmlLabels]);
    const result = await window.mermaid.render('d1', src);
    const el = document.createElement('div');
    el.id = 'd';
    el.innerHTML = result.svg;
    document.body.appendChild(el);
    result.bindFunctions?.(el);
    result.bindFunctions?.(el);
    return result.svg;
  }, FLOW);
  expect(svg).not.toContain('foreignObject');
  expect(svg).not.toMatch(/<(div|b|strong)[ >]/);
  expect(svg).toContain('<desc>&lt;div');
  const mounted = await labels(page);
  expect(mounted).toHaveLength(3);
  expect(mounted.every((l) => l.holders === 1)).toBe(true);
});

test('mountHtmlLabels(el) mounts a stored svg string', async ({ page }) => {
  await open(page);
  const count = await page.evaluate(async (src) => {
    await window.mermaid.registerPlugins([window.mermaidHtmlLabels.htmlLabels]);
    const { svg } = await window.mermaid.render('d1', src);
    const el = document.createElement('div');
    el.id = 'd';
    el.innerHTML = JSON.parse(JSON.stringify(svg)) as string;
    document.body.appendChild(el);
    return window.mermaidHtmlLabels.mountHtmlLabels(el);
  }, FLOW);
  expect(count).toBe(3);
  expect((await labels(page)).map((l) => l.html)).toContain('Alpha <b>one</b>');
});

test('what is mounted has been sanitized', async ({ page }) => {
  await open(page);
  const source = [
    'flowchart TB',
    '  A["<img src=x onerror=window.pwned=1> image"]',
    "  B[\"<a href='javascript:window.pwned=2'>bad</a> <a href='https://mermaid.js.org' target='_blank'>good</a>\"]",
    '  C["<span style=\'position:fixed;top:0;background:url(https://example.com/x.png);color:red\'>styled</span>"]',
    '  D["<script>window.pwned=3</script>script"]',
    '  E["<iframe src=https://example.com></iframe> List<T>"]',
  ].join('\n');
  await run(page, source);
  const seen = await page.evaluate(() => {
    const root = document.querySelector('#d')!;
    const span = root.querySelector<HTMLElement>('span[style]');
    return {
      pwned: window.pwned,
      handlers: root.querySelectorAll('[onerror]').length,
      hrefs: [...root.querySelectorAll('a')].map((a) => a.getAttribute('href')),
      rels: [...root.querySelectorAll('a')].map((a) => a.getAttribute('rel')),
      style: span?.getAttribute('style'),
      color: span?.style.color,
      position: span?.style.position,
      image: span?.style.backgroundImage,
      scripts: root.querySelectorAll('script').length,
      frames: root.querySelectorAll('iframe').length,
      text: root.textContent,
    };
  });
  expect(seen.pwned).toBeUndefined();
  expect(seen.handlers).toBe(0);
  expect(seen.hrefs).toEqual([null, 'https://mermaid.js.org']);
  expect(seen.rels).toEqual([null, 'noopener noreferrer']);
  // The declarations that position the element or load something are gone; the colour stays.
  expect(seen.color).toBe('red');
  expect(seen.position).toBe('');
  expect(seen.image).toBe('');
  expect(seen.style).not.toMatch(/url\(|fixed|top/);
  expect(seen.scripts).toBe(0);
  expect(seen.frames).toBe(0);
  // Text shaped like a tag that the plugin does not allow is shown, not lost.
  expect(seen.text).toContain('List<T>');
  expect(seen.text).not.toContain('window.pwned=3');
});

test('ruby, bidi and sectioning elements are mounted, and the label is sized for them', async ({
  page,
}) => {
  await open(page);
  const ruby = '<ruby>漢字<rp>(</rp><rt>かんじ</rt><rp>)</rp></ruby>';
  const source = [
    'flowchart TB',
    `  A["${ruby}"]`,
    '  P["漢字"]',
    '  B["<ruby>東京<rt lang=ja>とうきょう</rt></ruby>"]',
    '  C["<bdo dir=rtl>abc</bdo> <bdi>x</bdi> long<wbr>word <time datetime=2026-12-14>today</time>"]',
    '  D["<section><address>Addr</address></section>"]',
    '  E["<details><summary>more</summary>hidden</details> <button>go</button> <dialog open>d</dialog>"]',
  ].join('\n');
  await run(page, source);
  const [a, plain, b, c, d, e] = await labels(page);
  expect(a!.html).toBe(ruby);
  expect(b!.html).toBe('<ruby>東京<rt lang="ja">とうきょう</rt></ruby>');
  expect(c!.html).toBe(
    '<bdo dir="rtl">abc</bdo> <bdi>x</bdi> long<wbr>word <time datetime="2026-12-14">today</time>'
  );
  expect(d!.html).toBe('<section><address>Addr</address></section>');
  // What the plugin leaves out of DOMPurify's list is shown as written, as any unknown tag is.
  expect(e!.html).toBe(
    '&lt;details&gt;&lt;summary&gt;more&lt;/summary&gt;hidden&lt;/details&gt; ' +
      '&lt;button&gt;go&lt;/button&gt; &lt;dialog open&gt;d&lt;/dialog&gt;'
  );
  // The annotation is drawn above its base, and the label was measured with it.
  const seen = await page.evaluate(() => {
    const box = (sel: string) => document.querySelector(`#d ${sel}`)!.getBoundingClientRect();
    return { rt: box('rt'), ruby: box('ruby'), rp: box('rp').width };
  });
  expect(seen.rp).toBe(0);
  expect(seen.rt.bottom).toBeLessThanOrEqual(seen.ruby.top + seen.ruby.height / 2);
  expect(a!.height).toBeGreaterThan(plain!.height);
  for (const label of [a!, b!, c!, d!]) {
    expect(label.contentWidth!).toBeLessThanOrEqual(label.width);
    expect(label.contentHeight!).toBeLessThanOrEqual(label.height);
  }
});

test('hostile labels run nothing once mounted', async ({ page }) => {
  await open(page);
  // v12's XSS sources as written, and every hostile text (v12's and core's payloads) as a node
  // label and an edge label.
  const sources = hostileLabelSources().map(([, source]) => source);
  const seen = await page.evaluate(async (all) => {
    const trap = (): void => void (window.pwned = 1);
    Object.assign(window, { alert: trap, xssAttack: trap, msgbox: trap });
    await window.mermaid.registerPlugins([window.mermaidHtmlLabels.htmlLabels]);
    const root = document.createElement('div');
    root.id = 'd';
    document.body.appendChild(root);
    let mounted = 0;
    for (const [i, source] of all.entries()) {
      // A diagram v13 rejects draws nothing: there is nothing to mount.
      const result = await window.mermaid.render(`d${i}`, source).catch(() => undefined);
      if (!result) continue;
      const el = document.createElement('div');
      el.innerHTML = result.svg;
      root.appendChild(el);
      result.bindFunctions?.(el);
      mounted += el.querySelectorAll('foreignObject').length;
    }
    // A failed image load reports late: give `onerror` handlers the time to run.
    await new Promise((resolve) => setTimeout(resolve, 500));
    const handlers = [...root.querySelectorAll('*')].filter((el) =>
      el.getAttributeNames().some((name) => name.startsWith('on'))
    );
    return {
      mounted,
      pwned: window.pwned,
      handlers: handlers.length,
      active: root.querySelectorAll('script, iframe, object, embed, style, link, form').length,
      links: [...root.querySelectorAll('[href], [src]')]
        .map((el) => (el.getAttribute('href') ?? el.getAttribute('src'))!)
        .filter((url) => /^\s*(javascript|vbscript|data|file|smb|obsidian):/i.test(url)),
    };
  }, sources);
  expect(seen.mounted).toBeGreaterThan(sources.length);
  expect(seen.pwned).toBeUndefined();
  expect(seen.handlers).toBe(0);
  expect(seen.active).toBe(0);
  expect(seen.links).toEqual([]);
});

test('linkSchemes decide which links a label keeps', async ({ page }) => {
  await open(page);
  const source =
    "flowchart LR\n  A[\"<a href='tel:123'>call</a> <a href='https://x.test'>web</a>\"]";
  await run(page, source, { linkSchemes: ['tel'] });
  const hrefs = await page.evaluate(() =>
    [...document.querySelectorAll('#d a')].map((a) => a.getAttribute('href'))
  );
  expect(hrefs).toEqual(['tel:123', null]);
});

test('keeps raster data: and external images, and refuses svg data: images (D854)', async ({
  page,
}) => {
  await open(page);
  const png =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const svgData =
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=';
  // The label's external image is preloaded before `render()` settles: keep it off the network.
  await page.route('https://example.test/pic.png', (route) =>
    route.fulfill({
      contentType: 'image/png',
      body: Buffer.from(png.slice(png.indexOf(',') + 1), 'base64'),
    })
  );
  const source = [
    'flowchart LR',
    `  A["<img src='${png}'> <img src='https://example.test/pic.png'> <img src='${svgData}'>"]`,
  ].join('\n');
  const out = await page.evaluate(
    async ([src]) => {
      await window.mermaid.registerPlugins([window.mermaidHtmlLabels.htmlLabels]);
      const result = await window.mermaid.render('d-img', src);
      const el = document.createElement('div');
      el.id = 'd';
      el.innerHTML = result.svg;
      document.body.appendChild(el);
      result.bindFunctions?.(el);
      return {
        srcs: [...el.querySelectorAll('img')].map((img) => img.getAttribute('src')),
        warnings: result.warnings.map((w) => w.code),
      };
    },
    [source] as const
  );
  expect(out.srcs).toEqual([png, 'https://example.test/pic.png', null]);
  expect(out.warnings).toEqual(['URL_REFUSED']);
});

test('stricter draws SVG labels and fetches nothing a label names', async ({ page }) => {
  await open(page);
  const requested: string[] = [];
  await page.route('http://probe.test/**', (route) => {
    requested.push(route.request().url());
    return route.fulfill({ status: 404 });
  });
  const source = [
    'flowchart LR',
    `  A["<img src='http://probe.test/img.png'> <b>bold</b>"]`,
    `  B["<span style='background:var(--x, url(http://probe.test/css.png))'>styled</span>"]`,
  ].join('\n');
  const out = await page.evaluate(
    async ([src]) => {
      window.mermaid.initialize({ securityLevel: 'stricter' });
      await window.mermaid.registerPlugins([window.mermaidHtmlLabels.htmlLabels]);
      const result = await window.mermaid.render('d-stricter', src);
      const el = document.createElement('div');
      el.id = 'd';
      el.innerHTML = result.svg;
      document.body.appendChild(el);
      result.bindFunctions?.(el);
      await new Promise((resolve) => setTimeout(resolve, 200));
      return {
        foreignObjects: el.querySelectorAll('foreignObject').length,
        texts: el.querySelectorAll('g.node text').length,
        warnings: result.warnings.map((w) => w.code),
      };
    },
    [source] as const
  );
  expect(out.foreignObjects).toBe(0);
  expect(out.texts).toBe(2);
  // Core warns too, for the tags an SVG label cannot draw.
  expect(out.warnings.filter((w) => w === 'HTML_LABELS_STRICTER')).toHaveLength(1);
  expect(requested).toEqual([]);
});

test('htmlLabels: false draws SVG labels, as without the plugin', async ({ page }) => {
  await open(page);
  await run(page, FLOW, { htmlLabels: false });
  await expect(page.locator('#d foreignObject')).toHaveCount(0);
  await expect(page.locator('#d g.node text')).toHaveCount(2);
});

test('a deterministic render draws SVG labels', async ({ page }) => {
  await open(page);
  await run(page, FLOW, { deterministic: true });
  await expect(page.locator('#d foreignObject')).toHaveCount(0);
});

test('a word wider than the wrap width stays whole and the label grows', async ({ page }) => {
  await open(page);
  await run(
    page,
    'flowchart LR\n  A["Pneumonoultramicroscopicsilicovolcanoconiosisandmoreandmore"]'
  );
  const [label] = await labels(page);
  expect(label!.width).toBeGreaterThan(200);
  expect(label!.contentWidth!).toBeLessThanOrEqual(label!.width);
});

const VIEWBOX_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="#ff3670"/></svg>';
const INTRINSIC_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" fill="#268bd2"/></svg>';

test('labels with <img> wait for images to load and size image-only and mixed labels on first render (#1577)', async ({
  page,
}) => {
  await page.route('**/test-img/logo-viewbox.svg', async (route) => {
    await new Promise((r) => setTimeout(r, 120));
    await route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      headers: { 'cache-control': 'public, max-age=3600' },
      body: VIEWBOX_SVG,
    });
  });
  await open(page);
  const source = [
    'flowchart TD',
    "  B[<img src='/test-img/logo-viewbox.svg'>]",
    '  B-->C[<img src="/test-img/logo-viewbox.svg"> more text <img src=\'/test-img/logo-viewbox.svg\'>]',
    "  B-->D(<img src='/test-img/logo-viewbox.svg'> some text)",
    '  B-->E(plain)',
  ].join('\n');
  await run(page, source);
  const mounted = await labels(page);
  expect(mounted).toHaveLength(4);
  const imageOnly = mounted.find((l) => l.html?.includes('<img') && !l.html.includes('text'))!;
  const twoImgs = mounted.find((l) => l.html?.includes('more text'))!;
  const oneImg = mounted.find((l) => l.html?.includes('some text'))!;
  const plain = mounted.find((l) => l.html === 'plain')!;

  // Image-only SVG without intrinsic size gets the 5×fontSize default (70px at 14px), not 0×21.
  expect(imageOnly.width).toBeGreaterThanOrEqual(70);
  expect(imageOnly.height).toBeGreaterThanOrEqual(70);
  expect(imageOnly.contentWidth!).toBeLessThanOrEqual(imageOnly.width);
  expect(imageOnly.contentHeight!).toBeLessThanOrEqual(imageOnly.height);

  // Mixed labels fit both the loaded image(s) and their text without clipping.
  expect(twoImgs.height).toBeGreaterThan(120);
  expect(twoImgs.contentWidth!).toBeLessThanOrEqual(twoImgs.width);
  expect(twoImgs.contentHeight!).toBeLessThanOrEqual(twoImgs.height);

  expect(oneImg.height).toBeGreaterThan(70);
  expect(oneImg.contentWidth!).toBeLessThanOrEqual(oneImg.width);
  expect(oneImg.contentHeight!).toBeLessThanOrEqual(oneImg.height);

  expect(plain.width).toBeGreaterThan(0);
  expect(plain.height).toBeGreaterThan(0);
});

test('labels with no-store intrinsic <img>, explicit width, and broken <img> size without collapsing (#1577)', async ({
  page,
}) => {
  await page.route('**/test-img/fixed-64.svg', async (route) => {
    await new Promise((r) => setTimeout(r, 80));
    await route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      headers: { 'cache-control': 'no-store' },
      body: INTRINSIC_SVG,
    });
  });
  await page.route('**/test-img/missing.png', async (route) => {
    await route.fulfill({ status: 404, body: '' });
  });
  await page.route('**/test-img/max-width-viewbox.svg', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      body: VIEWBOX_SVG,
    });
  });
  await open(page);
  const source = [
    'flowchart LR',
    "  A[<img src='/test-img/fixed-64.svg'> caption]",
    "  B[<img src='/test-img/fixed-64.svg' width='140'>]",
    "  C[<img src='/test-img/missing.png'>]",
    "  D[<img src='/test-img/max-width-viewbox.svg' style='max-width: 120px'>]",
  ].join('\n');
  await run(page, source);
  const mounted = await labels(page);
  expect(mounted).toHaveLength(4);
  const withCaption = mounted.find((l) => l.html?.includes('caption'))!;
  const explicit = mounted.find((l) => l.html?.includes('width="140"'))!;
  const broken = mounted.find((l) => l.html?.includes('missing.png'))!;
  const maxWidthOnly = mounted.find((l) => l.html?.includes('max-width-viewbox.svg'))!;

  // No-store 64×64 SVG + caption fits completely on first render.
  expect(withCaption.height).toBeGreaterThan(75);
  expect(withCaption.contentWidth!).toBeLessThanOrEqual(withCaption.width);
  expect(withCaption.contentHeight!).toBeLessThanOrEqual(withCaption.height);

  // Explicit width="140" keeps its aspect ratio (140×140) without vertical clipping.
  expect(explicit.width).toBeGreaterThanOrEqual(140);
  expect(explicit.height).toBeGreaterThanOrEqual(140);
  expect(explicit.contentWidth!).toBeLessThanOrEqual(explicit.width);
  expect(explicit.contentHeight!).toBeLessThanOrEqual(explicit.height);

  // Broken image-only label settles and does not collapse to 0 width.
  expect(broken.width).toBeGreaterThanOrEqual(70);

  // Image-only viewBox SVG with only max-width still gets a non-zero default size.
  expect(maxWidthOnly.width).toBeGreaterThanOrEqual(70);
  expect(maxWidthOnly.height).toBeGreaterThanOrEqual(70);
  expect(maxWidthOnly.contentWidth!).toBeLessThanOrEqual(maxWidthOnly.width);
  expect(maxWidthOnly.contentHeight!).toBeLessThanOrEqual(maxWidthOnly.height);
});

test("an image fills a node's label widened to minNodeWidth, and a narrower one is centred, as in v12 (mermaid-js/mermaid#9229)", async ({
  page,
}) => {
  await page.route('**/test-img/fixed-64.svg', (route) =>
    route.fulfill({ status: 200, contentType: 'image/svg+xml', body: INTRINSIC_SVG })
  );
  await open(page);
  const source = [
    'flowchart LR',
    "  A[<img src='/test-img/fixed-64.svg'> pic]",
    "  B[<img src='/test-img/fixed-64.svg' width='40'> a caption that wraps the label]",
    "  C((<img src='/test-img/fixed-64.svg'> pic))",
  ].join('\n');
  await run(page, source);
  const shown = await page.evaluate(() =>
    [...document.querySelectorAll('#d g.mermaid-html-label foreignObject')].map((holder) => {
      const wrapper = holder.firstElementChild as HTMLElement;
      const box = wrapper.getBoundingClientRect();
      const img = wrapper.querySelector('img')!.getBoundingClientRect();
      return {
        node: holder.closest('g.node')?.getAttribute('data-id'),
        width: Number(holder.getAttribute('width')),
        imageWidth: img.width,
        // How far the image's centre is from the label's.
        offCentre: Math.abs(img.left + img.width / 2 - (box.left + box.width / 2)),
      };
    })
  );
  const [short, sized, round] = ['A', 'B', 'C'].map((id) => shown.find((l) => l.node === id));
  // A rectangle's label is at least minNodeWidth (120 px), and an image beside text fills it.
  expect(short!.width).toBeGreaterThanOrEqual(120);
  expect(short!.imageWidth).toBeGreaterThanOrEqual(119);
  // An image with its own width stays that wide, centred as the text is.
  expect(sized!.imageWidth).toBeCloseTo(40, 0);
  expect(sized!.offCentre).toBeLessThan(1);
  // v12 did not widen a circle's label.
  expect(round!.width).toBeLessThan(120);
});

test("a state's label is widened to minNodeWidth too, and wrappingWidth still caps a widened label, as in v12 (D930)", async ({
  page,
}) => {
  await page.route('**/test-img/fixed-64.svg', (route) =>
    route.fulfill({ status: 200, contentType: 'image/svg+xml', body: INTRINSIC_SVG })
  );
  await open(page);
  /** The width of each mounted label in `#d`, and of the image in it. */
  const shown = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('#d g.mermaid-html-label foreignObject')].map((holder) => ({
        width: Number(holder.getAttribute('width')),
        imageWidth: holder.querySelector('img')!.getBoundingClientRect().width,
      }))
    );
  await run(page, 'stateDiagram-v2\n  state "<img src=\'/test-img/fixed-64.svg\'> pic" as s1');
  const [state] = await shown();
  expect(state!.width).toBeGreaterThanOrEqual(120);
  expect(state!.imageWidth).toBeGreaterThanOrEqual(119);

  // `minNodeWidth` (120) over `wrappingWidth` (80): the label is no wider than it wraps at, as
  // v12 set its width under a max-width.
  await page.evaluate(() => document.querySelector('#d')!.remove());
  await run(page, "flowchart LR\n  A[<img src='/test-img/fixed-64.svg'> pic]", {
    flowchart: { wrappingWidth: 80 },
  });
  const [capped] = await shown();
  expect(capped!.width).toBeLessThanOrEqual(81);
  expect(capped!.imageWidth).toBeLessThanOrEqual(81);
});

test('text before and after a failed image fits its HTML label (#9223)', async ({ page }) => {
  await page.route('**/test-img/missing.png', (route) => route.fulfill({ status: 404, body: '' }));
  await open(page);
  await run(
    page,
    [
      'flowchart TD',
      "  A[\"<img src='/test-img/missing.png' style='height: auto'> Text after image\"]",
      '  B["Text before image <img src=\'/test-img/missing.png\'>"]',
      "  C[\"<img src='/test-img/missing.png' alt='Logo'> With alt text\"]",
    ].join('\n')
  );

  // Wait for the mounted images to fail too, so the browser has laid out the icon or alt text.
  const images = page.locator('#d foreignObject img');
  await expect(images).toHaveCount(3);
  await expect
    .poll(() =>
      images.evaluateAll((imgs) =>
        imgs.every(
          (img) => img instanceof HTMLImageElement && img.complete && img.naturalWidth === 0
        )
      )
    )
    .toBe(true);
  const mounted = await labels(page);
  expect(mounted).toHaveLength(3);
  for (const label of mounted) {
    expect(label.contentHeight!).toBeLessThanOrEqual(label.height);
  }
});

test('text shaped like an allowed tag that draws nothing warns HTML_LABEL_EMPTIED (#8989)', async ({
  page,
}) => {
  await open(page);
  const source = [
    'sequenceDiagram',
    '  A->>B: <table data>',
    '  B-->>A: rows, then <table data> again',
    '  A->>B: <unknown tag> stays',
    '  B->>A: a <p> b, <b>bold</b>, <span><img src="x.png"></span>',
  ].join('\n');
  const out = await page.evaluate(
    async ([src]) => {
      await window.mermaid.registerPlugins([window.mermaidHtmlLabels.htmlLabels]);
      const result = await window.mermaid.render('d-empty', src);
      return result.warnings.filter((w) => w.code === 'HTML_LABEL_EMPTIED').map((w) => w.message);
    },
    [source] as const
  );
  expect(out).toEqual([
    expect.stringContaining('"<table data>" was read as <table>'),
    expect.stringContaining('"rows, then <table data> again" was read as <table>'),
  ]);
});

test('preserves base bold and italic styles in requirement and state diagrams (#9369)', async ({
  page,
}) => {
  const styles = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('#d g.mermaid-html-label foreignObject')].map((holder) => {
        const wrapper = holder.firstElementChild as HTMLElement;
        const cs = getComputedStyle(wrapper);
        return {
          text: wrapper.textContent.trim(),
          fontWeight: Number(cs.fontWeight),
          fontStyle: cs.fontStyle,
        };
      })
    );

  await open(page);
  await run(
    page,
    [
      'requirementDiagram',
      'requirement test_req:::important {',
      '  id: 1',
      '  text: the test text.',
      '}',
      'element test_entity {',
      '  type: simulation',
      '}',
      'classDef important font-weight:bold',
    ].join('\n')
  );
  const req = await styles();
  const reqBy = (t: string) => req.find((r) => r.text === t);
  expect(reqBy('test_req')?.fontWeight).toBeGreaterThanOrEqual(700);
  expect(reqBy('test_entity')?.fontWeight).toBeGreaterThanOrEqual(700);
  expect(reqBy('ID: 1')?.fontWeight).toBeGreaterThanOrEqual(700);
  expect(reqBy('Type: simulation')?.fontWeight).toBe(400);

  await page.evaluate(() => document.querySelector('#d')!.remove());
  await run(
    page,
    [
      'stateDiagram-v2',
      'classDef movement font-style:italic',
      'classDef badBadEvent fill:#f00,color:white,font-weight:bold',
      '[*] --> Still',
      'Still --> Moving:::movement',
      'Moving --> Crash:::movement',
      'Crash:::badBadEvent --> [*]',
    ].join('\n')
  );
  const state = await styles();
  const stateBy = (t: string) => state.find((r) => r.text === t);
  expect(stateBy('Still')).toMatchObject({ fontWeight: 400, fontStyle: 'normal' });
  expect(stateBy('Moving')).toMatchObject({ fontWeight: 400, fontStyle: 'italic' });
  expect(stateBy('Crash')?.fontWeight).toBeGreaterThanOrEqual(700);
  expect(stateBy('Crash')?.fontStyle).toBe('italic');
});

const REDUX_USECASE = `---
config:
  theme: redux-color
---
usecase-beta
direction LR
actor Customer
systemBoundary Catalogue
  Browse("Browse catalogue")
end
systemBoundary Payment
  Checkout("Checkout")
end
Customer --> Browse
Browse --> Checkout
Checkout ..> : include Browse`;

const REDUX_USECASE_ROTATE = `---
config:
  theme: redux-color
  usecase:
    colorScheme: rotate
---
usecase-beta
direction LR
actor Customer
actor Auditor
Browse("Browse catalogue")
Checkout("Checkout")
Customer --> Browse
Browse --> Checkout
Auditor --> Checkout`;

const RECURSIVE_FONT_STYLE = `@font-face {
  font-family: 'Recursive Variable';
  font-style: normal;
  font-weight: 300 1000;
  src: url(/recursive-latin.woff2) format('woff2-variations');
  unicode-range: U+0000-00FF;
}`;

test('usecase labels under theme: redux-color wait for Recursive Variable and do not clip (#9379)', async ({
  page,
}) => {
  const fontBytes = readFileSync(RECURSIVE_WOFF2);
  await page.route('**/recursive-latin.woff2', async (route) => {
    // Hold the webfont briefly so measuring before it loads would capture narrower Arial widths.
    await new Promise((r) => setTimeout(r, 80));
    await route.fulfill({ body: fontBytes, contentType: 'font/woff2' });
  });
  await open(page);
  await page.addStyleTag({ content: RECURSIVE_FONT_STYLE });

  // 1) render() + bindFunctions() (as used by the docs site and SPAs) on a cold page where
  //    Recursive Variable has not been downloaded yet.
  const first = await page.evaluate(async (src) => {
    const before = document.fonts.check('400 14px "Recursive Variable"', 'Customer');
    await window.mermaid.registerPlugins([window.mermaidHtmlLabels.htmlLabels]);
    const host = document.createElement('div');
    host.id = 'd-redux-render';
    document.body.appendChild(host);
    const result = await window.mermaid.render('redux-usecase-render', src);
    host.innerHTML = result.svg;
    result.bindFunctions?.(host);
    const after = document.fonts.check('400 14px "Recursive Variable"', 'Customer');
    const items = [...host.querySelectorAll('g.mermaid-html-label')].map((g) => {
      const fo = g.querySelector('foreignObject')!;
      const wrapper = fo.firstElementChild as HTMLElement;
      const range = document.createRange();
      range.selectNodeContents(wrapper);
      return {
        text: wrapper.textContent.trim(),
        width: Number(fo.getAttribute('width')),
        textWidth: range.getBoundingClientRect().width,
        scrollWidth: wrapper.scrollWidth,
      };
    });
    return { before, after, items };
  }, REDUX_USECASE);

  expect(first.before).toBe(false);
  expect(first.after).toBe(true);
  expect(first.items.map((i) => i.text)).toEqual(
    expect.arrayContaining(['Customer', 'Catalogue', 'Payment', '«include»'])
  );
  for (const item of first.items) {
    expect(item.textWidth, `${item.text} text width`).toBeLessThanOrEqual(item.width);
    expect(item.scrollWidth, `${item.text} scroll width`).toBeLessThanOrEqual(item.width);
  }

  // 2) Reload onto a cold page so run() also starts with Recursive Variable unloaded.
  await open(page);
  await page.addStyleTag({ content: RECURSIVE_FONT_STYLE });
  const beforeRun = await page.evaluate(() =>
    document.fonts.check('400 14px "Recursive Variable"', 'Auditor')
  );
  expect(beforeRun).toBe(false);
  await run(page, REDUX_USECASE_ROTATE);
  const second = await page.evaluate(() => ({
    after: document.fonts.check('400 14px "Recursive Variable"', 'Auditor'),
    items: [...document.querySelectorAll('#d g.mermaid-html-label')].map((g) => {
      const fo = g.querySelector('foreignObject')!;
      const wrapper = fo.firstElementChild as HTMLElement;
      const range = document.createRange();
      range.selectNodeContents(wrapper);
      return {
        text: wrapper.textContent.trim(),
        width: Number(fo.getAttribute('width')),
        textWidth: range.getBoundingClientRect().width,
        scrollWidth: wrapper.scrollWidth,
      };
    }),
  }));
  expect(second.after).toBe(true);
  expect(second.items.map((i) => i.text)).toEqual(expect.arrayContaining(['Customer', 'Auditor']));
  for (const item of second.items) {
    expect(item.textWidth, `${item.text} text width`).toBeLessThanOrEqual(item.width);
    expect(item.scrollWidth, `${item.text} scroll width`).toBeLessThanOrEqual(item.width);
  }
});
