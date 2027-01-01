/**
 * The theme colours an author wrote (D766). `Theme` resolves an author's value but does not say
 * whose a value is, so a diagram that must tell the author's colour from the theme's reads the
 * config the theme was built from. Venn lets an author's `venn<k>` win over its palette; timeline
 * names the `cScale` entries its active paint ignores, and gitGraph lets an author's branch and
 * label colours win over the node colours.
 */
import { checkCssColor } from '@mermaid-js/core/svg';

/**
 * The names of `config.themeVariables` that hold a colour the theme accepts. A value the theme
 * drops (not a string, empty, or not a CSS colour) is not counted as written.
 */
export function authoredColours(config: {
  readonly themeVariables?: unknown;
}): ReadonlySet<string> {
  const vars = config.themeVariables;
  const names = new Set<string>();
  if (typeof vars !== 'object' || vars === null) return names;
  for (const [name, v] of Object.entries(vars)) {
    if (typeof v === 'string' && checkCssColor(v) !== undefined) names.add(name);
  }
  return names;
}

const MAX_PALETTE = 64;

/**
 * Splits on top-level commas (outside parentheses), trims parts and drops empty ones, returning
 * undefined on unbalanced parentheses — matching core's `splitTopLevel(raw, 'comma')`.
 */
function splitPalette(raw: string): string[] | undefined {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  const push = (end: number) => {
    const item = raw.slice(start, end).trim();
    if (item !== '') out.push(item);
    start = end + 1;
  };
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '(') depth++;
    else if (ch === ')' && --depth < 0) return undefined;
    else if (ch === ',' && depth === 0) push(i);
  }
  if (depth !== 0) return undefined;
  push(raw.length);
  return out;
}

/** Whether `config.themeVariables[name]` is a non-empty valid whole-list palette override. */
export function hasAuthoredPalette(
  config: { readonly themeVariables?: unknown },
  name: string
): boolean {
  const vars = config.themeVariables;
  if (typeof vars !== 'object' || vars === null || !Object.hasOwn(vars, name)) return false;
  const raw = (vars as Record<string, unknown>)[name];
  let items: unknown[] | undefined;
  if (Array.isArray(raw)) items = raw;
  else if (typeof raw === 'string') items = splitPalette(raw);
  return (
    items !== undefined &&
    items.length > 0 &&
    items.length <= MAX_PALETTE &&
    // The spread turns a hole, which `every` skips, into `undefined`: the theme refuses such a list.
    [...items].every((item) => typeof item === 'string' && checkCssColor(item) !== undefined)
  );
}
