import { describe, expect, it, vi } from 'vitest';
import {
  checkUrl,
  streamWriter,
  translate,
  treeWriter,
  type LabelLink,
  type SvgWriter,
} from './index.ts';
import type { LabelBoxSpan } from './writer.ts';

describe('SvgWriter (streaming)', () => {
  it('writes nested elements, leaves and text in call order', () => {
    const w = streamWriter();
    w.open('g', { class: 'nodes' });
    w.leaf('rect', { x: 1, y: 2, width: 30, height: 40 });
    w.open('text', { x: 5, y: 6 });
    w.text('hi');
    w.close();
    w.close();
    expect(w.finish()).toBe(
      '<g class="nodes"><rect x="1" y="2" width="30" height="40"/><text x="5" y="6">hi</text></g>'
    );
  });

  it('escapes text content', () => {
    const w = streamWriter();
    w.open('text');
    w.text('a < b && c > "d" \'e\'');
    w.close();
    expect(w.finish()).toBe("<text>a &lt; b &amp;&amp; c &gt; &quot;d&quot; 'e'</text>");
  });

  it('escapes attribute values so they cannot break out of the quotes', () => {
    const w = streamWriter();
    w.leaf('g', { class: 'x" onload="alert(1)', 'data-id': '<script>&' });
    expect(w.finish()).toBe(
      '<g class="x&quot; onload=&quot;alert(1)" data-id="&lt;script&gt;&amp;"/>'
    );
  });

  it('drops characters that are not allowed in XML', () => {
    const w = streamWriter();
    w.open('text');
    w.text('a\u0000b\u0008c\u000bd\u001fe\u007ff￾g￿h\ud800i\tj\nk');
    w.close();
    expect(w.finish()).toBe('<text>abcdefghi\tj\nk</text>');
  });

  it('writes tab, LF and CR in attribute values as character references (#208)', () => {
    const w = streamWriter();
    w.leaf('g', { 'data-ast': 'n:a\tb\nc\r\nd' });
    w.open('text');
    w.text('a\tb\nc');
    w.close();
    // An XML reader turns a raw tab, LF or CR in an attribute into a space; text keeps them.
    expect(w.finish()).toBe('<g data-ast="n:a&#9;b&#10;c&#13;&#10;d"/><text>a\tb\nc</text>');
  });

  it('keeps astral characters (valid surrogate pairs)', () => {
    const w = streamWriter();
    w.open('text');
    w.text('😀 𝄞');
    w.close();
    expect(w.finish()).toBe('<text>😀 𝄞</text>');
  });

  it('formats numbers to at most two decimals without trailing zeros', () => {
    const w = streamWriter();
    w.leaf('rect', { x: 0, y: -0, width: 1.5, height: 2.006 });
    w.leaf('rect', { x: 10.1, y: -3.14159, width: 1e-9, height: 123456.789 });
    w.leaf('rect', { x: 0.1 + 0.2, y: -0.004, width: 7.999, height: 2.05 });
    expect(w.finish()).toBe(
      '<rect x="0" y="0" width="1.5" height="2.01"/>' +
        '<rect x="10.1" y="-3.14" width="0" height="123456.79"/>' +
        '<rect x="0.3" y="0" width="8" height="2.05"/>'
    );
  });

  it('refuses non-finite numbers', () => {
    const w = streamWriter();
    expect(() => w.leaf('rect', { x: Number.NaN })).toThrow(RangeError);
    expect(() => w.leaf('rect', { y: Number.POSITIVE_INFINITY })).toThrow(RangeError);
  });

  it('skips attributes whose value is undefined', () => {
    const w = streamWriter();
    w.leaf('rect', { x: 1, y: undefined, class: 'a' });
    expect(w.finish()).toBe('<rect x="1" class="a"/>');
  });

  it('refuses tags and attributes outside the allow-list at runtime too', () => {
    const w = streamWriter();
    // @ts-expect-error -- not an allowed tag
    expect(() => w.open('script')).toThrow(TypeError);
    // @ts-expect-error -- not an allowed tag
    expect(() => w.leaf('foreignObject')).toThrow(TypeError);
    // @ts-expect-error -- not an allowed attribute
    expect(() => w.leaf('g', { onload: 'alert(1)' })).toThrow(TypeError);
  });

  it('refuses unbalanced close and unfinished elements', () => {
    const w = streamWriter();
    expect(() => w.close()).toThrow(Error);
    const v = streamWriter();
    v.open('g');
    expect(() => v.finish()).toThrow(Error);
  });

  it('rejects text outside an element that can hold it', () => {
    const w = streamWriter();
    w.open('rect');
    expect(() => w.text('x')).toThrow(TypeError);
  });
});

