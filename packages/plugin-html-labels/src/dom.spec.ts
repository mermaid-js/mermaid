import { describe, expect, it } from 'vitest';
import {
  applyCachedIntrinsicSize,
  emptiedElements,
  hasTextBesidesImages,
  hitWrapLimit,
  mountLabels,
  styleLabelImages,
  wrappedSize,
} from './dom.ts';
import type { Sanitize } from './sanitize.ts';

// The unit suite has no DOM (R-ARCH-1), so these stand-ins carry only what `mountLabels` reads.
// The browser specs in e2e/dom/html-labels.spec.ts mount real labels.

interface Holder {
  ns: string;
  tag: string;
  attrs: Record<string, string>;
  children: unknown[];
}

function holderOf(ns: string, tag: string): Holder & Record<string, unknown> {
  const holder: Holder & Record<string, unknown> = { ns, tag, attrs: {}, children: [] };
  holder.setAttribute = (name: string, value: string) => void (holder.attrs[name] = value);
  holder.append = (child: unknown) => void holder.children.push(child);
  return holder;
}

function part(attrs: Record<string, string> = {}, text = '') {
  return { textContent: text, getAttribute: (name: string) => attrs[name] ?? null };
}

function placeholder(opts: {
  rect?: Record<string, string> | null;
  desc?: string | null;
  fill?: string;
}) {
  const rect = opts.rect === null ? null : part(opts.rect ?? { width: '40', height: '20' });
  const desc = opts.desc === null ? null : part({}, opts.desc ?? '<b>x</b>');
  const g = {
    fill: opts.fill ?? 'rgb(1, 2, 3)',
    children: [rect, desc] as unknown[],
    querySelector: (sel: string) => (sel === ':scope > rect' ? rect : desc),
    replaceChildren: (...nodes: unknown[]) => void (g.children = nodes),
  };
  return g;
}

function rootOf(gs: ReturnType<typeof placeholder>[], withView = true) {
  const view = { getComputedStyle: (g: { fill: string }) => ({ fill: g.fill }) };
  const document = {
    defaultView: withView ? view : null,
    createElementNS: (ns: string, tag: string) => holderOf(ns, tag),
  };
  return {
    ownerDocument: document,
    querySelectorAll: (sel: string) => (sel === 'g.mermaid-html-label' ? gs : []),
  } as unknown as Element;
}

/** A sanitizer whose fragment wraps one element with a style, or none when `html` is empty. */
const sanitize: Sanitize = (html) => {
  const wrapper = html ? { html, style: {} as Record<string, string> } : null;
  return { firstElementChild: wrapper } as unknown as DocumentFragment;
};

function mounted(g: ReturnType<typeof placeholder>) {
  const [holder] = g.children as [Holder & { children: [{ firstElementChild: unknown }] }];
  return holder;
}

describe('mountLabels', () => {
  it('swaps each placeholder for a foreignObject of its size holding the sanitized HTML', () => {
    const g = placeholder({ rect: { width: '40', height: '20' }, desc: '<b>x</b>' });
    expect(mountLabels(rootOf([g]), sanitize)).toBe(1);
    const holder = mounted(g);
    expect(holder.ns).toBe('http://www.w3.org/2000/svg');
    expect(holder.tag).toBe('foreignObject');
    expect(holder.attrs).toEqual({ width: '40', height: '20' });
    expect(holder.children[0].firstElementChild).toEqual({
      html: '<b>x</b>',
      style: { color: 'rgb(1, 2, 3)' },
    });
  });

  it('gives the HTML no colour when the placeholder has none to inherit', () => {
    for (const fill of ['none', 'url(#gradient)', '']) {
      const g = placeholder({ fill });
      mountLabels(rootOf([g]), sanitize);
      expect(mounted(g).children[0].firstElementChild).toEqual({ html: '<b>x</b>', style: {} });
    }
  });

  it('mounts empty HTML, and a rect without a size as 0 × 0', () => {
    const g = placeholder({ rect: {}, desc: '' });
    expect(mountLabels(rootOf([g]), sanitize)).toBe(1);
    expect(mounted(g).attrs).toEqual({ width: '0', height: '0' });
  });

  it('leaves a placeholder without its rect or its desc alone, so mounting twice changes nothing', () => {
    const noRect = placeholder({ rect: null });
    const noDesc = placeholder({ desc: null });
    const before = [noRect.children, noDesc.children];
    expect(mountLabels(rootOf([noRect, noDesc]), sanitize)).toBe(0);
    expect([noRect.children, noDesc.children]).toEqual(before);
  });

  it('mounts nothing in a document without a window', () => {
    const g = placeholder({});
    expect(mountLabels(rootOf([g], false), sanitize)).toBe(0);
  });
});

interface FakeNode {
  nodeType: number;
  tagName?: string;
  textContent?: string;
  childNodes: FakeNode[];
  attrs?: Record<string, string>;
  style?: Record<string, string>;
  hasAttribute?: (name: string) => boolean;
}

const textNode = (text: string): FakeNode => ({ nodeType: 3, textContent: text, childNodes: [] });

