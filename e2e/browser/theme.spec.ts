/**
 * Theming in a real browser (#13 gaps): host CSS variables re-theme a rendered diagram without
 * a re-render (R-THEME-3), `theme: 'auto'` follows prefers-color-scheme, and the literal
 * colours written with `cssVariables: false` equal what the browser computes from the CSS
 * variable rules (color-mix and friends).
 */
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fixturePath } from '../helpers/mmd-snapshots.ts';
import { assertInert, streamWriter } from '../../packages/core/src/svg/index.ts';
import {
  contrastRatio,
  createTheme,
  loadTheme,
  type Rgba,
  type ThemeSpec,
} from '../../packages/core/src/theme/index.ts';
import { channels, computedPaints, openHarness } from './page.ts';

const SIMPLE = 'flowchart LR\n  A[Start] --> B{Choice}\n  B -- yes --> C[(Store)]';
const firstRectFill = `getComputedStyle(document.querySelector('.diagram svg .node rect, .diagram svg .node path')).fill`;

// D570: `default` pins v12's `mainBkg`, so the host's `--mermaid-mainBkg` repaints nodes and
// `--mermaid-primaryColor` does not.
test('setting --mermaid-mainBkg on the host re-themes without re-rendering', async ({ page }) => {
  await openHarness(page);
  await page.evaluate((code) => window.v13.mount(code, { config: { theme: 'default' } }), SIMPLE);
  const markup = await page.locator('.diagram').innerHTML();
  const before = await page.evaluate(firstRectFill);
  expect(before).toBe('rgb(236, 236, 255)'); // default theme mainBkg #ececff

  const setHost = (name: string, value: string) =>
    page.evaluate(
      ([n, v]) => document.querySelector<HTMLElement>('.diagram')!.style.setProperty(n, v),
      [name, value]
    );
  await setHost('--mermaid-primaryColor', '#00ff00');
  expect(await page.evaluate(firstRectFill)).toBe(before);
  await setHost('--mermaid-mainBkg', '#ff0000');
  expect(await page.evaluate(firstRectFill)).toBe('rgb(255, 0, 0)');
  expect(await page.locator('.diagram').innerHTML()).toBe(markup);
});

test('under base, --mermaid-primaryColor on the host turns the cluster fill without re-rendering (#797)', async ({
  page,
}) => {
  await openHarness(page);
  const code = 'flowchart LR\n  subgraph group [Group]\n    A[Start] -- label --> B[End]\n  end';
  await page.evaluate((c) => window.v13.mount(c, { config: { theme: 'base' } }), code);
  const markup = await page.locator('.diagram').innerHTML();
  const clusterFill = `getComputedStyle(document.querySelector('.diagram svg .cluster rect')).fill`;
  const near = (got: unknown, want: number[]) => {
    const c = channels(String(got));
    return typeof c !== 'string' && want.every((v, i) => Math.abs(v - c[i]) <= 1);
  };
  // base tertiaryColor: v12 adjust('#fff4dd', { h: 180, l: 5 }) = #f6f9ff.
  expect(near(await page.evaluate(clusterFill), [246, 249, 255])).toBe(true);

  await page.evaluate(() =>
    document
      .querySelector<HTMLElement>('.diagram')!
      .style.setProperty('--mermaid-primaryColor', '#3366cc')
  );
  // v12 adjust('#3366cc', { h: 180, l: 5 }) = hsl(40, 60%, 55%) = #d1a347.
  const after = String(await page.evaluate(clusterFill));
  expect(near(after, [209, 163, 71]), after).toBe(true);
  expect(await page.locator('.diagram').innerHTML()).toBe(markup);
});

test('contrast text follows a host override of the base colour it sits on (R-THEME-4)', async ({
  page,
}) => {
  await openHarness(page);
  await page.evaluate((code) => window.v13.mount(code, { config: { theme: 'default' } }), SIMPLE);
  const label = `getComputedStyle(document.querySelector('.diagram svg .node text')).fill`;
  expect(channels(await page.evaluate(label))).toEqual([51, 51, 51, 1]); // textColor #333 on #ececff
  await page.evaluate(() =>
    document
      .querySelector<HTMLElement>('.diagram')!
      .style.setProperty('--mermaid-mainBkg', '#000000')
  );
  // #333 on black fails AA, so the ink flips to the background colour (white). Nodes sit on
  // `mainBkg`, which `default` pins (D570), so the host overrides that, not `primaryColor`.
  expect(channels(await page.evaluate(label))).toEqual([255, 255, 255, 1]);
});