describe('SvgWriter label', () => {
  it('centres each line on the point by default', () => {
    const w = streamWriter();
    w.label(
      { lines: [[{ text: 'ab' }], [{ text: 'c' }]], lineHeight: 10, height: 20, baseline: 8 },
      50,
      20
    );
    expect(w.finish()).toBe(
      '<text text-anchor="middle" xml:space="preserve"><tspan x="50" y="18">ab</tspan><tspan x="50" y="28">c</tspan></text>'
    );
  });

  it('draws a left-aligned label (bullet lists) from the box edge plus each line indent', () => {
    const w = streamWriter();
    w.label(
      {
        lines: [[{ text: '• ab' }], [{ text: 'cd' }]],
        lineHeight: 10,
        height: 20,
        baseline: 8,
        left: true,
        width: 40,
        indents: [0, 7.5],
      },
      50,
      20
    );
    expect(w.finish()).toBe(
      '<text text-anchor="start" xml:space="preserve"><tspan x="30" y="18">• ab</tspan><tspan x="37.5" y="28">cd</tspan></text>'
    );
  });

  it('starts a left-aligned label of one plain run at the box edge (#206)', () => {
    const w = streamWriter();
    w.label(
      {
        lines: [[{ text: 'ab' }]],
        lineHeight: 10,
        height: 10,
        baseline: 8,
        left: true,
        width: 40,
        indents: [2],
      },
      50,
      20,
      { class: 'label' }
    );
    expect(w.finish()).toBe('<text class="label" x="32" y="23" text-anchor="start">ab</text>');
  });

  it('still forces noopener noreferrer when a _blank anchor receives a numeric rel at runtime', () => {
    const w = streamWriter();
    w.open('a', {
      href: checkUrl('https://example.com', { securityLevel: 'strict' })!,
      target: '_blank',
      rel: 123 as unknown as 'noopener noreferrer',
    });
    w.close();
    expect(w.finish()).toBe(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer"/>'
    );
  });
});

