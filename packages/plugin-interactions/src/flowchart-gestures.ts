/** Opt-in flowchart gestures. All rendering changes are local to a mounted SVG. */
import { defineFeature, type AnyFeature } from './feature.ts';
import { ownIds, type Scope } from './scope.ts';
import {
  add,
  axis,
  dirIndex,
  dist,
  intersect,
  offsetBox,
  overlap,
  rounded,
  route,
  scale,
  sub,
  type Box,
  type Point,
} from './flowchart-route.ts';

interface Ends {
  from: string;
  to: string;
}
interface State {
  enabled: boolean;
  edges: Map<string, Ends>;
}

const zero = { x: 0, y: 0 };
const translation = ({ x, y }: Point) => `translate(${x},${y})`;
const ink = 'var(--mermaid-flowchartHighlightColor, var(--_nt, currentColor))';

interface NodeView {
  el: SVGGElement;
  id: string;
  box: Box;
  base: string;
  delta: Point;
  edges: EdgeView[];
  movable: boolean;
}
interface EdgeView {
  el: Element;
  label: SVGGraphicsElement | undefined;
  geometry: Geometry | null;
}
interface Geometry {
  a: NodeView;
  b: NodeView;
  path: SVGPathElement;
  start: Point;
  end: Point;
  exit: Point;
  entry: Point;
  labelCenter: Point | undefined;
  labelBase: string;
  markers: { el: SVGGraphicsElement; owner: NodeView; base: string }[];
}
interface Gesture {
  n: NodeView;
  id: number;
  client: Point;
  origin: Point;
  initial: Point;
  next?: Point;
  dragged: boolean;
}

function geometry(
  el: Element,
  label: SVGGraphicsElement | undefined,
  a: NodeView,
  b: NodeView
): Geometry | null {
  const paths = el.querySelectorAll<SVGPathElement>(':scope > path:not(.marker)');
  const path = paths[0];
  if (
    !path ||
    paths.length !== 1 ||
    a === b ||
    el.querySelector('animate, animateMotion, animateTransform')
  )
    return null;
  const total = path.getTotalLength();
  if (total < 4) return null;
  const start = path.getPointAtLength(0),
    end = path.getPointAtLength(total);
  const exit = axis(sub(path.getPointAtLength(2), start));
  const entry = axis(sub(end, path.getPointAtLength(total - 2)));
  if (!exit || !entry) return null;
  const markers = [...el.querySelectorAll<SVGGraphicsElement>(':scope > .marker')].map((marker) => {
    const { x, y, width, height } = marker.getBBox();
    const center = { x: x + width / 2, y: y + height / 2 };
    return {
      el: marker,
      owner: dist(center, start) < dist(center, end) ? a : b,
      base: marker.getAttribute('transform') ?? '',
    };
  });
  const box = label?.getBBox();
  return {
    a,
    b,
    path,
    start,
    end,
    exit,
    entry,
    markers,
    labelBase: label?.getAttribute('transform') ?? '',
    labelCenter: box && { x: box.x + box.width / 2, y: box.y + box.height / 2 },
  };
}

type WriteAttribute = (el: Element, name: string, value: string) => void;

function nodeView(el: SVGGElement, id: string, svg: SVGSVGElement, flat: boolean): NodeView {
  const { x, y, width, height } = el.getBBox();
  const t = el.transform.baseVal;
  const m = t.numberOfItems ? t.getItem(0).matrix : null;
  const nodeRoot = (el.parentElement as SVGGraphicsElement | null)?.getScreenCTM();
  const root = svg.getScreenCTM();
  const sameSpace =
    root &&
    nodeRoot &&
    (['a', 'b', 'c', 'd', 'e', 'f'] as const).every((k) => root[k] === nodeRoot[k]);
  const movable = !!(
    flat &&
    sameSpace &&
    t.numberOfItems <= 1 &&
    (!m || m.isIdentity || (m.a === 1 && m.b === 0 && m.c === 0 && m.d === 1))
  );
  const l = x + (m?.e ?? 0),
    top = y + (m?.f ?? 0);
  return {
    el,
    id,
    box: { l, r: l + width, t: top, b: top + height },
    base: el.getAttribute('transform') ?? '',
    delta: zero,
    edges: [],
    movable,
  };
}

