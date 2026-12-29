import { afterEach, expect, it, vi } from 'vitest';
import { flowchartGestures } from './flowchart-gestures.ts';
import { createScope } from './scope.ts';
import { FakeDoc, FakeEl } from './testing/fake-dom.ts';

const matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, isIdentity: true, inverse: () => matrix };

class TestPoint {
  constructor(
    readonly x: number,
    readonly y: number
  ) {}
  matrixTransform(): TestPoint {
    return this;
  }
}

class SvgEl extends FakeEl {
  readonly transform = { baseVal: { numberOfItems: 0, getItem: () => ({ matrix }) } };
  readonly viewBox = { baseVal: { x: -10, y: -10, width: 320, height: 220 } };
  readonly svgListeners = new Map<string, (e: object) => void>();
  readonly capture = new Set<number>();
  readonly paint = new Map<string, string>();
  box = { x: 0, y: 0, width: 10, height: 10 };
  pathX = 0;
  constructor(tag: string, doc: FakeDoc) {
    super(tag, doc);
    const style = this.paint;
    Object.assign(this.style, {
      getPropertyValue: (k: string) => style.get(k) ?? '',
      getPropertyPriority: () => '',
      setProperty: (k: string, v: string) => style.set(k, v),
      removeProperty: (k: string) => style.delete(k),
    });
  }
  removeAttribute(name: string): void {
    this.attrs.delete(name);
  }
  getScreenCTM() {
    return matrix;
  }
  getBBox() {
    return this.box;
  }
  getTotalLength(): number {
    return 40;
  }
  getPointAtLength(at: number): TestPoint {
    return new TestPoint(this.pathX + at, 40);
  }
  setPointerCapture(id: number): void {
    this.capture.add(id);
  }
  hasPointerCapture(id: number): boolean {
    return this.capture.has(id);
  }
  releasePointerCapture(id: number): void {
    this.capture.delete(id);
  }
  override addEventListener(
    type: string,
    fn: (e: object) => void = () => {},
    opts?: AddEventListenerOptions
  ): void {
    if (opts?.signal?.aborted) return;
    this.svgListeners.set(type, fn);
    opts?.signal?.addEventListener('abort', () => this.svgListeners.delete(type), { once: true });
  }
  fire(type: string, extra: Record<string, unknown> = {}): void {
    this.svgListeners.get(type)?.({
      target: this,
      isPrimary: true,
      button: 0,
      pointerId: 1,
      clientX: 10,
      clientY: 40,
      preventDefault: () => {},
      ...extra,
    });
    if (type === 'pointerup' || type === 'pointercancel') this.capture.delete(1);
  }
  matches(selector: string): boolean {
    const cls = this.getAttribute('class') ?? '';
    return selector.split(', ').some((s) => {
      if (s.startsWith('.')) return cls.split(' ').includes(s.slice(1));
      const [tag, klass] = s.split('.');
      return this.tagName === tag && (klass === undefined || cls.split(' ').includes(klass));
    });
  }
  closest(sel: string): SvgEl | null {
    return this.matches(sel) ? this : ((this.parentElement as SvgEl | null)?.closest(sel) ?? null);
  }
  override querySelectorAll(sel: string): SvgEl[] {
    if (sel === '[data-id]') return super.querySelectorAll(sel) as SvgEl[];
    if (sel === ':scope > path:not(.marker)')
      return (this.children as SvgEl[]).filter(
        (e) => e.tagName === 'path' && !e.matches('.marker')
      );
    if (sel.startsWith(':scope > ')) {
      return (this.children as SvgEl[]).filter((e) => e.matches(sel.replaceAll(':scope > ', '')));
    }
    return (this.all() as SvgEl[]).filter((e) => e.matches(sel));
  }
  querySelector(sel: string): SvgEl | null {
    return this.querySelectorAll(sel)[0] ?? null;
  }
}