describe('SvgWriter inline label links', () => {
  const url = (href: string) => checkUrl(href, { securityLevel: 'strict' })!;

  it('bails out of the single-span fast path for a linked span', () => {
    const w = streamWriter();
    w.label(
      {
        lines: [[{ text: 'docs', link: { href: url('https://example.com'), target: '_blank' } }]],
        lineHeight: 10,
        height: 10,
        baseline: 8,
      },
      50,
      20
    );
    expect(w.finish()).toBe(
      '<text text-anchor="middle" xml:space="preserve">' +
        '<a href="https://example.com" target="_blank" text-decoration="underline" cursor="pointer" rel="noopener noreferrer">' +
        '<tspan x="50" y="23">docs</tspan>' +
        '</a></text>'
    );
  });

  it('emits <title> first when link.title is non-empty and omits it when empty', () => {
    const w = streamWriter();
    w.label(
      {
        lines: [
          [
            {
              text: 'tip',
              link: { href: url('https://example.com'), target: '_self', title: 'Go <now> & see' },
            },
            { text: ' ' },
            {
              text: 'empty',
              link: { href: url('https://example.org'), title: '' },
            },
          ],
        ],
        lineHeight: 10,
        height: 10,
        baseline: 8,
      },
      50,
      20
    );
    expect(w.finish()).toBe(
      '<text text-anchor="middle" xml:space="preserve">' +
        '<a href="https://example.com" target="_self" text-decoration="underline" cursor="pointer">' +
        '<title>Go &lt;now&gt; &amp; see</title>' +
        '<tspan x="50" y="23">tip</tspan>' +
        '</a>' +
        '<tspan> </tspan>' +
        '<a href="https://example.org" text-decoration="underline" cursor="pointer">' +
        '<tspan>empty</tspan>' +
        '</a></text>'
    );
  });

  it('groups consecutive spans with the same link inside one <a> and splits different links', () => {
    const shared: LabelLink = { href: url('https://example.com'), target: '_blank', title: 'Docs' };
    const equalCopy: LabelLink = {
      href: url('https://example.com'),
      target: '_blank',
      title: 'Docs',
    };
    const other: LabelLink = { href: url('https://other.example'), target: '_self' };
    const w = streamWriter();
    w.label(
      {
        lines: [
          [
            { text: 'See ' },
            { text: 'bold', bold: true, link: shared },
            { text: ' and ', link: shared },
            { text: 'it', italic: true, link: equalCopy },
            { text: ' or ', link: other },
            { text: 'end' },
          ],
          [{ text: 'next', link: shared }],
        ],
        lineHeight: 10,
        height: 20,
        baseline: 8,
      },
      50,
      20
    );
    expect(w.finish()).toBe(
      '<text text-anchor="middle" xml:space="preserve">' +
        '<tspan x="50" y="18">See </tspan>' +
        '<a href="https://example.com" target="_blank" text-decoration="underline" cursor="pointer" rel="noopener noreferrer">' +
        '<title>Docs</title>' +
        '<tspan font-weight="bold">bold</tspan><tspan> and </tspan><tspan font-style="italic">it</tspan>' +
        '</a>' +
        '<a href="https://other.example" target="_self" text-decoration="underline" cursor="pointer">' +
        '<tspan> or </tspan>' +
        '</a>' +
        '<tspan>end</tspan>' +
        '<a href="https://example.com" target="_blank" text-decoration="underline" cursor="pointer" rel="noopener noreferrer">' +
        '<title>Docs</title>' +
        '<tspan x="50" y="28">next</tspan>' +
        '</a></text>'
    );
  });

  it('wraps linked inline boxes in <a> inside <g> and repositions text after a box', () => {
    const link: LabelLink = { href: url('https://example.com'), target: '_blank', title: 'Logo' };
    const boxSpan: LabelBoxSpan = {
      kind: 'box',
      text: '![logo](x)',
      width: 20,
      height: 16,
      baseline: 12,
      node: { tag: 'rect', attrs: { width: 20, height: 16 } },
      link,
    };
    const w = streamWriter();
    w.label(
      {
        lines: [
          [
            { text: 'pre ', width: 20, link },
            boxSpan,
            { text: ' post', width: 20, link },
            { text: '!', width: 10, link },
          ],
        ],
        lineHeight: 20,
        height: 20,
        baseline: 14,
      },
      50,
      20,
      { 'data-id': 'task7', cursor: 'pointer' }
    );
    expect(w.finish()).toBe(
      '<text data-id="task7" cursor="pointer" text-anchor="start" xml:space="preserve">' +
        '<a href="https://example.com" target="_blank" text-decoration="underline" cursor="pointer" rel="noopener noreferrer">' +
        '<title>Logo</title>' +
        '<tspan x="15" y="24">pre </tspan>' +
        '</a></text>' +
        '<g data-id="task7" cursor="pointer" transform="translate(35,12)">' +
        '<a href="https://example.com" target="_blank" cursor="pointer" rel="noopener noreferrer">' +
        '<title>Logo</title>' +
        '<rect width="20" height="16"/>' +
        '</a></g>' +
        '<text data-id="task7" cursor="pointer" text-anchor="start" xml:space="preserve">' +
        '<a href="https://example.com" target="_blank" text-decoration="underline" cursor="pointer" rel="noopener noreferrer">' +
        '<title>Logo</title>' +
        '<tspan x="55" y="24"> post</tspan><tspan>!</tspan>' +
        '</a></text>'
    );
  });

  it.each([
    ['stream', () => streamWriter()],
    ['tree', () => treeWriter()],
  ] as const)(
    'flattens inline links inside an enclosing <a> and restores depth on close (%s)',
    (_name, makeWriter) => {
      const outer = url('https://outer.example');
      const inner: LabelLink = { href: url('https://inner.example'), target: '_blank' };
      const boxSpan: LabelBoxSpan = {
        kind: 'box',
        text: '![x](y)',
        width: 10,
        height: 10,
        baseline: 8,
        node: { tag: 'rect', attrs: { width: 10, height: 10 } },
        link: inner,
      };
      const onSingle = vi.fn();
      const onMulti = vi.fn();
      const onBoxed = vi.fn();
      const onPlain = vi.fn();
      const onAfter = vi.fn();

      const w: SvgWriter & { finish(): string } = makeWriter();
      w.open('a', { href: outer, target: '_self' });
      w.open('g');
      // Single-span fast path flattened to plain <text>
      w.label(
        {
          lines: [[{ text: 'one', link: inner }]],
          lineHeight: 10,
          height: 10,
          baseline: 8,
          onNestedLink: onSingle,
        },
        0,
        0
      );
      // Multi-span with multiple links calls onNestedLink only once
      w.label(
        {
          lines: [
            [
              { text: 'a', bold: true, link: inner },
              { text: 'b', link: inner },
            ],
            [{ text: 'c', link: inner }],
          ],
          lineHeight: 10,
          height: 20,
          baseline: 8,
          onNestedLink: onMulti,
        },
        0,
        0
      );
      // Boxed label with linked text and linked box calls onNestedLink only once
      w.label(
        {
          lines: [[{ text: 't', width: 10, link: inner }, boxSpan]],
          lineHeight: 10,
          height: 10,
          baseline: 8,
          onNestedLink: onBoxed,
        },
        0,
        0
      );
      // Plain label inside <a> does not call onNestedLink
      w.label(
        {
          lines: [[{ text: 'plain' }]],
          lineHeight: 10,
          height: 10,
          baseline: 8,
          onNestedLink: onPlain,
        },
        0,
        0
      );
      // Nested <a> depth 2 -> closing inner leaves depth 1 (still flattened)
      w.open('a', { href: outer });
      w.close();
      w.label(
        {
          lines: [[{ text: 'still', link: inner }]],
          lineHeight: 10,
          height: 10,
          baseline: 8,
          onNestedLink: onSingle,
        },
        0,
        0
      );
      w.close(); // </g>
      w.close(); // </a>

      // Outside <a> again: link renders normally and onNestedLink is not called
      w.label(
        {
          lines: [[{ text: 'outside', link: inner }]],
          lineHeight: 10,
          height: 10,
          baseline: 8,
          onNestedLink: onAfter,
        },
        0,
        0
      );

      const out = w.finish();
      expect(onSingle).toHaveBeenCalledTimes(2);
      expect(onMulti).toHaveBeenCalledTimes(1);
      expect(onBoxed).toHaveBeenCalledTimes(1);
      expect(onPlain).not.toHaveBeenCalled();
      expect(onAfter).not.toHaveBeenCalled();
      // Only the trailing outside <a> carries href="https://inner.example"
      expect((out.match(/href="https:\/\/inner\.example"/g) ?? []).length).toBe(1);
      expect(out).toContain('<text x="0" y="3" text-anchor="middle">one</text>');
      expect(out).toContain(
        '<tspan x="0" y="-2" font-weight="bold">a</tspan><tspan>b</tspan><tspan x="0" y="8">c</tspan>'
      );
      expect(out).toContain('<g transform="translate(0,-5)"><rect width="10" height="10"/></g>');
      expect(out).toContain(
        '<text text-anchor="middle" xml:space="preserve">' +
          '<a href="https://inner.example" target="_blank" text-decoration="underline" cursor="pointer" rel="noopener noreferrer">' +
          '<tspan x="0" y="3">outside</tspan></a></text>'
      );
    }
  );

  it.each([
    ['stream', () => streamWriter()],
    ['tree', () => treeWriter()],
  ] as const)(
    'flattens <a> inside inline box fragments when linked or inside an enclosing <a>, but keeps standalone (%s)',
    (_name, makeWriter) => {
      const outer = url('/outer');
      const inner = url('/inner');
      const fragmentWithA = {
        tag: 'g' as const,
        children: [
          {
            tag: 'a' as const,
            attrs: { href: inner },
            children: [{ tag: 'rect' as const, attrs: { width: 10, height: 10 } }],
          },
          { tag: 'a' as const, attrs: { href: inner } },
        ],
      };
      const linkedBox: LabelBoxSpan = {
        kind: 'box',
        text: '$$x$$',
        width: 10,
        height: 10,
        baseline: 8,
        node: fragmentWithA,
        link: { href: outer, target: '_self' },
      };
      const plainBox: LabelBoxSpan = {
        kind: 'box',
        text: '$$x$$',
        width: 10,
        height: 10,
        baseline: 8,
        node: fragmentWithA,
      };
      const onLinked = vi.fn();
      const onEnclosing = vi.fn();
      const onStandalone = vi.fn();

      // 1) <a href="/outer">$$x$$</a> where $$x$$ fragment contains <a href="/inner">
      const w1: SvgWriter & { finish(): string } = makeWriter();
      w1.label(
        {
          lines: [[linkedBox]],
          lineHeight: 10,
          height: 10,
          baseline: 8,
          onNestedLink: onLinked,
        },
        0,
        0
      );
      const out1 = w1.finish();
      expect(onLinked).toHaveBeenCalledTimes(1);
      expect(out1).toBe(
        '<g transform="translate(-5,-5)">' +
          '<a href="/outer" target="_self" cursor="pointer">' +
          '<g><rect width="10" height="10"/></g>' +
          '</a></g>'
      );

      // 2) Enclosing node <a> with a provider fragment containing <a>
      const w2: SvgWriter & { finish(): string } = makeWriter();
      w2.open('a', { href: outer });
      w2.label(
        {
          lines: [[plainBox]],
          lineHeight: 10,
          height: 10,
          baseline: 8,
          onNestedLink: onEnclosing,
        },
        0,
        0
      );
      w2.close();
      const out2 = w2.finish();
      expect(onEnclosing).toHaveBeenCalledTimes(1);
      expect(out2).toBe(
        '<a href="/outer"><g transform="translate(-5,-5)"><g><rect width="10" height="10"/></g></g></a>'
      );

      // 3) Standalone provider fragment keeps its <a> unchanged
      const w3: SvgWriter & { finish(): string } = makeWriter();
      w3.label(
        {
          lines: [[plainBox]],
          lineHeight: 10,
          height: 10,
          baseline: 8,
          onNestedLink: onStandalone,
        },
        0,
        0
      );
      const out3 = w3.finish();
      expect(onStandalone).not.toHaveBeenCalled();
      expect(out3).toBe(
        '<g transform="translate(-5,-5)">' +
          '<g><a href="/inner"><rect width="10" height="10"/></a><a href="/inner"/></g>' +
          '</g>'
      );

      // 4) Flattening <a> with non-link attrs preserves them on a <g> wrapper with zero nested <a>
      const transformedBox: LabelBoxSpan = {
        ...linkedBox,
        node: {
          tag: 'g',
          children: [
            {
              tag: 'a',
              attrs: { href: inner, target: '_blank', transform: translate(10, 0) },
              children: [{ tag: 'rect', attrs: { width: 10, height: 10 } }],
            },
          ],
        },
      };
      const onTransformed = vi.fn();
      const w4: SvgWriter & { finish(): string } = makeWriter();
      w4.label(
        {
          lines: [[transformedBox]],
          lineHeight: 10,
          height: 10,
          baseline: 8,
          onNestedLink: onTransformed,
        },
        0,
        0
      );
      const out4 = w4.finish();
      expect(onTransformed).toHaveBeenCalledTimes(1);
      expect(out4).toBe(
        '<g transform="translate(-5,-5)">' +
          '<a href="/outer" target="_self" cursor="pointer">' +
          '<g><g transform="translate(10,0)"><rect width="10" height="10"/></g></g>' +
          '</a></g>'
      );

      // 5) Flattening <a> with non-link attrs inside <text> uses <tspan> so SVG still renders text
      const textBox: LabelBoxSpan = {
        ...linkedBox,
        node: {
          tag: 'text',
          children: [
            {
              tag: 'a',
              attrs: { href: inner, class: 'tok' },
              children: [{ tag: 'tspan', children: ['hi'] }],
            },
          ],
        },
      };
      const onTextNested = vi.fn();
      const w5: SvgWriter & { finish(): string } = makeWriter();
      w5.label(
        {
          lines: [[textBox]],
          lineHeight: 10,
          height: 10,
          baseline: 8,
          onNestedLink: onTextNested,
        },
        0,
        0
      );
      const out5 = w5.finish();
      expect(onTextNested).toHaveBeenCalledTimes(1);
      expect(out5).toBe(
        '<g transform="translate(-5,-5)">' +
          '<a href="/outer" target="_self" cursor="pointer">' +
          '<text><tspan class="tok"><tspan>hi</tspan></tspan></text>' +
          '</a></g>'
      );
    }
  );
});