function linkEdges(
  ids: Element[],
  nodes: Map<string, NodeView>,
  labels: Map<string | null, SVGGraphicsElement>,
  model: Map<string, Ends>
): void {
  for (const el of ids.filter((candidate) => candidate.matches('g.edge'))) {
    const id = el.getAttribute('data-id')!;
    const ends = model.get(id);
    if (!ends) {
      // An unmatched generated edge cannot follow a drag without known endpoints.
      for (const n of nodes.values()) n.movable = false;
      continue;
    }
    const a = nodes.get(ends.from);
    const b = nodes.get(ends.to);
    const label = labels.get(id);
    const edge = {
      el,
      label,
      geometry: a?.movable && b?.movable ? geometry(el, label, a, b) : null,
    };
    a?.edges.push(edge);
    if (a !== b) b?.edges.push(edge);
  }
}

function collectViews(svg: SVGSVGElement, model: Map<string, Ends>): Map<string, NodeView> {
  const ids = ownIds(svg);
  const groups = ids.filter((e): e is SVGGElement => e.matches('g.node') && 'getBBox' in e);
  const labels = new Map(
    ids
      .filter((e): e is SVGGraphicsElement => e.matches('g.edgeLabel') && 'getBBox' in e)
      .map((e) => [e.getAttribute('data-id'), e])
  );
  // Large, compound, or embedded layouts remain highlight-only. This bounds the per-frame grid.
  const flat = groups.length <= 20 && !ids.some((e) => e.matches('.cluster, .lane, .embed'));
  const nodes = new Map<string, NodeView>();
  for (const el of groups) {
    const id = el.getAttribute('data-id')!;
    nodes.set(id, nodeView(el, id, svg, flat));
  }
  linkEdges(ids, nodes, labels, model);

  return nodes;
}

function attributes(): { set: WriteAttribute; restore: () => void } {
  // Restore only the attributes this feature owns when a mounted result is rebound.
  const originals = new Map<Element, Map<string, string | null>>();
  function set(el: Element, name: string, value: string): void {
    let attrs = originals.get(el);
    if (!attrs) {
      attrs = new Map();
      originals.set(el, attrs);
    }
    if (!attrs.has(name)) attrs.set(name, el.getAttribute(name));
    el.setAttribute(name, value);
  }
  return {
    set,
    restore() {
      for (const [el, attrs] of originals)
        for (const [k, v] of attrs) {
          if (v === null) el.removeAttribute(k);
          else el.setAttribute(k, v);
        }
    },
  };
}

function selection(set: WriteAttribute): (n: NodeView | null) => void {
  let selected: NodeView | null = null;
  let paintUndo: (() => void)[] = [];
  function paint(el: Element, name: string, value: string): void {
    const style = (el as SVGElement).style;
    const before = style.getPropertyValue(name),
      priority = style.getPropertyPriority(name);
    style.setProperty(name, value);
    paintUndo.push(() => {
      if (before) style.setProperty(name, before, priority);
      else style.removeProperty(name);
    });
  }
  return (n: NodeView | null): void => {
    for (const undo of paintUndo.reverse()) undo();
    paintUndo = [];
    if (selected) set(selected.el, 'aria-pressed', 'false');
    selected = selected === n ? null : n;
    if (!selected) return;
    set(selected.el, 'aria-pressed', 'true');
    paint(selected.el, 'filter', `drop-shadow(0 0 3px ${ink})`);
    for (const e of selected.edges) {
      for (const p of e.el.querySelectorAll(':scope > path:not(.marker)')) {
        paint(p, 'stroke', ink);
        paint(p, 'stroke-width', '3px');
      }
      for (const marker of e.el.querySelectorAll(':scope > .marker')) {
        const stroke = marker.getAttribute('stroke');
        paint(marker, stroke && stroke !== 'none' ? 'stroke' : 'fill', ink);
      }
      const rect = e.label?.querySelector('rect');
      if (rect) {
        paint(rect, 'stroke', ink);
        paint(rect, 'stroke-width', '2px');
      }
    }
  };
}

