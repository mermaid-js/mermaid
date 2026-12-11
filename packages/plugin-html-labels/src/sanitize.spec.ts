import { describe, expect, it } from 'vitest';
import { tidyAttributes, type LinkRules } from './sanitize.ts';

// The unit suite has no DOM (R-ARCH-1), so these stand-ins carry only what `tidyAttributes`
// reads. The browser specs in e2e/dom/html-labels.spec.ts run it inside DOMPurify.
function styleOf(declarations: Record<string, string>) {
  const props = new Map(Object.entries(declarations));
  return {
    get length() {
      return props.size;
    },
    [Symbol.iterator]: () => [...props.keys()][Symbol.iterator](),
    getPropertyValue: (name: string) => props.get(name) ?? '',
    removeProperty: (name: string) => void props.delete(name),
    remaining: () => Object.fromEntries(props),
  };
}

function element(attributes: Record<string, string>, style?: Record<string, string>) {
  const attrs = new Map(Object.entries(attributes));
  const node = {
    style: style && styleOf(style),
    getAttribute: (name: string) => attrs.get(name) ?? null,
    hasAttribute: (name: string) => attrs.has(name),
    setAttribute: (name: string, value: string) => void attrs.set(name, value),
    removeAttribute: (name: string) => void attrs.delete(name),
    attrs: () => Object.fromEntries(attrs),
  };
  return node;
}

function tidy(node: ReturnType<typeof element>, links: LinkRules = {}): void {
  tidyAttributes(node as unknown as Element, links);
}

describe('tidyAttributes', () => {
  it('keeps the links the render allows and drops the rest', () => {
    const a = element({ href: 'https://example.com/', src: 'javascript:alert(1)' });
    tidy(a);
    expect(a.attrs()).toEqual({ href: 'https://example.com/' });
  });

  it('follows the render: stricter drops absolute links, linkSchemes adds a scheme', () => {
    const stricter = element({ href: 'https://example.com/' });
    tidy(stricter, { securityLevel: 'stricter' });
    expect(stricter.attrs()).toEqual({});

    const listed = element({ href: 'myapp://open' });
    tidy(listed, { linkSchemes: ['myapp'] });
    expect(listed.attrs()).toEqual({ href: 'myapp://open' });
  });

  it('checks src with checkImageUrl: raster data: images stay under stricter, external src is stripped with URL_REFUSED (D854)', () => {
    const raster = [
      'data:image/png;base64,iVBORw0KGgo=',
      'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
      'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
    ];
    for (const url of raster) {
      const warnings: { code: string; message: string }[] = [];
      const img = element({ src: url });
      tidy(img, {
        securityLevel: 'stricter',
        warn: (w) => {
          warnings.push(w);
        },
      });
      expect(img.attrs(), url).toEqual({ src: url });
      expect(warnings, url).toEqual([]);

      // Raster data: URLs are for image src only, never link href.
      const link = element({ href: url });
      tidy(link, { securityLevel: 'loose' });
      expect(link.attrs(), `href ${url}`).toEqual({});
    }

    const rel = element({ src: './icon.png' });
    tidy(rel, { securityLevel: 'stricter' });
    expect(rel.attrs()).toEqual({ src: './icon.png' });

    const extWarnings: { code: string; message: string }[] = [];
    const ext = element({ src: 'https://example.com/pic.png' });
    tidy(ext, {
      securityLevel: 'stricter',
      warn: (w) => {
        extWarnings.push(w);
      },
    });
    expect(ext.attrs()).toEqual({});
    expect(extWarnings.map((w) => w.code)).toEqual(['URL_REFUSED']);

    for (const level of ['strict', 'loose'] as const) {
      const ok = element({ src: 'https://example.com/pic.png' });
      tidy(ok, { securityLevel: level });
      expect(ok.attrs(), level).toEqual({ src: 'https://example.com/pic.png' });
    }
  });

  it('refuses data:image/svg+xml in src at every securityLevel with URL_REFUSED (D854)', () => {
    const svgUrls = [
      'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>',
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=',
    ];
    for (const level of ['loose', 'strict', 'stricter'] as const) {
      for (const url of svgUrls) {
        const warnings: { code: string; message: string }[] = [];
        const img = element({ src: url });
        tidy(img, {
          securityLevel: level,
          warn: (w) => {
            warnings.push(w);
          },
        });
        expect(img.attrs(), `${level} ${url}`).toEqual({});
        expect(
          warnings.map((w) => w.code),
          `${level} ${url}`
        ).toEqual(['URL_REFUSED']);
      }
    }
  });

  it('drops the declarations that position the element or load something', () => {
    const span = element(
      { style: 'x' },
      { color: 'red', position: 'fixed', 'z-index': '9', background: 'url(https://x/)' }
    );
    tidy(span);
    expect(span.style?.remaining()).toEqual({ color: 'red' });
    expect(span.attrs()).toEqual({ style: 'x' });
  });

  it('drops the style attribute when nothing is left in it', () => {
    const span = element({ style: 'x' }, { top: '0', 'background-image': 'image-set("a.png" 1x)' });
    tidy(span);
    expect(span.attrs()).toEqual({});
  });

  it('drops the style attribute of an element that has no style object', () => {
    const node = element({ style: 'position:fixed' });
    tidy(node);
    expect(node.attrs()).toEqual({});
  });

  it('cuts a new browsing context off from the page', () => {
    const a = element({ href: 'https://example.com/', target: '_blank' });
    tidy(a);
    expect(a.attrs()).toEqual({
      href: 'https://example.com/',
      target: '_blank',
      rel: 'noopener noreferrer',
    });
  });

  it('leaves an element without links, style or target as it is', () => {
    const b = element({ class: 'x' });
    tidy(b);
    expect(b.attrs()).toEqual({ class: 'x' });
  });
});
