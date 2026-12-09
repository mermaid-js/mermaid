/**
 * D898 (mermaid-js/mermaid-v13#1662): a treemap leaf's label and value are drawn in
 * `treemapLeafLabelColor`, and that ink reaches WCAG AA (4.5:1) wherever a leaf can put it: on
 * the page (`background`, under a leaf directly below the root, whose fill is `transparent`,
 * D404) and on each of the 12 `cScale` fills at `leafFillOpacity` over the page.
 *
 * Measured on each theme's own values, with and without `themeVariables.darkMode`. An author's
 * `background`, `cScale<n>` or `treemapLeafLabelColor`, and a `classDef` fill, are outside the
 * bar (D898).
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
      it(`${name}${darkMode ? ' with darkMode' : ''}: reaches AA on the page and on every leaf fill`, async () => {
        const theme = createTheme(await loadTheme(name), {
          diagram: treemap.theme,
          cssVariables: false,
          ...(darkMode ? { themeVariables: { darkMode: true } } : {}),
        });
        const ink = rgba(theme.color('treemapLeafLabelColor'));
        const page = rgba(theme.color('background'));
        expect(contrastRatio(ink, page), 'on the page').toBeGreaterThanOrEqual(AA);
        const fills = theme.palette('cScale').slice(0, SLOTS);
        expect(fills).toHaveLength(SLOTS);
        for (const [slot, css] of fills.entries()) {
          const [r, g, b] = rgba(css);
          const drawn = composite([r, g, b, TREEMAP_METRICS.leafFillOpacity], page);
          expect(contrastRatio(ink, drawn), `on cScale${slot} ${css}`).toBeGreaterThanOrEqual(AA);
        }
      });
});
