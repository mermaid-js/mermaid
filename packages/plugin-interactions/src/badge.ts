/**
 * How a flowchart's foldable boxes look (mermaid-js/mermaid#5508): a badge on the top right corner,
 * `−` on an open box and `+n` on a folded one (`n` nodes inside), a dashed border while folded,
 * and a thicker border under the pointer. All of it is added to the mounted svg and undone on
 * teardown, so the svg that `render()` returns has none of it, and nothing moves in the layout.
 */
import { below, setStyle, type Toggle } from './toggle.ts';
import type { Scope } from './scope.ts';

const SVG = 'http://www.w3.org/2000/svg';
const HEIGHT = 16;
/** How far a badge stands out of its box: with its border, within the default `diagramPadding`. */
const OUT = 7;

/** A foldable subgraph or block as drawn. */
export interface Foldable {
  readonly group: Element;
  readonly id: string;
  readonly folded: boolean;
  /** What to click, besides the badge. */
  readonly handles: readonly Element[];
  /** How many nodes a folded box hides; absent when unknown. */
  readonly count?: number;
}

function add(parent: Element, tag: string, attrs: Record<string, string | number>): Element {
  const el = parent.ownerDocument.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value));
  return parent.appendChild(el);
}

/** A paint of `box` as the text or the theme set it: a colour or a `var(…)`. */
function paint(box: Element, name: 'fill' | 'stroke'): string {
  const style = (box as unknown as { style?: Record<string, string> }).style;
  const value = style?.[name] || box.getAttribute(name);
  return value && value !== 'none' ? value : '';
}

/** Black or white, whichever is easier to read on `color` (which may be a `var(…)`). */
function readableOn(color: string): string {
  const channel = 'clamp(0, (0.179 - (0.2126*r + 0.7152*g + 0.0722*b))*1e9, 1)';
  return `color(from ${color} srgb-linear ${channel} ${channel} ${channel} / 1)`;
}

/** The colour of the title of `group`; empty when it inherits one, as a badge in it does too. */
function titleColor(group: Element): string {
  const title = below(group).find((c) => c.tagName.toLowerCase() === 'text');
  return title ? paint(title, 'fill') : '';
}

/** The outline of `group`: its own `rect`, with where it is drawn. */
function outline(group: Element): { box: Element; right: number; top: number } | undefined {
  const box = [...group.children].find((c) => c.tagName.toLowerCase() === 'rect');
  if (!box) return undefined;
  const [x, y, width] = ['x', 'y', 'width'].map((name) => Number(box.getAttribute(name)));
  return { box, right: x! + width!, top: y! };
}

function drawBadge(scope: Scope, at: Foldable, box: Element, right: number, top: number): Element {
  const hidden = at.count ? `+${at.count}` : '+';
  const label = at.folded ? hidden : '−';
  const width = Math.max(HEIGHT, 7 + 6.5 * label.length);
  const x = right + OUT - width;
  const y = top - OUT;
  const border = paint(box, 'stroke') || 'currentColor';
  const badge = add(at.group, 'g', { class: 'fold-badge', 'aria-hidden': 'true' });
  add(badge, 'rect', {
    x,
    y,
    width,
    height: HEIGHT,
    rx: HEIGHT / 2,
    fill: at.folded ? border : paint(box, 'fill') || 'transparent',
    stroke: border,
    'stroke-width': 1.5,
  });
  const text = add(badge, 'text', {
    x: x + width / 2,
    y: y + HEIGHT / 2 + 4,
    'text-anchor': 'middle',
    'font-size': 11,
    'font-weight': 600,
  });
  const ink = at.folded ? readableOn(border) : titleColor(at.group);
  if (ink) text.setAttribute('fill', ink);
  text.textContent = label;
  scope.onTeardown(() => badge.remove());
  return badge;
}

/** Draws the badge and border of `at` and returns everything a click folds or opens it by. */
export function decorate(scope: Scope, at: Foldable): Toggle[] {
  const { group, id, folded } = at;
  const handles = [...at.handles];
  const found = outline(group);
  if (found) {
    const { box, right, top } = found;
    const badge = drawBadge(scope, at, box, right, top);
    // A folded box takes the click itself, so its badge needs no listener of its own.
    if (!folded) handles.push(badge);
    else setStyle(scope, box, 'strokeDasharray', '4 3');
    for (const el of handles) thicken(scope, el, box);
  }
  return handles.map((el) => ({ el, id, folded }));
}

/** Thickens the border of `box` while the pointer is on `el`. */
function thicken(scope: Scope, el: Element, box: Element): void {
  const style = (box as unknown as { style?: Record<string, string> }).style;
  if (!style) return;
  const before = style.strokeWidth ?? '';
  const leave = () => void (style.strokeWidth = before);
  scope.listen(el, 'pointerenter', () => void (style.strokeWidth = '3px'));
  scope.listen(el, 'pointerleave', leave);
  scope.onTeardown(leave);
}
