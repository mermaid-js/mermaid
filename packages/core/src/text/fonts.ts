// Font family resolution (R-TEXT-9, DESIGN §5.2).

/**
 * The default font stack of every built-in theme except the four redux themes, and of the
 * `fontFamily` config (D895, amended by D929): fonts with Arial's advances, Arimo first,
 * measured with one table.
 */
export const DEFAULT_FONT_FAMILY = 'Arimo, Arial, "Liberation Sans", Helvetica, sans-serif';

/**
 * The font stack of the four redux themes (D929, mermaid-js/mermaid#9230, amends D895): Recursive,
 * as in v12, then the default stack. A browser measures the font it draws with; in Node the
 * measurer takes the first family with a table, so without `mermaid/fonts/recursive.json` in
 * `fontTables` it measures with the Arimo table, and the site brings the font.
 */
export const REDUX_FONT_FAMILY = `"Recursive Variable", Recursive, ${DEFAULT_FONT_FAMILY}`;

/** `text` without its trailing semicolons. A scan, as `/;+$/` retries a run from each position. */
function trimSemicolons(text: string): string {
  let end = text.length;
  while (text[end - 1] === ';') end--;
  return text.slice(0, end);
}

const clean = (stack: string | undefined): string =>
  stack === undefined ? '' : trimSemicolons(stack.trim()).trim();

/**
 * The font family to draw and measure with. The `--mermaid-fontFamily` CSS variable comes
 * first, because the SVG draws with it when the page sets it; then the `fontFamily` config;
 * then the default stack (D895).
 */
export function resolveFontFamily(fontFamily?: string, cssVariable?: string): string {
  return clean(cssVariable) || clean(fontFamily) || DEFAULT_FONT_FAMILY;
}

/** Lower-case family names of a CSS font-family stack, without quotes. */
export function familyNames(stack: string): string[] {
  return stack
    .split(',')
    .map((name) =>
      trimSemicolons(name.trim())
        .replace(/^(['"])(.*)\1$/, '$2')
        .trim()
        .toLowerCase()
    )
    .filter((name) => name !== '');
}
