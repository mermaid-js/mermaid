import { describe, expect, it } from 'vitest';
import {
  checkColor,
  checkUrl,
  px,
  streamWriter,
  translate,
  treeWriter,
  type Attrs,
  type LabelBox,
  type LabelLink,
  type LinearGradient,
  type SvgWriter,
} from './index.ts';
import { CompactTree } from './tree.ts';
import type { LabelBoxSpan } from './writer.ts';
import { PAYLOADS } from './testing/index.ts';

// A writer-call corpus: each program is a list of writer calls, replayed on both backings.
type Program = (w: SvgWriter) => void;

const label = (lines: LabelBox['lines']): LabelBox => ({
  lines,
  lineHeight: 24,
  height: lines.length * 24,
  baseline: 17,
});

const HANDWRITTEN: Program[] = [
  () => {},
  (w) => w.leaf('rect'),
  (w) => {
    w.open('g');
    w.close();
  },
  (w) => {
    w.open('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [0, 0, 100.5, 50], role: 'img' });
    w.open('title', { id: 'p-title' });
    w.text('Title & <more>');
    w.close();
    w.open('g', { class: 'nodes', transform: translate(10, 20.256) });
    w.leaf('path', {
      d: w.path().moveTo(0, 0).lineTo(10, 10).curveTo(1, 2, 3, 4, 5, 6).close().done(),
    });
    w.leaf('polygon', { points: [0, 0, 10, 0, 5, 8.333] });
    w.close();
    w.close();
  },
  (w) => {
    const href = checkUrl('https://example.com/?a=1&b="2"', {});
    w.open('a', { href, target: '_blank' });
    w.leaf('rect', { width: 1, height: 1 });
    w.close();
    w.open('a', { rel: 'noopener noreferrer', href, target: '_blank' });
    w.close();
    w.open('a', { href, target: '_self' });
    w.close();
  },
  (w) => w.label(label([[{ text: 'single' }]]), 50, 20, { class: 'label' }),
  (w) =>
    w.label(
      label([
        [{ text: 'bold', bold: true }, { text: ' and ' }, { text: 'it', italic: true }],
        [],
        [{ text: 'u', underline: true }],
      ]),
      0,
      0
    ),
  (w) => w.label(label([]), 0, 0),
  (w) => w.label({ ...label([[{ text: 'left' }]]), left: true, width: 30, indents: [4] }, 50, 20),
  (w) => w.leaf('g', { 'data-ast': 'n:a\tb\nc\r\nd', class: 'x\ny' }),
  (w) => {
    w.open('text');
    w.text('');
    w.text('\u0000');
    w.close();
    w.open('text');
    w.text('a');
    w.text('b');
    w.close();
  },
  (w) => w.leaf('rect', { fill: checkColor('#f9f'), stroke: 'none', 'stroke-width': px(2.5) }),
  (w) => {
    const link: LabelLink = {
      href: checkUrl('https://example.com/?a=1&b=2', {})!,
      target: '_blank',
      title: 'Docs <v13>',
    };
    const other: LabelLink = {
      href: checkUrl('/local', {})!,
      target: '_self',
    };
    const boxSpan: LabelBoxSpan = {
      kind: 'box',
      text: '![icon](x)',
      width: 16,
      height: 16,
      baseline: 12,
      node: { tag: 'rect', attrs: { width: 16, height: 16 } },
      link,
    };
    w.label(label([[{ text: 'only', link }]]), 50, 20, { class: 'label' });
    w.label(
      label([
        [
          { text: 'bold', bold: true, link },
          { text: ' plain', link },
          { text: ' gap ' },
          { text: 'other', link: other },
        ],
        [{ text: 'second', link }],
      ]),
      10,
      20
    );
    w.label(
      label([[{ text: 'pre ', width: 20, link }, boxSpan, { text: ' post', width: 24, link }]]),
      40,
      30,
      { class: 'boxed' }
    );
    w.open('a', { href: other.href, target: '_self' });
    w.label(label([[{ text: 'nested', link }]]), 0, 0);
    w.label(label([[{ text: 't', width: 10, link }, boxSpan]]), 0, 0);
    w.close();
  },
  // Multi-line plain labels hitting Stream.writePlainMulti and its generic fallbacks.
  (w) => w.label(label([[{ text: 'first' }], [], [{ text: 'third' }]]), 50, 40),
  (w) => w.label(label([[{ text: 'ok' }], [{ text: '\u0001' }]]), 10, 24),
  (w) =>
    w.label(
      { ...label([[{ text: 'one' }], [{ text: 'two' }]]), left: true, width: 40, indents: [3, 7] },
      50,
      24
    ),
  (w) =>
    w.label(label([[{ text: 'a' }], [{ text: 'b' }]]), 10, 24, {
      'text-anchor': 'end',
      class: 'k',
    }),
  (w) => {
    const link: LabelLink = { href: checkUrl('https://example.com', {})!, target: '_self' };
    w.label(label([[{ text: 'plain' }], [{ text: 'go', link }]]), 10, 24);
  },
  (w) => w.label(label([[{ text: 'a & <b>' }], [{ text: '"quoted"' }]]), 10, 24),
];

// Seeded LCG, as in the reference implementation's fuzz corpus.
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function randomProgram(seed: number): Program {
  return (w) => {
    const rnd = random(seed);
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)] as T;
    const text = (): string => pick(PAYLOADS) + (rnd() < 0.3 ? pick(PAYLOADS) : '');
    const n = (): number => (rnd() - 0.5) * 10 ** Math.floor(rnd() * 6);
    const attrs = (): Attrs => {
      const a: Record<string, unknown> = {};
      if (rnd() < 0.5) a.class = text();
      if (rnd() < 0.5) a['data-id'] = text();
      if (rnd() < 0.5) a.x = n();
      if (rnd() < 0.3) a.y = n();
      if (rnd() < 0.2) a.fill = checkColor(text()) ?? 'none';
      if (rnd() < 0.2) a.transform = translate(n(), n());
      return a as Attrs;
    };
    let depth = 0;
    const steps = 1 + Math.floor(rnd() * 40);
    for (let i = 0; i < steps; i++) {
      const r = rnd();
      if (r < 0.25) {
        w.open(pick(['g', 'a', 'text', 'tspan', 'title'] as const), attrs());
        depth++;
      } else if (r < 0.45 && depth > 0) {
        w.close();
        depth--;
      } else if (r < 0.65) {
        w.leaf(pick(['rect', 'circle', 'path', 'line'] as const), attrs());
      } else if (r < 0.85) {
        w.label(
          label([[{ text: text(), bold: rnd() < 0.3 }], [{ text: text() }]]),
          n(),
          n(),
          attrs()
        );
      } else if (depth > 0) {
        try {
          w.text(text());
        } catch {
          // the open element cannot hold text; both backings refuse it the same way
        }
      }
    }
    while (depth-- > 0) w.close();
  };
}