describe('SvgWriter inline box reading order (#9293)', () => {
  const mathBox: LabelBoxSpan = {
    kind: 'box',
    text: '$$\\sqrt{n}$$',
    width: 24,
    height: 16,
    baseline: 12,
    node: {
      tag: 'g',
      attrs: { role: 'math', 'aria-label': '\\sqrt{n}' },
      children: [{ tag: 'rect', attrs: { width: 24, height: 16 } }],
    },
  };

  it.each([
    ['stream', () => streamWriter()],
    ['tree', () => treeWriter()],
  ] as const)(
    'interleaves text runs and inline boxes in DOM reading order (%s)',
    (_name, makeWriter) => {
      const w: SvgWriter & { finish(): string } = makeWriter();
      w.label(
        {
          lines: [[{ text: 'Text and ', width: 40 }, mathBox, { text: ' math', width: 26 }]],
          lineHeight: 20,
          height: 20,
          baseline: 14,
        },
        50,
        20,
        { class: 'lbl', 'data-id': 'A' }
      );
      expect(w.finish()).toBe(
        '<text class="lbl" data-id="A" text-anchor="start" xml:space="preserve">' +
          '<tspan x="5" y="24">Text and </tspan>' +
          '</text>' +
          '<g class="lbl" data-id="A" transform="translate(45,12)">' +
          '<g role="math" aria-label="\\sqrt{n}"><rect width="24" height="16"/></g>' +
          '</g>' +
          '<text class="lbl" data-id="A" text-anchor="start" xml:space="preserve">' +
          '<tspan x="69" y="24"> math</tspan>' +
          '</text>'
      );
    }
  );

  it('emits leading box before trailing text and groups consecutive text lines without boxes', () => {
    const w = streamWriter();
    w.label(
      {
        lines: [[mathBox, { text: ' one', width: 20 }], [{ text: 'two', width: 20 }]],
        lineHeight: 20,
        height: 40,
        baseline: 14,
      },
      50,
      20,
      { class: 'node-icon-text' }
    );
    expect(w.finish()).toBe(
      '<g class="node-icon-text" transform="translate(28,2)">' +
        '<g role="math" aria-label="\\sqrt{n}"><rect width="24" height="16"/></g>' +
        '</g>' +
        '<text class="node-icon-text" text-anchor="start" xml:space="preserve">' +
        '<tspan x="52" y="14"> one</tspan>' +
        '<tspan x="40" y="34">two</tspan>' +
        '</text>'
    );
  });

  it('emits unique id and data-ast attributes only on the first text run', () => {
    const w = streamWriter();
    w.label(
      {
        lines: [[{ text: 'A ', width: 10 }, mathBox, { text: ' B', width: 10 }]],
        lineHeight: 20,
        height: 20,
        baseline: 14,
      },
      50,
      20,
      { id: 'lbl-1', 'data-ast': 'title', class: 'radarTitle', 'data-id': 'title' }
    );
    const out = w.finish();
    expect(out.match(/id="lbl-1"/g)).toHaveLength(1);
    expect(out.match(/data-ast="title"/g)).toHaveLength(1);
    expect(out).toBe(
      '<text id="lbl-1" data-ast="title" class="radarTitle" data-id="title" text-anchor="start" xml:space="preserve">' +
        '<tspan x="28" y="24">A </tspan>' +
        '</text>' +
        '<g class="radarTitle" data-id="title" transform="translate(38,12)">' +
        '<g role="math" aria-label="\\sqrt{n}"><rect width="24" height="16"/></g>' +
        '</g>' +
        '<text class="radarTitle" data-id="title" text-anchor="start" xml:space="preserve">' +
        '<tspan x="62" y="24"> B</tspan>' +
        '</text>'
    );
  });
});