function plan(e: EdgeView, n: NodeView, delta: Point, boxes: Map<NodeView, Box>, view: Box) {
  const g = e.geometry;
  if (!g) return null;
  const a = g.a === n ? delta : g.a.delta,
    b = g.b === n ? delta : g.b.delta;
  const start = add(g.start, a),
    end = add(g.end, b);
  const exit = add(start, scale(g.exit, 18)),
    entry = sub(end, scale(g.entry, 18));
  for (const [o, r] of boxes)
    if ((o !== g.a && intersect(start, exit, r)) || (o !== g.b && intersect(entry, end, r)))
      return null;
  const points = route(exit, entry, [...boxes.values()], dirIndex(g.exit), dirIndex(g.entry), view);
  return points && { e, g, a, b, d: rounded([start, ...points, end]) };
}

function dragBoxes(
  nodes: Map<string, NodeView>,
  n: NodeView,
  d: Point,
  view: Box
): Map<NodeView, Box> | null {
  const box = offsetBox(n.box, d);
  if (box.l < view.l || box.r > view.r || box.t < view.t || box.b > view.b) return null;
  const boxes = new Map<NodeView, Box>();
  for (const o of nodes.values()) {
    if (o !== n && overlap(box, offsetBox(o.box, o.delta, 5))) return null;
    boxes.set(o, offsetBox(o.box, o === n ? d : o.delta, 8));
  }
  return boxes;
}

function applyPath(step: NonNullable<ReturnType<typeof plan>>, set: WriteAttribute): void {
  const { e, g, a, b, d: path } = step;
  set(g.path, 'd', path);
  for (const m of g.markers)
    set(m.el, 'transform', translation(m.owner === g.a ? a : b) + ' ' + m.base);
  if (e.label && g.labelCenter) {
    const mid = g.path.getPointAtLength(g.path.getTotalLength() / 2);
    set(e.label, 'transform', translation(sub(mid, g.labelCenter)) + ' ' + g.labelBase);
  }
}

function mover(
  svg: SVGSVGElement,
  nodes: Map<string, NodeView>,
  set: WriteAttribute
): (n: NodeView, d: Point) => void {
  return (n: NodeView, d: Point): void => {
    const v = svg.viewBox.baseVal,
      view = { l: v.x, r: v.x + v.width, t: v.y, b: v.y + v.height };
    const boxes = dragBoxes(nodes, n, d, view);
    if (!boxes) return;
    const plans: NonNullable<ReturnType<typeof plan>>[] = [];
    for (const edge of n.edges) {
      const step = plan(edge, n, d, boxes, view);
      if (!step) return;
      plans.push(step);
    }
    n.delta = d;
    set(n.el, 'transform', translation(d) + ' ' + n.base);
    for (const step of plans) applyPath(step, set);
  };
}

function bindCanvas(
  svg: SVGSVGElement,
  select: (n: NodeView | null) => void,
  opts: AddEventListenerOptions
): void {
  let blank: { id: number; p: Point } | null = null;
  svg.addEventListener(
    'pointerdown',
    (e) => {
      if (e.isPrimary && e.button === 0)
        blank = (e.target as Element).closest('g.node')
          ? null
          : { id: e.pointerId, p: { x: e.clientX, y: e.clientY } };
    },
    opts
  );
  svg.addEventListener(
    'pointerup',
    (e) => {
      if (blank?.id !== e.pointerId) return;
      if (
        !(e.target as Element).closest('g.node') &&
        dist(blank.p, { x: e.clientX, y: e.clientY }) < 4
      )
        select(null);
      blank = null;
    },
    opts
  );
  svg.addEventListener(
    'pointercancel',
    () => {
      blank = null;
    },
    opts
  );
  svg.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') select(null);
    },
    opts
  );
}

