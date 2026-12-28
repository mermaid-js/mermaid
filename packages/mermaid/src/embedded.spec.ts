/**
 * Embedded diagrams (ADR-15, #664): `mermaid <id>["Title"] { … }` blocks in a flowchart,
 * checked at the public API seam: text in, SVG and errors out.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assertInert } from '@mermaid-js/core/svg';
import { createMermaid, MermaidError } from './index.ts';

const LOGIN = [
  'flowchart LR',
  '  A --> login',
  '  mermaid login["Login flow"] {',
  '    sequenceDiagram',
  '      U->>S: credentials',
  '      S-->>U: token',
  '  }',
  '  login --> B',
].join('\n');

/** Start tags of every `<svg>` in the output, the outer root first. */
function roots(svg: string): string[] {
  return [...svg.matchAll(/<svg\b[^>]*>/g)].map((m) => m[0]);
}

function attr(tag: string, name: string): string | undefined {
  return new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
}

async function rejection(p: Promise<unknown>): Promise<MermaidError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(MermaidError);
    return e as MermaidError;
  }
  throw new Error('expected a rejection');
}

describe('a mermaid block in a flowchart', () => {
  it('renders the inner diagram as a nested <svg> inside the host', async () => {
    const m = createMermaid();
    const { svg } = await m.render('host', LOGIN);
    const all = roots(svg);
    expect(all).toHaveLength(2);
    expect(all[1]).toContain('mermaid-sequence');
    expect(svg).toContain('credentials');
    assertInert(svg);
  });

  it('writes the render id on the outer root only', async () => {
    const { svg } = await createMermaid().render('host', LOGIN);
    const [outer, inner] = roots(svg);
    expect(attr(outer!, 'id')).toBe('host');
    expect(attr(inner!, 'id')).toBeUndefined();
  });

  it('renders sequence, class and mind map blocks through render and renderSync alike', async () => {
    const text = [
      'flowchart TB',
      '  mermaid seq["Talk"] {',
      '    sequenceDiagram',
      '      A->>B: hi',
      '  }',
      '  mermaid cls["Model"] {',
      '    classDiagram',
      '      class User {',
      '        +name: string',
      '      }',
      '  }',
      '  mermaid map {',
      '    mindmap',
      '      root',
      '        leaf',
      '  }',
      '  seq --> cls --> map',
    ].join('\n');
    const viaRender = await createMermaid().render('same', text);
    const m = createMermaid();
    await m.prepare(text);
    const viaSync = m.renderSync(text, { id: 'same' });
    expect(viaSync.svg).toBe(viaRender.svg);
    const kinds = roots(viaRender.svg).map((t) => attr(t, 'class'));
    expect(kinds).toEqual([
      'mermaid mermaid-flowchart',
      'mermaid mermaid-sequence',
      'mermaid mermaid-class',
      'mermaid mermaid-mindmap',
    ]);
    assertInert(viaRender.svg);
  });

  it('sizes the box to the inner diagram plus its 8 px frame and title band', async () => {
    const { svg } = await createMermaid().render('host', LOGIN);
    const inner = roots(svg)[1]!;
    const m =
      /<g class="node embed"[^>]*><rect ([^>]*)\/><rect class="embed-panel" ([^>]*)\/>/.exec(svg)!;
    const box = m[1]!;
    const panel = m[2]!;
    const num = (s: string, n: string) => Number(attr(` ${s}`, n));
    // 8 px host frame on left, right and bottom; title band sits directly above the panel.
    expect(num(box, 'width')).toBe(Number(attr(inner, 'width')) + 16);
    const strip = num(box, 'height') - Number(attr(inner, 'height')) - 8;
    expect(strip).toBeGreaterThan(12);
    expect(strip).toBeLessThan(40);
    expect(num(panel, 'x')).toBeCloseTo(num(box, 'x') + 8, 5);
    expect(num(panel, 'y')).toBeCloseTo(num(box, 'y') + strip, 5);
    expect(num(panel, 'width')).toBe(Number(attr(inner, 'width')));
    expect(num(panel, 'height')).toBe(Number(attr(inner, 'height')));
    expect(attr(inner, 'width')).not.toBe('100%');
  });
});

