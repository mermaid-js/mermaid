import { describe, expect, it } from 'vitest';
import { Style } from '@mermaid-js/core/text';
import {
  applyCachedIntrinsicSize,
  CLIP_CLASS,
  createMeasureHost,
  emptiedElements,
  hasTextBesidesImages,
  measure,
  mountLabels,
  styleLabelImages,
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
  let probing = false;
  return {
    textContent: text,
    getAttribute: (name: string) => attrs[name] ?? null,
    get probing() {
      return probing;
    },
    animate(frames: Record<string, string[]>) {
      probing = Object.values(frames)[0]?.[0] === 'none';
      return { cancel: () => void (probing = false) };
    },
  };
}

function placeholder(opts: {
  rect?: Record<string, string> | null;
  desc?: string | null;
  fill?: string;
  source?: ReturnType<typeof part>;
  classes?: readonly string[];
}) {
  const rect = opts.rect === null ? null : part(opts.rect ?? { width: '40', height: '20' });
  const desc = opts.desc === null ? null : part({}, opts.desc ?? '<b>x</b>');
  const classSet = new Set(opts.classes ?? []);
  const g = {
    get fill() {
      // A page rule wins over the shared group's presentation attribute.
      return opts.fill ?? (opts.source?.probing ? 'none' : 'rgb(1, 2, 3)');
    },
    closest: (sel: string) => (sel === '[fill]' ? (opts.source ?? null) : null),
    children: [rect, desc] as unknown[],
    classList: { contains: (cls: string) => classSet.has(cls) },
    querySelector: (sel: string) => {
      const child = sel === ':scope > rect' ? rect : desc;
      return g.children.includes(child) ? child : null;
    },
    replaceChildren: (...nodes: unknown[]) => void (g.children = nodes),
  };
  return g;
}

