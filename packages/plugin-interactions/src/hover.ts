/**
 * Pie slice hover highlight (D811, amending D222, #1201): when `pie.highlightSlice === 'hover'`,
 * binds `pointerenter` and `pointerleave` on `.pieCircle.highlightedOnHover` slices belonging
 * to the diagram's own root `<svg>` (scoped per ADR-15 via `ownIds`). On hover, applies the
 * oracle's `scale(1.05)` and `opacity: 1` inline so core SVG output stays free of `<style>`
 * tags (D6, D47), and restores the resting inline styles on leave or scope teardown.
 */
import { defineFeature } from './feature.ts';
import { ownIds, type Scope } from './scope.ts';

const HOVER_TRANSFORM = 'scale(1.05)';
const HOVER_OPACITY = '1';

interface HoverState {
  readonly enabled: boolean;
}

/** True when `el` carries both `pieCircle` and `highlightedOnHover` classes. */
function isHoverSlice(el: Element): boolean {
  const classes = (el.getAttribute('class') ?? '').split(/\s+/);
  return classes.includes('pieCircle') && classes.includes('highlightedOnHover');
}

type HoverStyle = Partial<Pick<CSSStyleDeclaration, 'transform' | 'opacity'>>;

/** Binds hover emphasis and teardown restoration on one slice element. */
function bindSlice(scope: Scope, el: Element): void {
  const style = (el as HTMLElement).style as HoverStyle | undefined;
  if (!style) return;
  let hovered = false;
  let prevTransform = '';
  let prevOpacity = '';
  const enter = () => {
    if (hovered) return;
    hovered = true;
    prevTransform = style.transform ?? '';
    prevOpacity = style.opacity ?? '';
    style.transform = HOVER_TRANSFORM;
    style.opacity = HOVER_OPACITY;
  };
  const restore = () => {
    if (!hovered) return;
    hovered = false;
    style.transform = prevTransform;
    style.opacity = prevOpacity;
  };
  scope.listen(el, 'pointerenter', enter);
  scope.listen(el, 'pointerleave', restore);
  scope.onTeardown(restore);
}

export const hover = defineFeature<HoverState>({
  claim: 'hover',
  start(ctx) {
    return { enabled: ctx.diagram === 'pie' && ctx.config.pie?.highlightSlice === 'hover' };
  },
  plan: ({ enabled }) => ({
    key: enabled ? 'pie-hover' : '',
    bind(scope) {
      if (!enabled) return;
      for (const el of ownIds(scope.svg)) if (isHoverSlice(el)) bindSlice(scope, el);
    },
  }),
});