describe('block isolation', () => {
  const twins = [
    'flowchart LR',
    '  mermaid one {',
    '    sequenceDiagram',
    '      accTitle: Same',
    '      A->>B: hi',
    '  }',
    '  mermaid two {',
    '    sequenceDiagram',
    '      accTitle: Same',
    '      A->>B: hi',
    '  }',
    '  one --> two',
  ].join('\n');

  it('gives two identical blocks different id prefixes', async () => {
    const { svg } = await createMermaid().render('host', twins);
    const ids = [...svg.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]);
    expect(ids).toEqual(['host', 'host-one-title', 'host-two-title']);
  });

  it('never gives two blocks the same ids, whatever their ids', async () => {
    const seq = (id: string, pad = '  ') => [
      `${pad}mermaid ${id} {`,
      `${pad}  sequenceDiagram`,
      `${pad}    accTitle: Same`,
      `${pad}    A->>B: hi`,
      `${pad}}`,
    ];
    const text = [
      'flowchart LR',
      ...seq('a.b'),
      ...seq('a_b'),
      ...seq('a-b'),
      '  mermaid a {',
      '    flowchart LR',
      ...seq('b', '      '),
      '  }',
    ].join('\n');
    const { svg } = await createMermaid().render('host', text);
    const ids = [...svg.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]);
    expect(ids).toHaveLength(5);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('declares each root its own theme aliases, so none leak either way', async () => {
    const { svg } = await createMermaid().render('host', twins);
    const [host, inner] = roots(svg).map((t) => attr(t, 'style') ?? '');
    // The sequence aliases are on the block's root only; the host declares only its own.
    expect(inner).toContain('--_ab:var(--mermaid-actorBkg');
    expect(host).not.toContain('--_ab:');
  });

  it('inherits the host theme, and keeps a theme: auto sheet inside its own root', async () => {
    const dark = await createMermaid().render(
      'host',
      `---\nconfig:\n  theme: classic-dark\n---\n${twins}`
    );
    const light = await createMermaid().render('host', twins);
    expect(roots(dark.svg)[1]).not.toBe(roots(light.svg)[1]);
    const m = createMermaid();
    m.initialize({ theme: 'auto' });
    const { svg } = await m.render('host', twins);
    expect(svg.match(/<style>/g)?.length).toBe(3);
    assertInert(svg, { themeStyle: true });
  });
});

