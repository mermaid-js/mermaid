import { describe, expect, it, vi } from 'vitest';
import { blockPass, type Bind, type DrawBlocks } from './block-pass.ts';
import type { Session } from './session.ts';

const { lazy } = blockPass({} as Session, {} as never);

interface Result {
  readonly svg: string;
}

class Node {
  parentElement: Node | null = null;
  readonly children: Node[];
  constructor(
    readonly tagName: string,
    readonly attrs: Record<string, string>,
    children: Node[] = []
  ) {
    this.children = children;
    for (const c of children) c.parentElement = this;
  }
  getAttribute(name: string): string | null {
    return this.attrs[name] ?? null;
  }
  querySelectorAll(selector: string): Node[] {
    const match = (n: Node) =>
      selector === 'svg' ? n.tagName === 'svg' : n.getAttribute('data-id') !== null;
    return this.children.flatMap((c) => [
      ...(match(c) ? [c] : []),
      ...c.querySelectorAll(selector),
    ]);
  }
}

const el = (tag: string, attrs: Record<string, string> = {}, ...children: Node[]) =>
  new Node(tag, attrs, children);
const asEl = (n: Node) => n as unknown as Element;

function binderFor(binds: Record<string, Bind>, run?: { mounts: boolean; afterMount: Bind }) {
  const blocks: DrawBlocks = () =>
    new Map(Object.entries(binds).map(([id, bind]) => [id, { diagram: {} as never, bind }]));
  const l = lazy(blocks, () => 'host', vi.fn());
  for (const id of Object.keys(binds)) l.embed?.(id);
  const mounting = run && {
    mounts: run.mounts,
    afterMount: (e: Element, _r: Result, ctx?: never) => run.afterMount(e, ctx),
  };
  return (result: Result, host?: boolean) => l.mounter(mounting)(result, host);
}

function root() {
  const deep = el('svg', { id: 'deep' });
  const ba = el('svg', { id: 'ba' }, el('g', { 'data-id': 'x' }, deep));
  const bb = el('svg', { id: 'bb' });
  const r = el(
    'svg',
    {},
    el('g', { 'data-id': 'a' }, el('g', {}, ba)),
    el('g', { 'data-id': 'b' }, bb)
  );
  return { r, ba, bb };
}

describe('block-pass binder', () => {
  it('is undefined when neither the draw nor its blocks bind', () => {
    expect(binderFor({})({ svg: '' })).toBeUndefined();
    expect(binderFor({}, { mounts: false, afterMount: vi.fn() })({ svg: '' })).toBeUndefined();
  });

  it('runs only the draw binder when no block binds', () => {
    const own = vi.fn();
    const { r } = root();
    binderFor({}, { mounts: true, afterMount: own })({ svg: '' })!(asEl(r));
    expect(own).toHaveBeenCalledWith(r, undefined);
  });

  it("binds each block one level down in a root, by its holder's data-id", () => {
    const [a, b, x] = [vi.fn(), vi.fn(), vi.fn()];
    const { r, ba, bb } = root();
    binderFor({ a, b, x })({ svg: '' })!(asEl(r));
    expect(a).toHaveBeenCalledWith(ba);
    expect(b).toHaveBeenCalledWith(bb);
    expect(x).not.toHaveBeenCalled();
  });

  it('skips a block whose holder has no binder', () => {
    const a = vi.fn();
    const r = el('svg', {}, el('svg'), el('g', { 'data-id': 'a' }, el('svg')));
    binderFor({ a })({ svg: '' })!(asEl(r));
    expect(a).toHaveBeenCalledOnce();
  });

  it("binds in the host's root among several in the mount element", () => {
    const a = vi.fn();
    const { r, ba } = root();
    const other = el('svg', {}, el('g', { 'data-id': 'a' }, el('svg')));
    const mount = el('div', {}, other, r);
    binderFor({ a })({ svg: ' data-id="a" data-id="x" data-id="b"' }, true)!(asEl(mount));
    expect(a).toHaveBeenCalledOnce();
    expect(a).toHaveBeenCalledWith(ba);
  });

  it('binds a host given its own root even with its text', () => {
    const b = vi.fn();
    const { r, bb } = root();
    binderFor({ b })({ svg: 'unused' }, true)!(asEl(r));
    expect(b).toHaveBeenCalledWith(bb);
  });
});
