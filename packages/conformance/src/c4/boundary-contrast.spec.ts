import { composite, contrastRatio, parseColor, type Rgba } from '@mermaid-js/core/theme';
import { createMermaid, type InitializeConfig } from 'mermaid';
import { describe, expect, it } from 'vitest';
import { parseSvg, type SvgElement } from '../svg-tree.ts';

/**
 * Legacy C4 boundary header contrast through the public `createMermaid().render()` seam (#1544,
 * D853, amending D456): a boundary with an explicit `$bgColor` fill chooses high-contrast header
 * text (at least 4.5:1 WCAG AA) across both dark and light themes, while an unstyled boundary keeps
 * `c4BoundaryColor`.
 */
const TEXT_CONTRAST = 4.5;
const DARK_THEMES = ['dark', 'redux-dark', 'redux-dark-color', 'neo-dark'] as const;
const LIGHT_THEMES = [
  'default',
  'forest',
  'neutral',
  'base',
  'redux',
  'redux-color',
  'neo',
] as const;

/** The root's `--_alias:value` declarations, by alias name. */
function aliases(svg: string): ReadonlyMap<string, string> {
  const style = /<svg [^>]*?style="([^"]*)"/.exec(svg)![1]!;
  return new Map([...style.matchAll(/--_(\w+):([^;]+)(?:;|$)/g)].map(([, k, v]) => [k!, v!]));
}

/** Resolve a paint attribute (literal or `var(--_alias)`) against the root declarations. */
function resolve(paint: string, map: ReadonlyMap<string, string>, depth = 0): string | undefined {
  const ref = /^var\((--[\w-]+)(?:,(.*))?\)$/.exec(paint.trim());
  if (!ref || depth > 8) return paint;
  const own = /^--_(\w+)$/.exec(ref[1]!);
  const next = own ? map.get(own[1]!) : ref[2];
  return next === undefined ? undefined : resolve(next, map, depth + 1);
}

async function renderC4(source: string, theme: InitializeConfig['theme']): Promise<string> {
  const mermaid = createMermaid();
  mermaid.initialize({ theme });
  return (await mermaid.render('c4-boundary-contrast', source)).svg;
}

/** Inspect a boundary group's fill and every header `<text>` fill in `svg`. */
function boundaryParts(
  svg: string,
  alias: string
): {
  readonly fill: string;
  readonly texts: readonly SvgElement[];
  readonly map: ReadonlyMap<string, string>;
} {
  const tree = parseSvg(svg);
  const [g] = tree.find(
    (n) =>
      n.tag === 'g' &&
      (n.attrs.class ?? '').split(' ').includes('c4-boundary') &&
      n.attrs['data-id'] === alias
  );
  expect(g, `boundary ${alias}`).toBeDefined();
  const rect = g!.children.find((c) => c.tag === 'rect')!;
  const texts = g!.children.filter((c) => c.tag === 'text');
  return { fill: rect.attrs.fill!, texts, map: aliases(svg) };
}

function effectiveFill(fill: string, map: ReadonlyMap<string, string>, page: Rgba): Rgba {
  if (fill === 'none') return page;
  const given = parseColor(resolve(fill, map) ?? '')!;
  return given[3] < 1 ? composite(given, page) : given;
}

describe('legacy C4 boundary header contrast through createMermaid().render() (D853)', () => {
  it.each(DARK_THEMES)(
    'reaches >= 4.5:1 on light $bgColor and preserves c4BoundaryColor when unstyled in %s',
    async (theme) => {
      const src = `C4Context
Boundary(filled, "Filled", "system") {
  System(a, "A")
}
Boundary(plain, "Plain", "system") {
  System(b, "B")
}
UpdateElementStyle(filled, $bgColor="lightyellow")`;
      const svg = await renderC4(src, theme);
      const filled = boundaryParts(svg, 'filled');
      expect(filled.fill).toBe('lightyellow');
      const bg = effectiveFill(filled.fill, filled.map, parseColor('#333333')!);
      expect(filled.texts).toHaveLength(2);
      for (const t of filled.texts) {
        const ink = parseColor(resolve(t.attrs.fill!, filled.map) ?? '')!;
        expect(contrastRatio(ink, bg), `${theme} ${t.attrs.class}`).toBeGreaterThanOrEqual(
          TEXT_CONTRAST
        );
      }

      const plain = boundaryParts(svg, 'plain');
      expect(plain.fill).toBe('none');
      expect(plain.texts.map((t) => t.attrs.fill)).toEqual(['var(--_c4b)', 'var(--_c4b)']);
    }
  );

  it.each(LIGHT_THEMES)(
    'reaches >= 4.5:1 on dark $bgColor and preserves c4BoundaryColor when unstyled in %s',
    async (theme) => {
      const src = `C4Context
Boundary(filled, "Filled", "system", $bgColor="#1e3a8a") {
  System(a, "A")
}
Boundary(plain, "Plain", "system") {
  System(b, "B")
}`;
      const svg = await renderC4(src, theme);
      const filled = boundaryParts(svg, 'filled');
      expect(filled.fill).toBe('#1e3a8a');
      const bg = effectiveFill(filled.fill, filled.map, parseColor('#ffffff')!);
      expect(filled.texts).toHaveLength(2);
      for (const t of filled.texts) {
        const ink = parseColor(resolve(t.attrs.fill!, filled.map) ?? '')!;
        expect(contrastRatio(ink, bg), `${theme} ${t.attrs.class}`).toBeGreaterThanOrEqual(
          TEXT_CONTRAST
        );
      }

      const plain = boundaryParts(svg, 'plain');
      expect(plain.fill).toBe('none');
      expect(plain.texts.map((t) => t.attrs.fill)).toEqual(['var(--_c4b)', 'var(--_c4b)']);
    }
  );
});