describe('block syntax', () => {
  it('matches braces by line, so inner state composites, class bodies and ER entities parse', async () => {
    const text = [
      'flowchart LR',
      '  mermaid st["States"] {',
      '    stateDiagram-v2',
      '      state Busy {',
      '        [*] --> Working',
      '        state Deep {',
      '          a --> b',
      '        }',
      '      }',
      '  }',
      '  mermaid cls {',
      '    classDiagram',
      '      class Shape {',
      '        +area() float',
      '      }',
      '  }',
      '  mermaid er {',
      '    erDiagram',
      '      %% a comment ending in {',
      '      USER {',
      '        string name "a { quoted"',
      '      }',
      '  }',
      '  st --> cls --> er',
    ].join('\n');
    const { svg } = await createMermaid().render('host', text);
    expect(roots(svg).map((t) => attr(t, 'class')?.split(' ')[1])).toEqual([
      'mermaid-flowchart',
      'mermaid-state',
      'mermaid-class',
      'mermaid-er',
    ]);
    expect(svg).toContain('Deep');
    expect(svg).toContain('area()');
  });

  it('keeps `mermaid`, `mermaid["T"]` and `mermaid --> B` ordinary nodes', async () => {
    for (const line of ['mermaid', 'mermaid["T"]', 'mermaid --> B', 'A --> mermaid']) {
      const { svg } = await createMermaid().render('host', `flowchart LR\n  ${line}\n`);
      expect(roots(svg), line).toHaveLength(1);
      expect(svg).toContain('data-id="mermaid"');
    }
  });

  it('rejects a block whose body does not start with a diagram type, at its line', async () => {
    const text = ['flowchart LR', '  mermaid x {', '', '    A --> B', '  }'].join('\n');
    const e = await rejection(createMermaid().render('host', text));
    expect(e.code).toBe('SYNTAX');
    expect(e.line).toBe(4);
    expect(e.column).toBe(5);
    expect(e.message).toContain('must start with a diagram type');
    expect((await rejection(createMermaid().parse(text))).line).toBe(4);
  });

  it('reports a syntax error inside a block at its line in the whole text', async () => {
    const text = [
      'flowchart LR',
      '  mermaid x {',
      '    sequenceDiagram',
      '      A->>: oops',
      '  }',
    ].join('\n');
    const e = await rejection(createMermaid().render('host', text));
    expect(e.line).toBe(4);
  });

  it('places errors in an indented body at the author’s line and column (D633)', async () => {
    // The body loses its common indentation before it is parsed; positions map back per line.
    const one = [
      'flowchart LR',
      '  mermaid x {',
      '    sequenceDiagram',
      '      A->>B: hi',
      '      A->>: oops',
      '  }',
    ].join('\n');
    const two = [
      'flowchart LR',
      '  mermaid x {',
      '    flowchart TD',
      '      mermaid y {',
      '        sequenceDiagram',
      '          A->>B: hi',
      '          A->>: oops',
      '      }',
      '  }',
    ].join('\n');
    for (const [text, line, column] of [
      [one, 5, 11],
      [two, 7, 15],
    ] as const) {
      for (const e of [
        await rejection(createMermaid().render('host', text)),
        await rejection(createMermaid().parse(text)),
      ]) {
        expect([e.line, e.column]).toEqual([line, column]);
        expect(e.diagnostics[0]?.range.start).toBe(
          text.split('\n', line - 1).join('\n').length + column
        );
      }
    }
  });

  it('reports an unclosed block at its opening line', async () => {
    const text = ['flowchart LR', '  mermaid x {', '    sequenceDiagram', '      A->>B: hi'].join(
      '\n'
    );
    const e = await rejection(createMermaid().render('host', text));
    expect(e.line).toBe(2);
    expect(e.message).toContain('Unclosed block');
  });
});

describe('parse() and the warnings of a block', () => {
  const dup = (id: string, pad: string) => [
    `${pad}mermaid ${id} {`,
    `${pad}  pie`,
    `${pad}    "x": 1`,
    `${pad}    "x": 2`,
    `${pad}}`,
  ];
  const codes = (ws: readonly { code: string; range?: unknown }[]) =>
    ws.map((w) => [w.code, w.range]);

  it('returns the parse warnings of a block, placed in the whole text, as render does', async () => {
    const text = ['flowchart LR', ...dup('a', '  ')].join('\n');
    const parsed = await createMermaid().parse(text);
    const at = text.lastIndexOf('"x": 2');
    expect(codes(parsed.warnings)).toEqual([['PIE_DUPLICATE_SLICE', { start: at, end: at + 6 }]]);
    const drawn = await createMermaid().render('host', text);
    expect(codes(parsed.warnings)).toEqual(codes(drawn.warnings));
  });

  it("returns the warnings of a block inside a block, after its host's own", async () => {
    const text = [
      'flowchart LR',
      ...dup('a', '  '),
      '  mermaid b {',
      '    flowchart TD',
      ...dup('c', '      '),
      '  }',
    ].join('\n');
    const m = createMermaid();
    const parsed = await m.parse(text);
    expect(parsed.warnings.map((w) => w.code)).toEqual([
      'PIE_DUPLICATE_SLICE',
      'PIE_DUPLICATE_SLICE',
    ]);
    expect(codes(parsed.warnings)).toEqual(codes((await m.render('host', text)).warnings));
    // A second parse of the same text reads the cached analyses and still has them.
    expect(codes((await m.parse(text)).warnings)).toEqual(codes(parsed.warnings));
  });
});