function bindDrag(
  svg: SVGSVGElement,
  win: Window,
  apply: (n: NodeView, d: Point) => void,
  set: WriteAttribute,
  select: (n: NodeView | null) => void,
  opts: AddEventListenerOptions
) {
  let active: Gesture | null = null,
    frame = 0;
  function flush(): void {
    frame = 0;
    if (!active?.next) return;
    apply(active.n, active.next);
    delete active.next;
  }
  function local(e: PointerEvent): Point | null {
    const matrix = svg.getScreenCTM();
    if (!matrix) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    return Number.isFinite(p.x) && Number.isFinite(p.y) ? p : null;
  }
  function start(n: NodeView): void {
    const el = n.el;
    const inline = el.getAttribute('style');
    set(
      el,
      'style',
      (inline ? inline + ';' : '') + 'cursor:grab;touch-action:none;user-select:none'
    );
    el.addEventListener(
      'pointerdown',
      (e) => {
        if (active || !e.isPrimary || e.button !== 0) return;
        const p = local(e);
        if (!p) return;
        active = {
          n,
          id: e.pointerId,
          origin: p,
          initial: n.delta,
          client: { x: e.clientX, y: e.clientY },
          dragged: false,
        };
        el.setPointerCapture(e.pointerId);
      },
      opts
    );
    el.addEventListener(
      'pointermove',
      (e) => {
        if (active?.n !== n || active.id !== e.pointerId) return;
        if (!active.dragged && dist(active.client, { x: e.clientX, y: e.clientY }) < 4) return;
        active.dragged = true;
        const p = local(e);
        if (!p) return;
        active.next = add(active.initial, sub(p, active.origin));
        if (!frame) frame = win.requestAnimationFrame(flush);
      },
      opts
    );
    const finish = (e: PointerEvent, commit: boolean) => {
      if (active?.n !== n || active.id !== e.pointerId) return;
      if (frame) win.cancelAnimationFrame(frame);
      const click = !active.dragged && dist(active.client, { x: e.clientX, y: e.clientY }) < 4;
      if (commit) flush();
      else frame = 0;
      active = null;
      if (commit && click) select(n);
    };
    el.addEventListener('pointerup', (e) => finish(e, true), opts);
    el.addEventListener('pointercancel', (e) => finish(e, false), opts);
    el.addEventListener('lostpointercapture', (e) => finish(e, false), opts);
  }
  function stop(): void {
    if (frame) win.cancelAnimationFrame(frame);
    if (active?.n.el.hasPointerCapture(active.id)) active.n.el.releasePointerCapture(active.id);
  }
  return { start, stop };
}

function labelButton(n: NodeView, set: WriteAttribute): void {
  if (n.el.getAttribute('aria-label')?.trim() || n.el.getAttribute('aria-labelledby')?.trim())
    return;
  const text = [...n.el.querySelectorAll(':scope > text, :scope > foreignObject')]
    .map((el) => el.textContent.trim())
    .filter(Boolean)
    .join(' ');
  set(n.el, 'aria-label', text || n.id);
}

function bind(scope: Scope, model: Map<string, Ends>): void {
  const svg = scope.svg as SVGSVGElement;
  const win = scope.doc.defaultView;
  if (!win || !svg.getScreenCTM()) return;
  const { set, restore } = attributes();
  const select = selection(set);
  const nodes = collectViews(svg, model);
  const abort = new win.AbortController(),
    opts = { signal: abort.signal };
  bindCanvas(svg, select, opts);
  const drag = bindDrag(svg, win, mover(svg, nodes, set), set, select, opts);
  for (const n of nodes.values()) {
    const el = n.el;
    if (el.matches('.clickable') || el.closest('a') || el.querySelector('a')) continue;
    set(el, 'role', 'button');
    set(el, 'tabindex', '0');
    labelButton(n, set);
    set(el, 'aria-pressed', 'false');
    el.addEventListener(
      'keydown',
      (e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          select(n);
        }
      },
      opts
    );
    const canDrag = n.movable && n.edges.length <= 12 && n.edges.every((e) => e.geometry);
    if (!canDrag) {
      el.addEventListener('click', () => select(n), opts);
      continue;
    }
    drag.start(n);
  }
  scope.onTeardown(() => {
    abort.abort();
    drag.stop();
    select(null);
    restore();
  });
}

function createFlowchartGestures(): AnyFeature {
  return defineFeature<State>({
    start(ctx) {
      return {
        enabled:
          ctx.diagram === 'flowchart' &&
          (ctx.config as { interactions?: { flowchartGestures?: unknown } }).interactions
            ?.flowchartGestures === true,
        edges: new Map(),
      };
    },
    collectNode(node, state) {
      if (!state.enabled || node.type !== 'Edge') return;
      const { edgeId, from, to } = node as unknown as Record<string, unknown>;
      if (typeof edgeId === 'string' && typeof from === 'string' && typeof to === 'string')
        state.edges.set(edgeId, { from, to });
    },
    plan({ enabled, edges }) {
      return {
        key: enabled ? JSON.stringify([...edges]) : '',
        bind(scope) {
          if (enabled) bind(scope, edges);
        },
      };
    },
  });
}

export const flowchartGestures = createFlowchartGestures();