function both(program: Program): [string, string] {
  const s = streamWriter();
  program(s);
  const t = treeWriter();
  program(t);
  return [s.finish(), t.finish()];
}

describe('streaming and tree backings', () => {
  it('give byte-identical output over the handwritten corpus', () => {
    for (const program of HANDWRITTEN) {
      const [a, b] = both(program);
      expect(b).toBe(a);
    }
  });

  it('give byte-identical output over 2000 seeded random programs', () => {
    let chars = 0;
    for (let seed = 1; seed <= 2000; seed++) {
      const [a, b] = both(randomProgram(seed));
      if (a !== b) expect(b, `seed ${seed}`).toBe(a);
      chars += a.length;
    }
    expect(chars).toBeGreaterThan(100_000);
  });

  it('write rel="noopener noreferrer" on every _blank link', () => {
    const [out] = both(HANDWRITTEN[4] as Program);
    expect(out).toBe(
      '<a href="https://example.com/?a=1&amp;b=&quot;2&quot;" target="_blank" rel="noopener noreferrer"><rect width="1" height="1"/></a>' +
        '<a rel="noopener noreferrer" href="https://example.com/?a=1&amp;b=&quot;2&quot;" target="_blank"/>' +
        '<a href="https://example.com/?a=1&amp;b=&quot;2&quot;" target="_self"/>'
    );
  });

  it('write a one-span label as a single centred <text>', () => {
    const [out] = both(HANDWRITTEN[5] as Program);
    expect(out).toBe('<text class="label" x="50" y="25" text-anchor="middle">single</text>');
  });

  it('write a multi-line label as tspans, one baseline per line', () => {
    const [out] = both(HANDWRITTEN[6] as Program);
    expect(out).toBe(
      '<text text-anchor="middle" xml:space="preserve">' +
        '<tspan x="0" y="-19" font-weight="bold">bold</tspan><tspan> and </tspan><tspan font-style="italic">it</tspan>' +
        '<tspan x="0" y="5"> </tspan>' +
        '<tspan x="0" y="29" text-decoration="underline">u</tspan>' +
        '</text>'
    );
  });

  it('match stream and tree on multi-line plain fast-path edge cases and fallbacks', () => {
    const [emptyMidStream, emptyMidTree] = both((w) =>
      w.label(label([[{ text: 'first' }], [], [{ text: 'third' }]]), 50, 40)
    );
    expect(emptyMidStream).toBe(emptyMidTree);
    expect(emptyMidStream).toContain('<tspan x="50" y="45"> </tspan>');

    const [droppedStream, droppedTree] = both((w) =>
      w.label(label([[{ text: 'ok' }], [{ text: '\u0001' }]]), 10, 24)
    );
    expect(droppedStream).toBe(droppedTree);
    expect(droppedStream).toContain('<tspan x="10" y="41"/>');

    const [indentedStream, indentedTree] = both((w) =>
      w.label(
        {
          ...label([[{ text: 'one' }], [{ text: 'two' }]]),
          left: true,
          width: 40,
          indents: [3, 7],
        },
        50,
        24
      )
    );
    expect(indentedStream).toBe(indentedTree);
    expect(indentedStream).toBe(
      '<text text-anchor="start" xml:space="preserve">' +
        '<tspan x="33" y="17">one</tspan><tspan x="37" y="41">two</tspan>' +
        '</text>'
    );

    const [anchorAttrStream, anchorAttrTree] = both((w) =>
      w.label(label([[{ text: 'a' }], [{ text: 'b' }]]), 10, 24, {
        'text-anchor': 'end',
        class: 'k',
      })
    );
    expect(anchorAttrStream).toBe(anchorAttrTree);
    expect(anchorAttrStream).toContain(
      '<text text-anchor="middle" class="k" xml:space="preserve">'
    );

    const link: LabelLink = { href: checkUrl('https://example.com', {})!, target: '_self' };
    const [linkedStream, linkedTree] = both((w) =>
      w.label(label([[{ text: 'plain' }], [{ text: 'go', link }]]), 10, 24)
    );
    expect(linkedStream).toBe(linkedTree);
    expect(linkedStream).toContain('<a href="https://example.com" target="_self"');

    const [escapedStream, escapedTree] = both((w) =>
      w.label(label([[{ text: 'a & <b>' }], [{ text: '"quoted"' }]]), 10, 24)
    );
    expect(escapedStream).toBe(escapedTree);
    expect(escapedStream).toBe(
      '<text text-anchor="middle" xml:space="preserve">' +
        '<tspan x="10" y="17">a &amp; &lt;b&gt;</tspan>' +
        '<tspan x="10" y="41">&quot;quoted&quot;</tspan>' +
        '</text>'
    );
  });
});