describe('parse() and the warnings of a block, by type and position', () => {
  const block = (id: string, ...body: string[]) => [
    `  mermaid ${id} {`,
    ...body.map((l) => `    ${l}`),
    '  }',
  ];
  const PIE = ['pie', '  "x": 1', '  "x": 2'];
  const GIT = ['gitGraph', '  commit id: "a"', '  commit id: "a"'];
  const cases: [name: string, lines: string[], want: [code: string, quoted: string][]][] = [
    ['a pie', block('a', ...PIE), [['PIE_DUPLICATE_SLICE', '"x": 2']]],
    ['a gitGraph', block('a', ...GIT), [['GIT_DUPLICATE_ID', '"a"']]],
    ['a yaml diagram', block('a', 'yaml', 'k: 1', 'k: 2'), [['JSON_DUPLICATE_KEY', 'k']]],
    [
      'a flowchart',
      block('a', 'flowchart TD', '  A --> B', '  style Z fill:#f00'),
      [['STYLE_UNKNOWN_NODE', 'Z']],
    ],
    [
      'two blocks, in source order',
      [...block('a', ...PIE), ...block('b', ...GIT)],
      [
        ['PIE_DUPLICATE_SLICE', '"x": 2'],
        ['GIT_DUPLICATE_ID', '"a"'],
      ],
    ],
    [
      "the host's own warning first, then the block's",
      ['  A --> B', '  style Z fill:#f00', ...block('a', ...PIE)],
      [
        ['STYLE_UNKNOWN_NODE', 'Z'],
        ['PIE_DUPLICATE_SLICE', '"x": 2'],
      ],
    ],
    [
      "a block's own warning before the warning of a block inside it",
      block('a', 'flowchart TD', '  A --> B', '  style Z fill:#f00', ...block('b', ...PIE)),
      [
        ['STYLE_UNKNOWN_NODE', 'Z'],
        ['PIE_DUPLICATE_SLICE', '"x": 2'],
      ],
    ],
    ['a block with nothing to warn about', block('a', 'pie', '  "x": 1', '  "y": 2'), []],
  ];

  it.each(cases)('%s', async (_name, lines, want) => {
    const text = ['flowchart LR', ...lines].join('\n');
    const quoted = (ws: readonly { code: string; range?: { start: number; end: number } }[]) =>
      ws.map((w) => [w.code, w.range && text.slice(w.range.start, w.range.end)]);
    const parsed = await createMermaid().parse(text);
    expect(quoted(parsed.warnings)).toEqual(want);
    expect(parsed.warnings).toEqual((await createMermaid().render('host', text)).warnings);
  });
});

describe('a block as a node of the host', () => {
  /** The node `<g>` of `id`: its translate and its first rect. */
  function nodeBox(svg: string, id: string) {
    const m = new RegExp(
      `<g class="node[^"]*" data-id="${id}"[^>]*transform="translate\\(([-\\d.]+),([-\\d.]+)\\)"[^>]*><rect x="([-\\d.]+)" y="[-\\d.]+" width="([\\d.]+)"`
    ).exec(svg);
    if (!m) throw new Error(`no node ${id}`);
    const cx = Number(m[1]);
    return { left: cx + Number(m[3]), right: cx + Number(m[3]) + Number(m[4]) };
  }

  /** Where the arrowhead of the edge `id` points. */
  function tip(svg: string, id: string): number {
    const m = new RegExp(`data-id="${id}"[^>]*>.*?<path class="marker" d="M([\\d.]+),`).exec(svg);
    if (!m) throw new Error(`no edge ${id}`);
    return Number(m[1]);
  }

  it('routes edges to and from the box border, as for any node', async () => {
    const { svg } = await createMermaid().render('host', LOGIN);
    const login = nodeBox(svg, 'login');
    const b = nodeBox(svg, 'B');
    // An arrowhead stops the same distance short of the box as of a plain node.
    const gapIn = login.left - tip(svg, 'L_A_login_0');
    const gapOut = b.left - tip(svg, 'L_login_B_0');
    expect(gapIn).toBeCloseTo(gapOut, 5);
    expect(gapIn).toBeGreaterThanOrEqual(0);
    expect(gapIn).toBeLessThan(10);
  });

  it('sits in a subgraph and takes class, classDef and style', async () => {
    const text = [
      'flowchart TB',
      '  subgraph Backend',
      '    mermaid model["Data model"] {',
      '      erDiagram',
      '        USER ||--o{ ORDER : places',
      '    }',
      '  end',
      '  classDef dashed stroke-dasharray:4',
      '  class model dashed',
      '  style model stroke:#ff0000',
      '  client --> model',
    ].join('\n');
    const { svg } = await createMermaid().render('host', text);
    const cluster = /data-id="Backend"[^>]*><rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/.exec(
      svg
    )!;
    const box = nodeBox(svg, 'model');
    expect(box.left).toBeGreaterThan(Number(cluster[1]));
    expect(box.right).toBeLessThan(Number(cluster[1]) + Number(cluster[2]));
    const g =
      /<g class="node embed dashed" data-id="model"[^>]*role="img" aria-label="Data model"[^>]*><rect [^>]*><rect class="embed-panel" [^>]*>/.exec(
        svg
      );
    expect(g?.[0]).toContain('stroke="#ff0000"');
    expect(g?.[0]).toContain('stroke-dasharray="4"');
    // The frame is filled like the panel in the default theme, under a class and a style that
    // set no fill (D909).
    expect(g?.[0]).toContain('fill="var(--_fef)"');
    expect(g?.[0]).toContain('fill="var(--_ebk)"');
    assertInert(svg);
  });
});