function themedStyle(
  spec: ThemeSpec,
  rules: Record<string, string>,
  name: string,
  hostVars: Record<string, string>
): string {
  const vars = createTheme(spec, { rules });
  vars.color(name);
  const decls = Object.entries<string>({ ...vars.rootStyle(), ...hostVars })
    .map(([k, v]) => `${k}:${v}`)
    .join(';');
  return `${decls};color:var(--_${name})`;
}

async function assertCssMatchesLit(
  page: Page,
  cases: readonly (readonly [string, string, string])[]
): Promise<void> {
  const got = await page.evaluate(
    (all) =>
      all.map(([label, style, lit]) => {
        const a = document.createElement('div');
        const b = document.createElement('div');
        a.setAttribute('style', style);
        b.style.color = lit;
        document.body.append(a, b);
        return [label, getComputedStyle(a).color, getComputedStyle(b).color] as const;
      }),
    cases
  );
  const off = got.filter(([, css, lit]) => {
    const [x, y] = [channels(css), channels(lit)];
    return (
      typeof x === 'string' ||
      typeof y === 'string' ||
      x.some((v, i) => Math.abs(v - y[i]) > (i === 3 ? 0.01 : 1))
    );
  });
  expect(off).toEqual([]);
}

function toRgba(css: string, label: string): Rgba {
  const c = channels(css);
  expect(Array.isArray(c) && c.length === 4, `${label}: ${css}`).toBe(true);
  const [r, g, b, a] = c as number[];
  return [r, g, b, a];
}

test('contrast(), invert(), lightenHsl(), darkenHsl() and adjust() CSS equals the JS-computed literal on many backgrounds', async ({
  page,
}) => {
  await openHarness(page);
  const base = await loadTheme('base');
  const rules = {
    inv: 'invert(primaryColor)',
    ink: 'contrast(primaryColor, #333333, #ffffff)',
    ink2: 'contrast(primaryColor, #ffffff, #333333)',
    up: 'lightenHsl(primaryColor, 20%)',
    down: 'darkenHsl(primaryColor, 15%)',
    adj: 'adjust(primaryColor, 15, 15, 15)',
    adj2: 'adjust(primaryColor, -15, 40, -255)',
  };
  const cases: [string, string, string][] = [];
  for (const bg of ['#000000', '#ffffff', '#777777', '#3366cc', '#fff5ad', '#552222', '#c0ffee']) {
    for (const name of ['inv', 'ink', 'ink2', 'up', 'down', 'adj', 'adj2']) {
      const lit = createTheme(base, {
        rules,
        cssVariables: false,
        themeVariables: { primaryColor: bg },
      }).color(name);
      cases.push([
        `${name}@${bg}`,
        themedStyle(base, rules, name, { '--mermaid-primaryColor': bg }),
        lit,
      ]);
    }
  }
  await assertCssMatchesLit(page, cases);
});

