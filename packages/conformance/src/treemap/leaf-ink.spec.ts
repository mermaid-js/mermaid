/**
 * D898 (mermaid-js/mermaid-v13#1662): a treemap leaf's label and value reach WCAG AA (4.5:1) on
 * what the leaf is drawn on.
 *
 * - A leaf directly below the root has a `transparent` fill (D404): `treemapLeafLabelColor` on
 *   the page (`background`).
 * - A leaf inside a section: `cScaleLeafLabel<n>` on the section's rect (`cScale<n>` at
 *   `sectionFillOpacity` over the page) under the leaf's rect (the same colour at
 *   `leafFillOpacity`).
 *
 * Measured on each theme's own values, with and without `themeVariables.darkMode`. Outside the
 * bar (D898): a section inside another section, whose colour also shows through; an author's
 * `background`, `cScale<n>` or `treemapLeafLabelColor`; a `classDef` fill.
 */
import {
  THEME_NAMES,
  composite,
  contrastRatio,
  createTheme,
  loadTheme,
  parseColor,
  type Rgba,
} from '@mermaid-js/core/theme';
import { treemap } from '@mermaid-js/diagram-treemap';
import { TREEMAP_METRICS } from '@mermaid-js/diagram-treemap/testing';
import { describe, expect, it } from 'vitest';

const AA = 4.5;
const SLOTS = 12;

function rgba(css: string): Rgba {
  const c = parseColor(css);
  if (!c) throw new Error(`not a colour: ${css}`);
  return c;
}

describe('treemap leaf label ink (D898)', () => {
  for (const name of THEME_NAMES)
    for (const darkMode of [false, true])
      it(`${name}${darkMode ? ' with darkMode' : ''}: reaches AA on the page and inside every section`, async () => {
        const theme = createTheme(await loadTheme(name), {
          diagram: treemap.theme,
          cssVariables: false,
          ...(darkMode ? { themeVariables: { darkMode: true } } : {}),
        });
        const page = rgba(theme.color('background'));
        const onPage = rgba(theme.color('treemapLeafLabelColor'));
        expect(contrastRatio(onPage, page), 'on the page').toBeGreaterThanOrEqual(AA);
        const fills = theme.palette('cScale').slice(0, SLOTS);
        expect(fills).toHaveLength(SLOTS);
        // Where the theme tints (D909), the rects take their own fill variables, opaque.
        const tinted = theme.value('treemapTinted') === 'true';
        const sectionOpacity = theme.number('treemapSectionFillOpacity');
        const leafOpacity = theme.number('treemapLeafFillOpacity');
        if (!tinted)
          expect([sectionOpacity, leafOpacity]).toEqual([
            TREEMAP_METRICS.sectionFillOpacity,
            TREEMAP_METRICS.leafFillOpacity,
          ]);
        for (const [slot, css] of fills.entries()) {
          const fill = (own: string): Rgba => rgba(tinted ? theme.color(`${own}${slot}`) : css);
          const [sr, sg, sb] = fill('treemapSectionFill');
          const [r, g, b] = fill('treemapLeafFill');
          const section = composite([sr, sg, sb, sectionOpacity], page);
          const drawn = composite([r, g, b, leafOpacity], section);
          const ink = rgba(theme.color(`cScaleLeafLabel${slot}`));
          expect(contrastRatio(ink, drawn), `on cScale${slot} ${css}`).toBeGreaterThanOrEqual(AA);
        }
      });
});