describe('block frame and opaque canvas panel (D903)', () => {
  const sample = [
    'flowchart LR',
    '  Start([Request]) --> auth',
    '  mermaid auth["Auth Handshake"] {',
    '    sequenceDiagram',
    '      Client->>IdP: Credentials',
    '      IdP-->>Client: Signed JWT',
    '  }',
    '  auth --> Dashboard([App])',
  ].join('\n');

  function embedRects(svg: string, id: string) {
    const m = new RegExp(
      `<g class="node embed[^"]*" data-id="${id}"[^>]*><rect ([^>]*)\\/><rect class="embed-panel" ([^>]*)\\/>`
    ).exec(svg);
    if (!m) throw new Error(`no embed rects for ${id}`);
    return { outer: ` ${m[1]!}`, panel: ` ${m[2]!}` };
  }

  it.each([
    ['redux-color', '#ffffff', '12', '4'],
    ['redux-dark', '#333333', '12', '4'],
    ['default', '#ffffff', '12', '4'],
    ['dark', '#13141f', '12', '4'],
    ['classic', '#ffffff', '5', undefined],
    ['classic-dark', '#333333', '5', undefined],
    ['neo', '#ffffff', '3', undefined],
    ['base', '#f4f4f4', '5', undefined],
  ] as const)(
    '%s: paints embedBkg (%s) on an opaque inset panel with concentric corners (%s -> %s)',
    async (theme, bg, outerRx, panelRx) => {
      const m = createMermaid();
      m.initialize({ theme });
      const { svg } = await m.render('host', sample);
      const style = attr(roots(svg)[0]!, 'style') ?? '';
      expect(style).toContain('--_ebk:var(--mermaid-embedBkg,var(--_bg))');
      expect(style).toContain(`--_bg:var(--mermaid-background,${bg})`);
      const { outer, panel } = embedRects(svg, 'auth');
      // The frame is the node's fill; `default` and `dark` fill it like the panel (D909).
      const indigo = theme === 'default' || theme === 'dark';
      expect(attr(outer, 'fill')).toBe(indigo ? 'var(--_fef)' : 'var(--_mb)');
      expect(attr(outer, 'rx')).toBe(outerRx);
      expect(attr(panel, 'fill')).toBe('var(--_ebk)');
      expect(attr(panel, 'stroke')).toBe('none');
      expect(attr(panel, 'rx')).toBe(panelRx);
      // No divider line between title band and panel.
      const beforeInner = /data-id="auth"[^>]*>(.*?)<g class="embedded"/.exec(svg)![1]!;
      expect(beforeInner).not.toContain('<line');
      assertInert(svg);
    }
  );

  it('does not declare embedBkg on a plain flowchart without open blocks', async () => {
    const { svg } = await createMermaid().render('plain', 'flowchart LR\n  A --> B\n');
    expect(attr(roots(svg)[0]!, 'style') ?? '').not.toContain('--_ebk');
  });

  it('insets an untitled block panel 8 px on all four sides', async () => {
    const text = [
      'flowchart LR',
      '  mermaid model {',
      '    classDiagram',
      '      class User',
      '  }',
    ].join('\n');
    const { svg } = await createMermaid().render('host', text);
    const inner = roots(svg)[1]!;
    const { outer, panel } = embedRects(svg, 'model');
    const num = (s: string, n: string) => Number(attr(s, n));
    expect(num(outer, 'width')).toBe(Number(attr(inner, 'width')) + 16);
    expect(num(outer, 'height')).toBe(Number(attr(inner, 'height')) + 16);
    expect(num(panel, 'x')).toBeCloseTo(num(outer, 'x') + 8, 5);
    expect(num(panel, 'y')).toBeCloseTo(num(outer, 'y') + 8, 5);
    expect(num(panel, 'width')).toBe(Number(attr(inner, 'width')));
    expect(num(panel, 'height')).toBe(Number(attr(inner, 'height')));
  });

  it('keeps the panel canvas-coloured when the host has an author style fill, and inks the title', async () => {
    const text = [sample, '  style auth fill:#23254a,stroke:#6366f1,rx:20px'].join('\n');
    const { svg } = await createMermaid().render('host', text);
    const { outer, panel } = embedRects(svg, 'auth');
    expect(attr(outer, 'fill')).toBe('#23254a');
    expect(attr(outer, 'stroke')).toBe('#6366f1');
    expect(attr(outer, 'rx')).toBe('20px');
    expect(attr(panel, 'fill')).toBe('var(--_ebk)');
    expect(attr(panel, 'rx')).toBe('12');
    expect(svg).toMatch(/<text[^>]*fill="#ffffff"[^>]*>Auth Handshake<\/text>/);
  });

  it('omits panel rx when the host sets a non-px CSS length unit such as % or em', async () => {
    for (const unit of ['20%', '2em']) {
      const { svg } = await createMermaid().render('host', `${sample}\n  style auth rx:${unit}`);
      const { outer, panel } = embedRects(svg, 'auth');
      expect(attr(outer, 'rx'), unit).toBe(unit);
      expect(attr(panel, 'rx'), unit).toBeUndefined();
    }
  });

  it('uses the same embedBkg canvas fill at every nesting level', async () => {
    const text = [
      'flowchart LR',
      '  mermaid outer["Outer"] {',
      '    flowchart LR',
      '      mermaid inner["Inner"] {',
      '        sequenceDiagram',
      '          A->>B: hi',
      '      }',
      '  }',
    ].join('\n');
    const m = createMermaid();
    m.initialize({ theme: 'classic-dark' });
    const { svg } = await m.render('host', text);
    for (const id of ['outer', 'inner']) {
      expect(attr(embedRects(svg, id).panel, 'fill')).toBe('var(--_ebk)');
    }
    const [r0, r1] = roots(svg).map((r) => attr(r, 'style') ?? '');
    expect(r0).toContain('--_bg:var(--mermaid-background,#333333)');
    expect(r1).toContain('--_bg:var(--mermaid-background,#333333)');
  });

  it('lets authors override embedBkg independently of background', async () => {
    const m = createMermaid();
    m.initialize({ theme: 'classic', themeVariables: { embedBkg: '#f8fafc' } });
    const { svg } = await m.render('host', sample);
    const style = attr(roots(svg)[0]!, 'style') ?? '';
    expect(style).toContain('--_ebk:var(--mermaid-embedBkg,#f8fafc)');
    expect(style).not.toContain('--_bg:');
  });

  it('declares embedBkg for both light and dark under theme: auto', async () => {
    const m = createMermaid();
    m.initialize({ theme: 'auto' });
    const { svg } = await m.render('host', sample);
    expect(svg).toContain('--_ebk:var(--mermaid-embedBkg,var(--_bg))');
    assertInert(svg, { themeStyle: true });
  });
});

