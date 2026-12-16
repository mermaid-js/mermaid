import { checkStyle, type CheckedStyle } from '@mermaid-js/core/svg';
import { isC4Beta, type C4BetaModel } from '../beta/model.ts';
import { styleColour } from '../beta/colour.ts';
import { keysOf, stylesByTarget } from '../beta/style-keys.ts';
import type { C4Model } from '../model.ts';

function declarations(fill?: string, stroke?: string, text?: string): CheckedStyle {
  return checkStyle(
    [fill && 'fill:' + fill, stroke && 'stroke:' + stroke, text && 'color:' + text].filter(
      (v): v is string => Boolean(v)
    )
  );
}

function betaStyles(model: C4BetaModel): ReadonlyMap<string, CheckedStyle> {
  const styles = new Map<string, CheckedStyle>();
  const byTarget = stylesByTarget(model);
  for (const item of [...model.elements, ...model.relations]) {
    const targets = 'kind' in item ? [item.kind, ...item.tags] : item.tags;
    const keys = keysOf(byTarget, targets);
    const color = (key: 'fill' | 'stroke' | 'color') => {
      const said = keys[key];
      return said && styleColour(said.value);
    };
    const fill = color('fill');
    styles.set(
      item.ast,
      declarations('kind' in item ? fill : undefined, color('stroke') ?? fill, color('color'))
    );
  }
  return styles;
}

/** Only author declarations participate in terminal colors. */
export function textStyles(model: C4Model | C4BetaModel): ReadonlyMap<string, CheckedStyle> {
  const styles = new Map<string, CheckedStyle>();
  if (isC4Beta(model)) {
    return betaStyles(model);
  }
  for (const box of [...model.elements, ...model.boundaries])
    styles.set(box.ast, declarations(box.bgColor, box.borderColor, box.fontColor));
  for (const rel of model.relations)
    styles.set(rel.ast, declarations(undefined, rel.lineColor, rel.textColor));

  return styles;
}
