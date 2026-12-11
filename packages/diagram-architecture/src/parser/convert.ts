/**
 * Value conversion as v12 ran it (parser-method §3): `ArchitectureValueConverter` for icons and
 * labels, Langium's default string converter for a text icon, and `common/valueConverter.ts` for
 * `title`, `accTitle` and `accDescr`, then commonDb's setters. Every input is a token's text as
 * v12's lexer read it (`cook()`ed). The common ones are `@mermaid-js/shared/parser/common-values`
 * (the parser reads the three text values through `textValue`).
 */
export { stringValue } from '@mermaid-js/shared/parser/common-values';

/** ARCH_ICON, `(name)`: `input.replace(/[()]/g, '').trim()`; only the outer two can be there. */
export function iconValue(image: string): string {
  return image.slice(1, -1);
}

/**
 * ARCH_TITLE, `[…]`: the brackets off and trimmed; then, when it starts and ends with the same
 * quote, those off (a lone `"` too) and `\"` and `\'` unescaped; trimmed again. Ported line for
 * line, so JS's `trim()` (which takes Unicode blanks) and the lone-quote case stay v12's.
 */
export function labelValue(image: string): string {
  let result = image.slice(1, -1).trim();
  if (
    (result.startsWith('"') && result.endsWith('"')) ||
    (result.startsWith("'") && result.endsWith("'"))
  ) {
    result = result.slice(1, -1).replaceAll('\\"', '"').replaceAll("\\'", "'");
  }
  return result.trim();
}

const RE_MARKDOWN_STRING = /^"`[^`]*`"$/;

/**
 * Whether an ARCH_TITLE (`[…]`) or a text icon's STRING (`"…"`) is written as a quoted markdown
 * string, `"`…`"` (#1368). Its conversion takes the quotes off and leaves bare backticks, which
 * are drawn as written, so the parser marks it.
 */
export const isMarkdownString = (image: string): boolean =>
  RE_MARKDOWN_STRING.test(image.trim()) || RE_MARKDOWN_STRING.test(image.slice(1, -1).trim());
