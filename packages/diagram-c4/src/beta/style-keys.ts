import type { C4BetaModel, C4BetaStyle } from './model.ts';

/** The keys of a style that colour or dash what it targets. */
export type PaintKey = 'fill' | 'stroke' | 'color' | 'line';

/** A key's value, with where it was written (for `C4_COLOR_INVALID`) and its AST id. */
export interface Said {
  readonly key: PaintKey;
  readonly value: string;
  readonly target: string;
  readonly line: number;
  readonly ast: string;
}

/** What `style` statements say of one item, the last statement of a key winning. */
export type Keys = Partial<Record<PaintKey, Said>>;

const PAINT_KEYS: ReadonlySet<string> = new Set<PaintKey>(['fill', 'stroke', 'color', 'line']);

/** The `style` statements of `model` by their target. */
export function stylesByTarget(model: C4BetaModel): ReadonlyMap<string, readonly C4BetaStyle[]> {
  const out = new Map<string, C4BetaStyle[]>();
  for (const style of model.styles) {
    const target = out.get(style.target);
    if (target) target.push(style);
    else out.set(style.target, [style]);
  }
  return out;
}

/** The keys the statements for `targets`, in that order, give. */
export function keysOf(
  styles: ReadonlyMap<string, readonly C4BetaStyle[]>,
  targets: readonly string[]
): Keys {
  const keys: Partial<Record<PaintKey, Said>> = {};
  for (const target of targets)
    for (const style of styles.get(target) ?? [])
      for (const { key, value } of style.entries)
        if (PAINT_KEYS.has(key)) {
          const said = { key: key as PaintKey, value, target, line: style.line, ast: style.ast };
          keys[key as PaintKey] = said;
        }
  return keys;
}