function imgNode(attrs: Record<string, string> = {}, style: Record<string, string> = {}): FakeNode {
  return {
    nodeType: 1,
    tagName: 'IMG',
    childNodes: [],
    attrs,
    style: { display: '', flexDirection: '', width: '', minWidth: '', maxWidth: '', ...style },
    hasAttribute: (name) => name in attrs,
  };
}

function elNode(tagName: string, childNodes: FakeNode[]): FakeNode {
  return { nodeType: 1, tagName, childNodes };
}

function wrapperOf(childNodes: FakeNode[]) {
  const imgs: FakeNode[] = [];
  const walk = (n: FakeNode): void => {
    if (n.tagName?.toLowerCase() === 'img') imgs.push(n);
    for (const c of n.childNodes) walk(c);
  };
  const root = elNode('DIV', childNodes);
  walk(root);
  return {
    ...root,
    querySelectorAll: (sel: string) => (sel === 'img' ? imgs : []),
  } as unknown as HTMLElement;
}

describe('hasTextBesidesImages and styleLabelImages (#1577)', () => {
  it('detects whether a wrapper has non-whitespace text beside its images', () => {
    expect(hasTextBesidesImages(wrapperOf([imgNode()]))).toBe(false);
    expect(hasTextBesidesImages(wrapperOf([textNode('   '), imgNode(), textNode('\n')]))).toBe(
      false
    );
    expect(hasTextBesidesImages(wrapperOf([elNode('SPAN', [imgNode()])]))).toBe(false);
    expect(hasTextBesidesImages(wrapperOf([imgNode(), textNode(' hello')]))).toBe(true);
    expect(hasTextBesidesImages(wrapperOf([imgNode(), elNode('B', [textNode('bold')])]))).toBe(
      true
    );
  });

  it('gives an image-only label 5 × fontSize width and flex layout', () => {
    const img = imgNode();
    styleLabelImages(wrapperOf([img]), 16);
    expect(img.style).toMatchObject({
      display: 'flex',
      flexDirection: 'column',
      minWidth: '80px',
      maxWidth: '80px',
      width: '',
    });
  });

  it('gives images beside text width: 100% and flex layout', () => {
    const first = imgNode();
    const second = imgNode();
    styleLabelImages(wrapperOf([first, textNode(' more text '), second]), 16);
    for (const img of [first, second]) {
      expect(img.style).toMatchObject({
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        minWidth: '',
        maxWidth: '',
      });
    }
  });

  it('preserves explicit width attribute or inline width styles, and sizes max-width-only images', () => {
    const withAttr = imgNode({ width: '140' });
    const withStyle = imgNode({}, { width: '50px' });
    const withMax = imgNode({}, { maxWidth: '120px' });
    styleLabelImages(wrapperOf([withAttr, withStyle, withMax]), 16);
    expect(withAttr.style).toMatchObject({
      display: 'flex',
      flexDirection: 'column',
      width: '',
      minWidth: '',
      maxWidth: '',
    });
    expect(withStyle.style).toMatchObject({ width: '50px', minWidth: '', maxWidth: '' });
    expect(withMax.style).toMatchObject({ width: '80px', minWidth: '', maxWidth: '120px' });
  });
});

function cacheImg(opts: {
  attrs?: Record<string, string>;
  style?: Record<string, string>;
  complete?: boolean;
  naturalWidth?: number;
}) {
  const attrs: Record<string, string> = { ...(opts.attrs ?? {}) };
  const style: Record<string, string> = {
    aspectRatio: '',
    width: '',
    height: '',
    ...(opts.style ?? {}),
  };
  return {
    attrs,
    style,
    complete: opts.complete ?? false,
    naturalWidth: opts.naturalWidth ?? 0,
    hasAttribute: (name: string) => name in attrs,
    getAttribute: (name: string) => attrs[name] ?? null,
    setAttribute: (name: string, value: string) => void (attrs[name] = value),
  };
}