describe('links and tooltips inside a block (#669)', () => {
  /** A host whose block holds a flowchart with `click` lines for its node `X`. */
  const linked = (...clicks: string[]) =>
    [
      'flowchart LR',
      '  A --> blk',
      '  mermaid blk["Inner"] {',
      '    flowchart LR',
      '      X --> Y',
      ...clicks.map((c) => `      ${c}`),
      '  }',
    ].join('\n');

  /** The markup of the nested root (the block's own `<svg>`). */
  function nested(svg: string): string {
    const start = svg.indexOf('<svg', 1);
    const end = svg.indexOf('</svg>', start);
    return svg.slice(start, end);
  }

  it('draws a link and a tooltip on a node inside the block, as a stand-alone diagram does', async () => {
    const text = linked('click X href "https://example.com/docs" "Read the docs" _blank');
    const { svg } = await createMermaid().render('host', text);
    const inner = nested(svg);
    expect(inner).toMatch(/<a [^>]*href="https:\/\/example\.com\/docs"[^>]*target="_blank"/);
    expect(inner).toMatch(/<g class="node[^"]*" data-id="X"[^>]*><title>Read the docs<\/title>/);
    assertInert(svg);
  });

  it("drops a block's javascript: link under the host's strict security level", async () => {
    const text = linked('click X href "javascript:alert(1)" "tip"');
    const m = createMermaid();
    m.initialize({ securityLevel: 'strict' });
    const { svg } = await m.render('host', text);
    expect(svg).not.toContain('javascript:');
    expect(nested(svg)).toContain('<title>tip</title>');
  });

  it("does not let the block's front matter loosen the host's security level", async () => {
    const text = [
      'flowchart LR',
      '  mermaid blk {',
      '    ---',
      '    config:',
      '      securityLevel: loose',
      '    ---',
      '    flowchart LR',
      '      X --> Y',
      '      click X href "javascript:alert(1)"',
      '  }',
    ].join('\n');
    const { svg, warnings } = await createMermaid().render('host', text);
    expect(svg).not.toContain('javascript:');
    // A block drops secure keys itself (#666): one EMBED_CONFIG_IGNORED naming the key.
    const ignored = warnings.find((w) => w.code === 'EMBED_CONFIG_IGNORED');
    expect(ignored?.message).toContain('`securityLevel`');
  });
});

