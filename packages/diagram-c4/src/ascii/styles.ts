import { checkStyle, type CheckedStyle } from '@mermaid-js/core/svg';
import { isC4Beta, type C4BetaModel } from '../beta/model.ts';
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
  const byTarget = new Map<string, string[]>();
  for (const style of model.styles) {
    const list = byTarget.get(style.target) ?? [];
    for (const { key, value } of style.entries)
      if (key === 'fill' || key === 'stroke' || key === 'color') list.push(key + ':' + value);
    byTarget.set(style.target, list);
  }
  for (const item of [...model.elements, ...model.relations]) {
    const targets = 'kind' in item ? [item.kind, ...item.tags] : item.tags;
    styles.set(item.ast, checkStyle(targets.flatMap((target) => byTarget.get(target) ?? [])));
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