function rootOf(
  gs: ReturnType<typeof placeholder>[],
  withView = true,
  wrapperColor = 'rgb(1, 2, 3)'
) {
  const view = {
    getComputedStyle: (element: { fill?: string }) => ({
      fill: element.fill,
      color: wrapperColor,
    }),
  };
  const document = {
    defaultView: withView ? view : null,
    createElementNS: (ns: string, tag: string) => holderOf(ns, tag),
  };
  return {
    ownerDocument: document,
    contains: (source: unknown) => gs.some((g) => g.closest('[fill]') === source),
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
  it('swaps each placeholder for a foreignObject of its size holding the sanitized HTML, aligned to its top (#9341)', () => {
    const g = placeholder({ rect: { width: '40', height: '20' }, desc: '<b>x</b>' });
    expect(mountLabels(rootOf([g]), sanitize)).toBe(1);
    const holder = mounted(g);
    expect(holder.ns).toBe('http://www.w3.org/2000/svg');
    expect(holder.tag).toBe('foreignObject');
    expect(holder.attrs).toEqual({ width: '40', height: '20' });
    expect(holder.children[0].firstElementChild).toEqual({
      html: '<b>x</b>',
      style: { verticalAlign: 'top', color: 'rgb(1, 2, 3)' },
    });
  });

  it('distinguishes a shared theme fill from a matching page override (#9551)', () => {
    const source = part({ fill: 'var(--_pt)' });
    const inherited = placeholder({ source });
    const fixed = placeholder({ source, fill: 'rgb(1, 2, 3)' });
    mountLabels(rootOf([inherited, fixed]), sanitize);
    expect(source.getAttribute('fill')).toBe('var(--_pt)');
    expect(mounted(inherited).children[0].firstElementChild).toMatchObject({
      style: { color: 'var(--_pt)' },
    });
    expect(mounted(fixed).children[0].firstElementChild).toMatchObject({
      style: { color: 'rgb(1, 2, 3)' },
    });
  });

  it('uses the SVG colour when the same reference resolves differently on the wrapper', () => {
    const g = placeholder({ source: part({ fill: 'var(--_pt)' }) });
    mountLabels(rootOf([g], true, 'rgb(4, 5, 6)'), sanitize);
    expect(mounted(g).children[0].firstElementChild).toMatchObject({
      style: { color: 'rgb(1, 2, 3)' },
    });
  });

  it('keeps earlier colours and propagates a failure reading the next placeholder', () => {
    const first = placeholder({ fill: 'rgb(2, 4, 6)' });
    const error = new Error('placeholder style read failed');
    let fail = true;
    const second = placeholder({
      get fill(): string {
        if (fail) throw error;
        return 'rgb(3, 6, 9)';
      },
    });
    const original = second.children;
    const root = rootOf([first, second]);
    expect(() => mountLabels(root, sanitize)).toThrow(error);
    expect(second.children).toBe(original);
    const holder = mounted(first);
    expect(holder.children[0].firstElementChild).toMatchObject({
      style: { color: 'rgb(2, 4, 6)' },
    });
    fail = false;
    expect(mountLabels(root, sanitize)).toBe(1);
    expect(first.children).toHaveLength(1);
    expect(mounted(first)).toBe(holder);
    expect(mounted(second).children[0].firstElementChild).toMatchObject({
      style: { color: 'rgb(3, 6, 9)' },
    });
  });

  it('restores SVG fills and all computed colours if reading a label style throws', () => {
    const other = part({ fill: 'var(--_nt)' });
    const source = part({ fill: 'var(--_pt)' });
    const g = placeholder({
      source,
      get fill() {
        if (source.probing) throw new Error('style read failed');
        return 'rgb(1, 2, 3)';
      },
    });
    const labels = [placeholder({ source: other }), placeholder({}), g];
    expect(() => mountLabels(rootOf(labels), sanitize)).toThrow('style read failed');
    expect(other.probing).toBe(false);
    expect(source.probing).toBe(false);
    expect(other.getAttribute('fill')).toBe('var(--_nt)');
    expect(source.getAttribute('fill')).toBe('var(--_pt)');
    for (const label of labels) {
      expect(mounted(label).children[0].firstElementChild).toMatchObject({
        style: { color: 'rgb(1, 2, 3)' },
      });
    }
  });

  it('keeps the computed colour for references outside the Mermaid theme', () => {
    const g = placeholder({ source: part({ fill: 'var(--other)' }) });
    mountLabels(rootOf([g]), sanitize);
    expect(mounted(g).children[0].firstElementChild).toMatchObject({
      style: { color: 'rgb(1, 2, 3)' },
    });
  });

  it('gives the HTML no colour when the placeholder has none to inherit', () => {
    for (const fill of ['none', 'url(#gradient)', '']) {
      const g = placeholder({ fill, source: part({ fill: 'var(--_pt)' }) });
      mountLabels(rootOf([g]), sanitize);
      expect(mounted(g).children[0].firstElementChild).toEqual({
        html: '<b>x</b>',
        style: { verticalAlign: 'top' },
      });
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

  it('applies single-line ellipsis clipping styles to wrapper and block descendants when a placeholder carries CLIP_CLASS (#8990)', () => {
    const g = placeholder({
      rect: { width: '120', height: '18' },
      desc: '<div class="html-label"><div>VeryLongUnbrokenSectionName</div></div>',
      classes: [CLIP_CLASS],
    });
    const nestedDiv = { tagName: 'DIV', style: {} as Record<string, string> };
    const blockSanitize: Sanitize = (html) => {
      const wrapper = {
        html,
        style: {} as Record<string, string>,
        querySelectorAll: (sel: string) => (sel.includes('div') ? [nestedDiv] : []),
      };
      return { firstElementChild: wrapper } as unknown as DocumentFragment;
    };
    expect(mountLabels(rootOf([g]), blockSanitize)).toBe(1);
    expect(mounted(g).attrs).toEqual({ width: '120', height: '18' });
    const expectedEllipsis = {
      maxWidth: '100%',
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
    };
    const mountedWrapper = mounted(g).children[0].firstElementChild as {
      style: Record<string, string>;
    };
    expect(mountedWrapper.style).toEqual({
      verticalAlign: 'top',
      color: 'rgb(1, 2, 3)',
      ...expectedEllipsis,
    });
    expect(nestedDiv.style).toEqual(expectedEllipsis);
  });
});

describe('measure (#8990, D930)', () => {
  function fakeMeasureDocument() {
    let bodyAppends = 0;
    const created: Record<string, unknown>[] = [];
    const bodyChildren = new Set<object>();
    const makeEl = () => {
      const node: Record<string, unknown> = {
        className: '',
        style: { cssText: '' } as Record<string, string>,
        children: new Set<object>(),
        textContent: '',
        outerHTML: '<div class="html-label">ok</div>',
        append(child: unknown) {
          if (child && typeof child === 'object' && 'parent' in child) {
            (this.children as Set<object>).add(child);
            (child as { parent: unknown }).parent = this;
          }
        },
        remove() {
          const p = this.parent as { children: Set<object> } | null;
          if (p) {
            p.children.delete(this);
            this.parent = null;
          }
        },
        parent: null as unknown,
        querySelectorAll: () => [],
        getBoundingClientRect: () => ({ width: 50, height: 18 }),
        scrollWidth: 50,
      };
      created.push(node);
      return node;
    };
    const body = {
      children: bodyChildren,
      append(child: Record<string, unknown>) {
        bodyAppends++;
        bodyChildren.add(child);
        child.parent = body;
      },
    };
    return {
      document: { body, createElement: () => makeEl() } as unknown as Document,
      bodyChildren,
      getBodyAppends: () => bodyAppends,
      created,
    };
  }

  // D930: the label is laid out at least `minWidth` wide, never past its `maxWidth` (as v12's
  // `width` under `max-width`), and not at all for a value that is no positive width.
  it.each([
    [120, Infinity, '120px'],
    [120, 200, '120px'],
    [120, 80, '80px'],
    [300, 200, '200px'],
    [undefined, 200, undefined],
    [0, 200, undefined],
    [-5, 200, undefined],
    [Number.NaN, 200, undefined],
    [Infinity, 200, undefined],
  ])('sets min-width for minWidth %s and maxWidth %s to %s', (minWidth, maxWidth, expected) => {
    const { document, created } = fakeMeasureDocument();
    const font = { family: 'arial', size: 12, weight: 400 };
    const label = { html: 'ok', font, maxWidth, minWidth, className: 'html-label' };
    measure(document, sanitize, label);
    const wrapper = created.find((n) => n.className === 'html-label')!;
    expect((wrapper.style as Record<string, string>).minWidth).toBe(expected);
  });

  it('reuses a provided sharedHost without appending to document.body again, and cleans up wrappers', () => {
    const { document, bodyChildren, getBodyAppends } = fakeMeasureDocument();
    const host = createMeasureHost(document);
    const label = {
      html: 'ok',
      font: { family: 'arial', size: 12, weight: 400 },
      maxWidth: Infinity,
      className: 'html-label',
    };
    expect(getBodyAppends()).toBe(1);
    expect(bodyChildren.size).toBe(1);

    measure(document, sanitize, label, undefined, host);
    measure(document, sanitize, label, undefined, host);
    expect(getBodyAppends()).toBe(1);
    expect(bodyChildren.size).toBe(1);
    expect((host as unknown as { children: Set<object> }).children.size).toBe(0);

    host.remove();
    expect(bodyChildren.size).toBe(0);

    // Without sharedHost, measure() creates and immediately removes its own temporary host.
    measure(document, sanitize, label);
    expect(getBodyAppends()).toBe(2);
    expect(bodyChildren.size).toBe(0);
  });

  it('applies base StyleBits (bold, italic, underline, strike, mono) to the measured wrapper', () => {
    const { document, created } = fakeMeasureDocument();
    const font = { family: 'arial', size: 12, weight: 400 };
    measure(document, sanitize, {
      html: 'ok',
      font,
      maxWidth: Infinity,
      className: 'html-label',
      style: Style.Bold | Style.Italic | Style.Underline | Style.Strike | Style.Mono,
    });
    const wrapper = created.find((n) => n.className === 'html-label')!;
    expect(wrapper.style).toMatchObject({
      fontFamily: 'monospace',
      fontSize: '12px',
      fontWeight: 'bold',
      fontStyle: 'italic',
      textDecoration: 'underline line-through',
    });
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
    style: {
      display: '',
      flexDirection: '',
      width: '',
      minWidth: '',
      maxWidth: '',
      marginLeft: '',
      marginRight: '',
      marginInlineStart: '',
      marginInlineEnd: '',
      ...style,
    },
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

  it('centres every image in its label, as the text is centred (mermaid-js/mermaid#9229)', () => {
    const sized = imgNode({ width: '60' });
    const auto = imgNode();
    styleLabelImages(wrapperOf([sized, textNode(' text '), auto]), 16);
    for (const img of [sized, auto]) {
      expect(img.style).toMatchObject({ marginLeft: 'auto', marginRight: 'auto' });
    }
  });

  it("keeps an author's horizontal margin (mermaid-js/mermaid#9229)", () => {
    const left = imgNode({}, { marginLeft: '4px' });
    const right = imgNode({}, { marginRight: '0px' });
    styleLabelImages(wrapperOf([left, textNode(' text '), right]), 16);
    expect(left.style).toMatchObject({ marginLeft: '4px', marginRight: '' });
    expect(right.style).toMatchObject({ marginLeft: '', marginRight: '0px' });
  });

  it("keeps an author's logical inline margin (mermaid-js/mermaid#9229)", () => {
    const start = imgNode({}, { marginInlineStart: '4px' });
    const end = imgNode({}, { marginInlineEnd: '0px' });
    styleLabelImages(wrapperOf([start, textNode(' text '), end]), 16);
    for (const img of [start, end]) {
      expect(img.style).toMatchObject({ marginLeft: '', marginRight: '' });
    }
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
    minHeight: '',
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

  it('reserves space for a failed image without changing authored sizes (#9223)', () => {
    const src = 'bad.png';
    const icon = cacheImg({ attrs: { src } });
    const text = cacheImg({ attrs: { src, alt: 'Logo' } });
    const decorative = cacheImg({ attrs: { src, alt: '' } });
    const sized = cacheImg({ attrs: { src, height: '12' } });
    const styled = cacheImg({ attrs: { src }, style: { height: '2em' } });
    const minimum = cacheImg({ attrs: { src }, style: { minHeight: '3em' } });
    const cache = new Map([[src, { loaded: false, naturalWidth: 0, naturalHeight: 0 }]]);
    applyCachedIntrinsicSize(
      [icon, text, decorative, sized, styled, minimum].map(
        (img) => img as unknown as HTMLImageElement
      ),
      cache
    );
    expect(minimum.style.minHeight).toBe('3em');
    expect(icon.style.minHeight).toBe('16px');
    expect(text.style.minHeight).toBe('max(16px, 1lh)');
    for (const img of [decorative, sized, styled]) expect(img.style.minHeight).toBe('');
  });

  it.each(['height', 'minHeight'])(
    'reserves space for a failed image with %s: auto (#9223)',
    (property) => {
      const src = 'missing.png';
      const img = cacheImg({ attrs: { src }, style: { [property]: 'auto' } });
      const cache = new Map([[src, { loaded: false, naturalWidth: 0, naturalHeight: 0 }]]);
      applyCachedIntrinsicSize([img as unknown as HTMLImageElement], cache);
      expect(img.style.minHeight).toBe('16px');
    }
  );

  it('leaves authored dimensions and skips images without usable intrinsic sizes', () => {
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

  it('passes a line-break opportunity and an empty ruby annotation', () => {
    expect(names(el('div', 'very', el('wbr', '')))).toEqual([]);
    const ruby = el('ruby', '東', el('rt', 'とう'), el('rp', ''), el('rt', ''));
    expect(names(el('div', '', ruby))).toEqual([]);
    expect(names(el('div', '', el('ruby', '')))).toEqual(['ruby']);
  });
});
