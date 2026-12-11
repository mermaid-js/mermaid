/**
 * The literal scan of the `*-literals.spec.ts` specs: which numbers a diagram's layout source writes.
 */

/** The numeric literals in TypeScript source, outside comments and strings. */
export function numericLiterals(source: string): string[] {
  const code = source
    .replaceAll(/\/\*[\s\S]*?\*\//g, ' ')
    .replaceAll(/\/\/.*$/gm, ' ')
    .replaceAll(/'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`|"(?:[^"\\\n]|\\.)*"/g, "''");
  return code.match(/(?<![\w$.])\d[\d_]*(?:\.\d+)?(?:e[-+]?\d+)?/gi) ?? [];
}