test('nested contrast() CSS equals JS across backgrounds, including indirect, deep, cross-bg and translucent bgs (#1360)', async ({
  page,
}) => {
  await openHarness(page);
  const dark = await loadTheme('dark');
  const forest = await loadTheme('forest');
  const rules = {
    tag: 'contrast(primaryColor, textColor, contrast(primaryColor, #000000, #ffffff))',
    inner: 'contrast(primaryColor, #000000, #ffffff)',
    indirect: 'contrast(primaryColor, textColor, inner)',
    inA: 'contrast(primaryColor, contrast(primaryColor, #ffcc00, textColor), #333333)',
    deep: 'contrast(primaryColor, #777777, contrast(primaryColor, #cccccc, contrast(primaryColor, #333333, contrast(primaryColor, #000000, #ffffff))))',
    alpha: 'contrast(primaryColor, #cccccc80, contrast(primaryColor, #000000, #ffffff))',
    cross: 'contrast(primaryColor, #cccccc, contrast(secondaryColor, #000000, #ffffff))',
  };
  const bgs = [
    '#000000',
    '#1f2020',
    '#333333',
    '#555555',
    '#606060',
    '#777777',
    '#999999',
    '#cccccc',
    '#ffffff',
    '#3366cc',
    '#fff5ad',
    '#552222',
    '#c0ffee',
  ];
  const cases: [string, string, string][] = [];
  for (const spec of [dark, forest]) {
    for (const bg of bgs) {
      for (const name of ['tag', 'indirect', 'inA', 'deep'] as const) {
        const lit = createTheme(spec, {
          rules,
          cssVariables: false,
          themeVariables: { primaryColor: bg },
        }).color(name);
        cases.push([
          `${spec.name}:${name}@${bg}`,
          themedStyle(spec, rules, name, { '--mermaid-primaryColor': bg }),
          lit,
        ]);
      }
    }
  }
  // Translucent candidate ink keeps its alpha when selected and switches to opaque ink otherwise.
  for (const [bg, want] of [
    ['#000000', '#cccccc80'],
    ['#606060', '#ffffff'],
  ] as const) {
    cases.push([
      `dark:alpha@${bg}`,
      themedStyle(dark, rules, 'alpha', { '--mermaid-primaryColor': bg }),
      want,
    ]);
  }
  // Translucent host background never leaks alpha onto opaque ink (2–4 piece and 5+ piece paths).
  for (const name of ['tag', 'deep'] as const) {
    const lit = createTheme(dark, {
      rules,
      cssVariables: false,
      themeVariables: { primaryColor: '#ffffff' },
    }).color(name);
    cases.push([
      `dark:${name}@translucent-white`,
      themedStyle(dark, rules, name, { '--mermaid-primaryColor': 'rgba(255, 255, 255, 0.8)' }),
      lit,
    ]);
  }
  // Cross-background nesting, including differing alphas on bg1 vs bg2 (no color-mix skew).
  for (const bg1 of ['#111111', '#606060', '#cccccc', '#ffffff']) {
    for (const bg2 of ['#111111', '#ffffff']) {
      const lit = createTheme(dark, {
        rules,
        cssVariables: false,
        themeVariables: { primaryColor: bg1, secondaryColor: bg2 },
      }).color('cross');
      cases.push([
        `dark:cross@${bg1}/${bg2}`,
        themedStyle(dark, rules, 'cross', {
          '--mermaid-primaryColor': bg1,
          '--mermaid-secondaryColor': bg2,
        }),
        lit,
      ]);
    }
  }
  cases.push([
    'dark:cross@alpha-diff',
    themedStyle(dark, rules, 'cross', {
      '--mermaid-primaryColor': '#cccccc',
      '--mermaid-secondaryColor': 'rgba(255, 255, 255, 0.25)',
    }),
    '#000000',
  ]);
  await assertCssMatchesLit(page, cases);
});

test('dark requirement and class edge-label tags keep >= 4.5:1 ink under light host variables (#1360)', async ({
  page,
}) => {
  await openHarness(page);
  const diagrams = [
    [
      'requirement',
      'requirementDiagram\n  requirement r1 {\n    id: 1\n    text: "the text"\n    risk: low\n    verifymethod: test\n  }\n  element e1 {\n    type: module\n  }\n  e1 - satisfies -> r1',
    ],
    ['class', 'classDiagram\n  A --> B : uses'],
  ] as const;
  const setHostVar = (name: string, value: string | null) =>
    page.evaluate(
      ([n, v]) => {
        const el = document.querySelector<HTMLElement>('.diagram');
        if (!el) return;
        if (v === null) el.style.removeProperty(n);
        else el.style.setProperty(n, v);
      },
      [name, value] as const
    );
  const readTag = () =>
    page.evaluate(() => ({
      fill: getComputedStyle(document.querySelector('.diagram svg .edgeLabel rect')!).fill,
      ink: getComputedStyle(document.querySelector('.diagram svg .edgeLabel text')!).fill,
    }));

  for (const [kind, code] of diagrams) {
    await setHostVar('--mermaid-background', null);
    await setHostVar('--mermaid-edgeLabelBackground', null);
    await page.evaluate((c) => window.v13.mount(c, { config: { theme: 'dark' } }), code);
    // Default dark tag: #cccccc ink on #333333 fill.
    expect(channels((await readTag()).ink), `${kind} default dark ink`).toEqual([204, 204, 204, 1]);

    for (const prop of ['--mermaid-background', '--mermaid-edgeLabelBackground'] as const) {
      for (const hostBg of ['#ffffff', '#f4f4f4', '#cccccc', '#606060', '#111111']) {
        await setHostVar(prop, hostBg);
        const { fill, ink } = await readTag();
        expect(
          contrastRatio(toRgba(ink, `${kind} ink`), toRgba(fill, `${kind} fill`)),
          `${kind} ${prop}=${hostBg} (${ink} on ${fill})`
        ).toBeGreaterThanOrEqual(4.5);
      }
      // On white, the inner fallback flips to black (#000000), not frozen #ffffff.
      await setHostVar(prop, '#ffffff');
      expect(channels((await readTag()).ink), `${kind} ${prop}=#ffffff`).toEqual([0, 0, 0, 1]);
      await setHostVar(prop, null);
    }
  }
});