describe('applyCachedIntrinsicSize', () => {
  it('stamps width, height, and aspect-ratio when neither dimension is authored', () => {
    const img = cacheImg({ attrs: { src: 'a.png' } });
    const cache = new Map([['a.png', { loaded: true, naturalWidth: 200, naturalHeight: 100 }]]);
    applyCachedIntrinsicSize([img as unknown as HTMLImageElement], cache);
    expect(img.attrs).toEqual({ src: 'a.png', width: '200', height: '100' });
    expect(img.style).toMatchObject({ aspectRatio: '200 / 100', height: 'auto' });
  });

  it('scales the missing dimension proportionally when only width or height is authored', () => {
    const withWidth = cacheImg({ attrs: { src: 'a.png', width: '100' } });
    const withHeight = cacheImg({ attrs: { src: 'a.png', height: '50' } });
    const cache = new Map([['a.png', { loaded: true, naturalWidth: 200, naturalHeight: 100 }]]);
    applyCachedIntrinsicSize(
      [withWidth as unknown as HTMLImageElement, withHeight as unknown as HTMLImageElement],
      cache
    );
    expect(withWidth.attrs).toEqual({ src: 'a.png', width: '100', height: '50' });
    expect(withWidth.style).toMatchObject({ aspectRatio: '200 / 100', height: 'auto' });
    expect(withHeight.attrs).toEqual({ src: 'a.png', height: '50', width: '100' });
    expect(withHeight.style).toMatchObject({ aspectRatio: '200 / 100', width: 'auto' });
  });

  it('skips decoded, uncached, failed, or non-positive images, and leaves both-authored sizes', () => {
    const decoded = cacheImg({ attrs: { src: 'a.png' }, complete: true, naturalWidth: 200 });
    const failed = cacheImg({ attrs: { src: 'bad.png' } });
    const noSrc = cacheImg({});
    const both = cacheImg({ attrs: { src: 'a.png', width: '40', height: '30' } });
    const cache = new Map([
      ['a.png', { loaded: true, naturalWidth: 200, naturalHeight: 100 }],
      ['bad.png', { loaded: false, naturalWidth: 0, naturalHeight: 0 }],
    ]);
    applyCachedIntrinsicSize(
      [decoded, failed, noSrc, both].map((x) => x as unknown as HTMLImageElement),
      cache
    );
    expect(decoded.attrs).toEqual({ src: 'a.png' });
    expect(failed.attrs).toEqual({ src: 'bad.png' });
    expect(noSrc.attrs).toEqual({});
    expect(both.attrs).toEqual({ src: 'a.png', width: '40', height: '30' });
    expect(both.style.aspectRatio).toBe('200 / 100');
  });
});

/** A stand-in element: its tag, its text, its children, and what `emptiedElements` asks. */
interface Fake {
  tagName: string;
  textContent: string;
  parentElement: Fake | null;
  children: Fake[];
  querySelector(sel: string): Fake | null;
  querySelectorAll(sel: string): Fake[];
}

/** `tag` holding `text` and then `kids`; its textContent is all of it, as the DOM's is. */
function el(tag: string, text: string, ...kids: Fake[]): Fake {
  const all = (f: Fake): Fake[] => f.children.flatMap((c) => [c, ...all(c)]);
  const node: Fake = {
    tagName: tag.toUpperCase(),
    textContent: text + kids.map((k) => k.textContent).join(''),
    parentElement: null,
    children: kids,
    querySelector: (sel) =>
      all(node).find((c) => sel.split(', ').includes(c.tagName.toLowerCase())) ?? null,
    querySelectorAll: () => all(node),
  };
  for (const k of kids) k.parentElement = node;
  return node;
}

describe('emptiedElements (#8989)', () => {
  const names = (wrapper: Fake) => emptiedElements(wrapper as unknown as Element);

  it('finds an allowed element that text shaped like a tag became, with nothing in it', () => {
    expect(names(el('div', '', el('table', '')))).toEqual(['table']);
    expect(names(el('div', 'rows, then  again', el('table', '')))).toEqual(['table']);
  });

  it('gives only the outermost empty element', () => {
    expect(names(el('div', '', el('table', '', el('tbody', ''))))).toEqual(['table']);
  });

  it('passes elements that hold text, an image or a break, and empty table cells', () => {
    expect(names(el('div', 'a ', el('p', ' b')))).toEqual([]);
    expect(names(el('div', '', el('b', 'x')))).toEqual([]);
    expect(names(el('div', '', el('span', '', el('img', ''))))).toEqual([]);
    expect(names(el('div', '', el('p', '', el('br', ''))))).toEqual([]);
    expect(names(el('div', '', el('hr', '')))).toEqual([]);
    const row = el('tr', '', el('td', 'a'), el('td', ''));
    expect(names(el('div', '', el('table', '', el('tbody', '', row))))).toEqual([]);
  });
});

describe('HTML label wrap tolerance', () => {
  const width = 120;

  it('treats a label clamped to exactly the wrapping width as at the limit', () => {
    expect(hitWrapLimit(120, width)).toBe(true);
    expect(wrappedSize(120, width)).toBe(120);
  });

  it('treats a label measured a fraction of a pixel under the wrapping width as at the limit', () => {
    // What a page zoom of 110% reports for a label clamped to 120px
    expect(hitWrapLimit(119.99999237060547, width)).toBe(true);
    expect(wrappedSize(119.99999237060547, width)).toBe(120);
  });

  it('treats a label that measures wider than the wrapping width as at the limit', () => {
    expect(hitWrapLimit(180.5, width)).toBe(true);
    expect(wrappedSize(180.5, width)).toBe(181);
  });

  it('does not treat a short label as at the wrap limit', () => {
    expect(hitWrapLimit(60, width)).toBe(false);
    expect(wrappedSize(60, width)).toBe(60);
  });

  it('never treats an unbounded width as at the wrap limit', () => {
    expect(hitWrapLimit(5000, Number.POSITIVE_INFINITY)).toBe(false);
    expect(wrappedSize(5000, Number.POSITIVE_INFINITY)).toBe(5000);
  });
});