describe('data-ast off (R-PARSE-8)', () => {
  // `data-ast` on groups, leaves, a label's text and an edge, as a renderer writes it.
  const program: Program = (w) => {
    w.open('g', { class: 'node', 'data-id': 'A', 'data-ast': 'n:A' });
    w.leaf('rect', { width: 1, 'data-ast': 'n:A@2' });
    w.label(label([[{ text: 'A' }]]), 0, 0, { 'data-ast': 'n:A' });
    w.close();
    w.leaf('path', { class: 'edge', 'data-id': 'L_A_B_0', 'data-ast': 'e:A>B' });
  };
  const run = (w: ReturnType<typeof streamWriter> | ReturnType<typeof treeWriter>) => {
    program(w);
    return w.finish();
  };

  it('drops every data-ast on both backings and keeps the rest byte for byte', () => {
    const on = run(streamWriter());
    const off = run(streamWriter({ dataAst: false }));
    expect(on.match(/ data-ast=/g)).toHaveLength(4);
    expect(off).toBe(on.replace(/ data-ast="[^"]*"/g, ''));
    expect(run(treeWriter({ dataAst: false }))).toBe(off);
  });

  it('writes data-ast when the option is true or absent', () => {
    const on = run(streamWriter());
    expect(run(streamWriter({ dataAst: true }))).toBe(on);
    expect(run(treeWriter({ dataAst: true }))).toBe(on);
    expect(run(treeWriter())).toBe(on);
  });
});

describe('SvgTree view', () => {
  function sample() {
    const w = treeWriter();
    w.open('g', { class: 'nodes' });
    w.leaf('rect', { class: 'node big', 'data-id': 'A', x: 1 });
    w.open('g', { class: 'node', 'data-id': 'B' });
    w.open('text');
    w.text('B');
    w.close();
    w.close();
    w.close();
    return w;
  }

  it('finds elements by tag, class token and data-id in document order', () => {
    const w = sample();
    const t = w.tree;
    expect(t.find({ class: 'node' }).map((n) => t.getAttr(n, 'data-id'))).toEqual(['A', 'B']);
    expect(t.find({ tag: 'rect' })).toHaveLength(1);
    expect(t.find({ 'data-id': 'B', tag: 'g' })).toHaveLength(1);
    expect(t.find((n) => t.tag(n) === 'text')).toHaveLength(1);
  });

  it('edits attributes, appends and removes before serialisation', () => {
    const w = sample();
    const t = w.tree;
    const [a] = t.find({ 'data-id': 'A' });
    const [b] = t.find({ 'data-id': 'B' });
    t.setAttr(a!, 'x', 5.555);
    t.setAttr(a!, 'fill', checkColor('red'));
    t.setAttr(a!, 'class', undefined);
    const extra = t.append(b!, 'title');
    t.appendText(extra, 'tip <b>');
    t.remove(t.find({ tag: 'text' })[0]!);
    expect(w.finish()).toBe(
      '<g class="nodes"><rect data-id="A" x="5.56" fill="red"/><g class="node" data-id="B"><title>tip &lt;b&gt;</title></g></g>'
    );
  });

  it('keeps an appended element whose later attribute fails', () => {
    const w = sample();
    const t = w.tree;
    const [b] = t.find({ 'data-id': 'B' });
    // @ts-expect-error -- not an allowed attribute
    expect(() => t.append(b!, 'rect', { x: 1, onclick: 'x' })).toThrow(TypeError);
    expect(t.children(b!).map((n) => t.tag(n))).toEqual(['text', 'rect']);
    expect(w.finish()).toContain('<rect x="1"/>');
  });

  it('finds through the links a match callback edits', () => {
    const w = sample();
    const t = w.tree;
    const [nodes] = t.find({ class: 'nodes' });
    const seen = t.find((n) => {
      if (t.getAttr(n, 'data-id') === 'A') t.remove(t.find({ 'data-id': 'B' })[0]!);
      if (n === nodes) t.append(nodes, 'circle');
      return true;
    });
    expect(seen.map((n) => t.tag(n))).toEqual(['g', 'rect', 'circle']);
  });

  it('appends under an unknown parent handle as before', () => {
    const t = new CompactTree();
    expect(() => t.appendElement(9, 'g', undefined)).not.toThrow();
    expect(() => t.appendTextNode(9, 'x')).toThrow('<undefined> cannot hold text');
  });

  it('adds rel when a hook makes a link open in a new window', () => {
    const w = treeWriter();
    w.open('a', { href: checkUrl('/x', {}) });
    w.close();
    const [link] = w.tree.find({ tag: 'a' });
    w.tree.setAttr(link!, 'target', '_blank');
    expect(w.finish()).toBe('<a href="/x" target="_blank" rel="noopener noreferrer"/>');
  });

  it('accepts only allowed tags and attributes, also from untyped callers', () => {
    const w = sample();
    const t = w.tree;
    const [g] = t.find({ class: 'nodes' });
    // @ts-expect-error -- not an allowed tag
    expect(() => t.append(g!, 'script')).toThrow(TypeError);
    // @ts-expect-error -- not an allowed attribute
    expect(() => t.setAttr(g!, 'onclick', 'x')).toThrow(TypeError);
    // @ts-expect-error -- href needs a SafeUrl, and is not allowed on <g>
    expect(() => t.setAttr(g!, 'href', 'javascript:alert(1)')).toThrow(TypeError);
    expect(() => t.appendText(g!, 'x')).toThrow(TypeError);
  });
});

describe('user-space gradients', () => {
  it('writes defs once linearGradient was called, even when it threw', () => {
    for (const w of [streamWriter(), treeWriter()]) {
      w.open('svg');
      const bad = { x1: 0, x2: 1, from: 'url(#x)', to: 'red' } as unknown as LinearGradient;
      expect(() => w.linearGradient(bad)).toThrow(TypeError);
      w.leaf('rect');
      w.close();
      expect(w.finish()).toBe('<svg><defs></defs><rect/></svg>');
    }
  });
});

describe('streamWriter rootSize capture (review C5)', () => {
  // The stream backing's own field, which `StreamSvgWriter` does not declare (R1.6).
  const sized = () =>
    streamWriter() as ReturnType<typeof streamWriter> & {
      readonly rootSize?: readonly [number, number];
    };
  it('captures the written root <svg> viewBox size as VIEW_BOX reads it, else nothing', () => {
    const ok = sized();
    ok.open('svg', { viewBox: [-8, -4, 120, 60] });
    ok.close();
    expect(ok.rootSize).toEqual([120, 60]);

    const nonEnum = sized();
    const attrs: Attrs = {};
    Object.defineProperty(attrs, 'viewBox', { value: [0, 0, 50, 25], enumerable: false });
    nonEnum.open('svg', attrs);
    nonEnum.close();
    expect(nonEnum.rootSize).toBeUndefined();

    const neg = sized();
    neg.open('svg', { viewBox: [0, 0, -1, 10] });
    neg.close();
    expect(neg.rootSize).toBeUndefined();

    const huge = sized();
    huge.open('svg', { viewBox: [0, 0, 1e25, 10] });
    huge.close();
    expect(huge.rootSize).toBeUndefined();

    const frac = sized();
    frac.open('svg', { viewBox: [0, 0, 10.5, 20] });
    frac.close();
    expect(frac.rootSize).toEqual([10.5, 20]);

    const nested = sized();
    nested.open('g');
    nested.open('svg', { viewBox: [0, 0, 50, 25] });
    nested.close();
    nested.close();
    expect(nested.rootSize).toBeUndefined();
  });

  it('ignores inherited enumerable attributes in plain single-line and multi-line label fast paths', () => {
    const inherited = Object.assign(
      Object.create({ class: 'inherited' }) as Record<string, unknown>,
      {
        fill: '#111',
      }
    ) as Attrs;
    const [singleStream, singleTree] = both((w) =>
      w.label(label([[{ text: 'hello' }]]), 50, 25, inherited)
    );
    expect(singleStream).toBe(singleTree);
    expect(singleStream).not.toContain('inherited');

    const [multiStream, multiTree] = both((w) =>
      w.label(label([[{ text: 'first' }], [{ text: 'second' }]]), 50, 25, inherited)
    );
    expect(multiStream).toBe(multiTree);
    expect(multiStream).not.toContain('inherited');
  });
});