test("theme 'auto' follows prefers-color-scheme without re-rendering", async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openHarness(page);
  await page.evaluate((code) => window.v13.mount(code, { config: { theme: 'auto' } }), SIMPLE);
  const light = await computedPaints(page);
  expect(await page.evaluate(firstRectFill)).toBe('rgb(255, 255, 255)'); // redux-color mainBkg

  await page.emulateMedia({ colorScheme: 'dark' });
  const dark = await computedPaints(page);
  expect(await page.evaluate(firstRectFill)).toBe('rgb(31, 32, 32)'); // dark primaryColor #1f2020
  expect(dark).not.toEqual(light);
});

function samePaint(a: string, b: string): boolean {
  const parse = (s: string) => /^(\w+) fill=(.*) stroke=(.*)$/.exec(s)!;
  const [, tagA, fillA, strokeA] = parse(a);
  const [, tagB, fillB, strokeB] = parse(b);
  // Each SVG paints with its own gradient (D182); the stops are compared on their own.
  const own = (x: string) => x.replace(/^url\("#[\w-]+-gradient"\)$/, 'gradient');
  const close = (x: string, y: string) => {
    [x, y] = [own(x), own(y)];
    const [cx, cy] = [channels(x), channels(y)];
    if (typeof cx === 'string' || typeof cy === 'string') return x === y;
    return cx.every((v, i) => Math.abs(v - cy[i]) <= (i === 3 ? 0.01 : 1));
  };
  return tagA === tagB && close(fillA, fillB) && close(strokeA, strokeB);
}

const THEMED = readFileSync(fixturePath('flowchart/baseline/themes/redux.mmd'), 'utf8').replace(
  /^---[\s\S]*?---\n/,
  ''
);

for (const theme of [
  'redux-color',
  'redux',
  'redux-dark',
  'redux-dark-color',
  'default',
  'dark',
  'forest',
  'neutral',
  'base',
  'neo',
  'neo-dark',
]) {
  for (const themeVariables of [undefined, { primaryColor: '#3366cc', lineColor: '#aa5500' }]) {
    const label = themeVariables ? ' with overrides' : '';
    test(`${theme}${label}: literal colours equal the browser's computed CSS-variable colours`, async ({
      page,
    }) => {
      await openHarness(page);
      const config = { theme, themeVariables };
      await page.evaluate(
        async ([code, cfg]) => {
          await window.v13.mount(code, { config: cfg, idPrefix: 'vars' });
          const lit = document.createElement('div');
          lit.id = 'literal';
          document.body.appendChild(lit);
          await window.v13.mount(code, { config: cfg, idPrefix: 'lit', cssVariables: false }, lit);
        },
        [THEMED, config] as const
      );
      const vars = await computedPaints(page, 'body > .diagram svg');
      const literal = await computedPaints(page, '#literal svg');
      expect(literal.length).toBeGreaterThan(10);
      expect(literal.length).toBe(vars.length);
      // Same paint per element, each channel within 1/255 (sRGB rounding).
      const off = literal.filter((lit, i) => !samePaint(lit, vars[i]));
      expect(off.map((lit) => `${lit}  vs  ${vars[literal.indexOf(lit)]}`)).toEqual([]);
      const stops = (sel: string) =>
        page.evaluate(
          (q) => [...document.querySelectorAll(q)].map((n) => getComputedStyle(n).stopColor),
          `${sel} stop`
        );
      expect(await stops('#literal svg')).toEqual(await stops('body > .diagram svg'));
    });
  }
}

test('the gradient’s stops follow --mermaid-gradientStart and --mermaid-gradientStop (D182)', async ({
  page,
}) => {
  const theme = createTheme(await loadTheme('redux-color'), {
    themeVariables: { useGradient: true },
    idPrefix: () => 'g1',
  });
  const w = streamWriter({ gradient: theme.gradient() });
  w.open('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [0, 0, 100, 20] });
  w.leaf('rect', { x: 0, y: 0, width: 100, height: 20, fill: theme.outline('nodeBorder') });
  w.close();
  const svg = w.finish();
  assertInert(svg);
  await page.setContent(`<div class="diagram">${svg}</div>`);
  const stops = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.diagram stop')].map((s) => getComputedStyle(s).stopColor)
    );
  expect(await stops()).toEqual(['rgb(0, 66, 235)', 'rgb(235, 0, 66)']); // #0042eb, #eb0042
  await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('.diagram')!;
    host.style.setProperty('--mermaid-gradientStart', '#00ff00');
    host.style.setProperty('--mermaid-gradientStop', 'rgb(1 2 3)');
  });
  expect(await stops()).toEqual(['rgb(0, 255, 0)', 'rgb(1, 2, 3)']);
});
