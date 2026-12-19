/**
 * The edge-label tag centres its label line box uniformly in the tag rect (D943, replacing D716),
 * matching node labels and HTML labels: rendered in the browser, every tag's text anchor sits on
 * the tag rect's horizontal centre, its SVG line box sits within 0.5 px vertically, horizontal
 * ink sits within 0.6 px (allowing glyph sidebearing asymmetry such as `l` vs `k` in `link`),
 * and labels without descenders have their vertical ink centre within 0.5 px of the tag rect's
 * centre.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/** Every class relationship type: both descender-free and descender labels in one diagram. */
const SOURCE = readFileSync(
  join(import.meta.dirname, '../diagrams/class-diagram/baseline/relationships/all-types.mmd'),
  'utf8'
);

/** Labels without descenders whose cap/ascender-to-baseline ink sits at the tag's centre. */
const NO_DESCENDERS = ['association', 'dashed link', 'inheritance', 'link', 'realization'];

// redux-color (Recursive) and default (Arimo/Arial).
const THEMES = ['redux-color', 'default'] as const;
type Theme = (typeof THEMES)[number];

interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** Each tag's label, its rect, its text anchor x, its SVG line-box vertical span, and its ink box. */
async function measure(
  page: Page,
  source: string,
  theme: Theme
): Promise<
  { label: string; rect: Box; anchorX: number; line: { top: number; bottom: number }; ink: Box }[]
> {
  await page.goto('/index.html');
  await page.waitForFunction(() => 'mermaid' in window);
  return page.evaluate(
    async ({ src, config }) => {
      window.mermaid.initialize(config);
      const { svg } = await window.mermaid.render('d', src);
      const host = document.createElement('div');
      host.innerHTML = svg;
      document.body.appendChild(host);
      await document.fonts.ready;
      const ctx = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
      return [...host.querySelectorAll('g.edgeLabel')].map((g) => {
        const text = g.querySelector('text') as SVGTextElement;
        const cs = getComputedStyle(text);
        ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const anchor = text.getAttribute('text-anchor');
        ctx.textAlign = anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left';
        ctx.textBaseline = 'alphabetic';
        const tspans = [...text.querySelectorAll('tspan')];
        const ink = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
        for (const line of tspans.length > 0 ? tspans : [text]) {
          const x = Number(line.getAttribute('x') ?? text.getAttribute('x'));
          const y = Number(line.getAttribute('y') ?? text.getAttribute('y'));
          const m = ctx.measureText(line.textContent);
          ink.left = Math.min(ink.left, x - m.actualBoundingBoxLeft);
          ink.right = Math.max(ink.right, x + m.actualBoundingBoxRight);
          ink.top = Math.min(ink.top, y - m.actualBoundingBoxAscent);
          ink.bottom = Math.max(ink.bottom, y + m.actualBoundingBoxDescent);
        }
        const r = (g.querySelector('rect') as SVGRectElement).getBBox();
        const t = text.getBBox();
        const anchorX = Number(tspans[0]?.getAttribute('x') ?? text.getAttribute('x'));
        return {
          label: text.textContent,
          rect: { left: r.x, right: r.x + r.width, top: r.y, bottom: r.y + r.height },
          anchorX,
          line: { top: t.y, bottom: t.y + t.height },
          ink,
        };
      });
    },
    { src: source, config: { theme, look: 'neo' as const } }
  );
}

for (const theme of THEMES) {
  test(`edge-label tags centre their label uniformly on both axes (${theme})`, async ({ page }) => {
    const tags = await measure(page, SOURCE, theme);
    expect(tags.length).toBeGreaterThanOrEqual(NO_DESCENDERS.length);
    const noDescenders = tags.filter((t) => NO_DESCENDERS.includes(t.label));
    expect(noDescenders.map((t) => t.label).sort()).toEqual(NO_DESCENDERS);
    for (const { label, rect, anchorX, line, ink } of tags) {
      const rectCx = (rect.left + rect.right) / 2;
      const rectCy = (rect.top + rect.bottom) / 2;
      const lineDy = (line.top + line.bottom) / 2 - rectCy;
      const dx = (ink.left + ink.right) / 2 - rectCx;
      expect(Math.abs(anchorX - rectCx), `${label} horizontal anchor`).toBeLessThan(0.05);
      expect(Math.abs(lineDy), `${label} vertical line box`).toBeLessThan(0.5);
      expect(Math.abs(dx), `${label} horizontal ink`).toBeLessThan(0.6);
      if (NO_DESCENDERS.includes(label)) {
        const inkDy = (ink.top + ink.bottom) / 2 - rectCy;
        expect(Math.abs(inkDy), `${label} vertical ink`).toBeLessThanOrEqual(0.5);
      }
    }
  });
}