function scene() {
  vi.stubGlobal('DOMPoint', TestPoint);
  const doc = new FakeDoc();
  let frame: (() => void) | undefined;
  Object.assign(doc.defaultView, {
    AbortController,
    requestAnimationFrame(cb: () => void) {
      frame = cb;
      return 1;
    },
    cancelAnimationFrame() {
      frame = undefined;
    },
  });
  const svg = new SvgEl('svg', doc);
  function group(id: string, klass: string): SvgEl {
    const el = new SvgEl('g', doc);
    el.setAttribute('data-id', id);
    el.setAttribute('class', klass);
    svg.appendChild(el);
    return el;
  }
  function node(id: string, x: number, y: number): SvgEl {
    const el = group(id, 'node');
    el.box = { x, y, width: 20, height: 20 };
    return el;
  }
  const a = node('A', 20, 30),
    b = node('B', 80, 30),
    c = node('C', 140, 30);
  const linked = node('Link', 20, 130);
  linked.setAttribute('class', 'node clickable');
  const e = group('edge', 'edge'),
    path = new SvgEl('path', doc);
  path.pathX = 40;
  e.appendChild(path);
  path.setAttribute('d', 'M40,40L80,40');
  const { scope, teardown } = createScope(svg as unknown as Element);
  function bind() {
    flowchartGestures
      .plan(
        { enabled: true, edges: new Map([['edge', { from: 'A', to: 'B' }]]) },
        doc as unknown as Document
      )
      .bind(scope);
  }
  return { svg, a, b, c, linked, path, teardown, bind, tick: () => frame?.() };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it('routes a drag without toggling selection and restores its edits on teardown', () => {
  const d = scene();
  d.bind();
  expect(d.linked.getAttribute('role')).toBeNull();
  d.a.fire('pointerdown');
  d.a.fire('pointerup');
  expect(d.a.getAttribute('aria-pressed')).toBe('true');
  d.a.fire('pointerdown');
  d.a.fire('pointermove', { clientY: 48 });
  d.tick();
  d.a.fire('pointermove', { clientY: 65 });
  d.a.fire('pointerup', { clientY: 65 });
  expect(d.a.getAttribute('transform')).toContain('translate(0,25)');
  expect(d.path.getAttribute('d')).toMatch(/^M40\.000,65\.000.*L80\.000,40\.000$/);
  expect(d.a.getAttribute('aria-pressed')).toBe('true');
  expect(d.c.getAttribute('transform')).toBeNull();
  d.svg.fire('keydown', { key: 'Escape' });
  expect(d.a.getAttribute('aria-pressed')).toBe('false');
  d.teardown();
  d.a.fire('keydown', { key: 'Enter' });
  d.a.fire('pointerdown');
  d.a.fire('pointermove', { clientY: 65 });
  d.tick();
  expect(d.a.capture.size).toBe(0);
  expect(d.a.getAttribute('transform')).toBeNull();
  expect(d.a.getAttribute('aria-pressed')).toBeNull();
  expect(d.path.getAttribute('d')).toBe('M40,40L80,40');
});

it('does not apply a cancelled frame or an overlapping destination', () => {
  const d = scene();
  d.bind();
  d.b.fire('pointerdown');
  d.b.fire('pointermove', { clientX: 70 });
  d.tick();
  expect(d.b.getAttribute('transform')).toBeNull();
  d.b.fire('pointermove', { clientY: 80 });
  d.b.fire('pointercancel');
  d.tick();
  expect(d.b.getAttribute('transform')).toBeNull();
  expect(d.b.getAttribute('aria-pressed')).toBe('false');
  d.b.fire('keydown', { key: 'Enter' });
  d.svg.fire('pointerdown');
  d.svg.fire('pointerup');
  expect(d.b.getAttribute('aria-pressed')).toBe('false');
  d.teardown();
});

it('keeps accessible names and restores marker paint', () => {
  const d = scene();
  const doc = d.svg.ownerDocument;
  const label = new SvgEl('text', doc);
  label.textContent = 'Pay invoice';
  d.a.appendChild(label);
  d.b.setAttribute('aria-labelledby', 'host-label');
  d.c.setAttribute('aria-label', 'Another host label');
  const circle = new SvgEl('circle', doc);
  circle.setAttribute('class', 'marker');
  const cross = new SvgEl('path', doc);
  cross.setAttribute('class', 'marker');
  cross.setAttribute('stroke', 'black');
  const edge = d.path.parentElement!;
  edge.appendChild(circle);
  edge.appendChild(cross);
  d.bind();
  expect(d.a.getAttribute('aria-label')).toBe('Pay invoice');
  expect(d.b.getAttribute('aria-label')).toBeNull();
  expect(d.c.getAttribute('aria-label')).toBe('Another host label');
  d.a.fire('keydown', { key: 'Enter' });
  expect(circle.paint.has('fill')).toBe(true);
  expect(cross.paint.has('stroke')).toBe(true);
  d.teardown();
  expect(circle.paint.has('fill')).toBe(false);
  expect(cross.paint.has('stroke')).toBe(false);
});