describe('a block with no content', () => {
  // An empty diagram draws a root `<svg>` with no children, written as one self-closing tag.
  it.each(['gantt', 'treemap', 'packet', 'usecase', 'eventmodeling', 'railroad-beta'])(
    'draws an empty %s block as a nested <svg>',
    async (type) => {
      const text = [
        'flowchart LR',
        '  A --> blk',
        '  mermaid blk["Empty"] {',
        `    ${type}`,
        '  }',
      ];
      const { svg } = await createMermaid().render('host', text.join('\n'));
      expect(roots(svg)).toHaveLength(2);
      assertInert(svg);
    }
  );
});

describe('the flowchart block fixtures (e2e/diagrams/flowchart/baseline/embedded)', () => {
  const dir = new URL('../../../e2e/diagrams/flowchart/baseline/embedded/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.mmd'));

  it('has fixtures', () => expect(files.length).toBeGreaterThanOrEqual(5));

  it.each(files)('%s renders every open block as a nested <svg>', async (file) => {
    const text = readFileSync(new URL(file, dir), 'utf8');
    const opened = text.match(/^\s*mermaid \S+.*\{\s*$/gm)?.length ?? 0;
    // A folded block (#670) draws no inner diagram.
    const blocks = opened - (text.match(/@\{ view: collapsed \}/g)?.length ?? 0);
    const { svg } = await createMermaid().render('fixture', text);
    expect(opened).toBeGreaterThan(0);
    expect(roots(svg)).toHaveLength(1 + blocks);
    assertInert(svg);
  });
});
