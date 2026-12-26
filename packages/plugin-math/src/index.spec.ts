// The math plugin through the public API (D175, D178, R-API-2): `$$…$$` in a label renders as
// paths once `prepare` has loaded the engine, which it does only for a diagram with math.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertInert } from '@mermaid-js/core/svg';
import {
  createMermaid,
  MermaidError,
  NotLoadedError,
  type ExtensionPlugin,
  type RenderResult,
} from 'mermaid';
import type { Resource } from '@mermaid-js/core';
import type { InlineRequest } from '@mermaid-js/core/text';
import { describe, expect, it, vi } from 'vitest';

const FLOW = 'flowchart LR\n  A["$$x^2$$"] --> B';
const PLAIN = 'flowchart LR\n  A["costs $5 or $10"] --> B';

/** A fresh copy of the plugin module, so each test starts with the engine not loaded. */
async function freshMath(): Promise<ExtensionPlugin> {
  vi.resetModules();
  return (await import('./index.ts')).default;
}

async function api(plugin: ExtensionPlugin) {
  const m = createMermaid();
  m.initialize({ deterministic: true });
  await m.registerPlugins([plugin]);
  await m.preload({ types: ['flowchart'] });
  return m;
}

const codes = (r: { warnings: readonly { code: string }[] }) => r.warnings.map((w) => w.code);

interface Warned {
  code: string;
  message: string;
}

/** What core hands the provider for one render's span; `standIns` as the render's (D655). */
function inlineRequest(warnings: Warned[], standIns: readonly Resource[] = []): InlineRequest {
  return {
    font: { family: 'sans-serif', size: 16, weight: 400 },
    measurer: {
      id: 'x',
      width: () => 10,
      metrics: () => ({ ascent: 12, descent: 4, lineHeight: 19 }),
    },
    metrics: { ascent: 12, descent: 4, lineHeight: 19 },
    ex: 8,
    warn: (w) => void warnings.push(w),
    scratch: {},
    standIns,
  };
}

function thrown(f: () => unknown): unknown {
  try {
    f();
  } catch (e) {
    return e;
  }
  throw new Error('did not throw');
}

describe('@mermaid-js/plugin-math', () => {
  it('renders $$…$$ in a label as paths, with no MATH_NOT_RENDERED', async () => {
    const m = await api(await freshMath());
    const r = await m.render('m', FLOW);
    expect(r.svg).not.toContain('$$');
    expect(r.svg).toMatch(
      /<g transform="translate\([^"]*\)"[^>]*><g role="math" aria-label="x\^2"><path d="/
    );
    expect(codes(r)).toEqual([]);
  });

  it('exposes formulas with role="math" and TeX aria-label for screen readers (#9224, R-A11Y-2, D932)', async () => {
    const m = await api(await freshMath());
    const source = 'flowchart LR\n  A["$$x^2 + y^2 = z^2$$"] --> B["$$\\frac{a}{b}$$"]';
    const r = await m.render('a11y', source);
    expect(codes(r)).toEqual([]);
    expect(r.svg).toContain('<g role="math" aria-label="x^2 + y^2 = z^2">');
    expect(r.svg).toContain('<g role="math" aria-label="\\frac{a}{b}">');
    assertInert(r.svg);
  });

  it('renderSync before the engine has loaded throws NotLoadedError naming math', async () => {
    const m = await api(await freshMath());
    const e = thrown(() => m.renderSync(FLOW));
    expect(e).toBeInstanceOf(NotLoadedError);
    expect((e as NotLoadedError).missing).toEqual([{ kind: 'math', name: 'tex' }]);
    expect((e as NotLoadedError).message).toContain('math "tex"');
  });

  it('with placeholders, draws the TeX as written and warns', async () => {
    const m = await api(await freshMath());
    const r = m.renderSync(FLOW, { placeholders: true });
    expect(r.svg).toContain('$$x^2$$');
    expect(codes(r)).toEqual(['PLACEHOLDER']);
    expect(r.warnings[0]?.message).toContain('math "tex"');
  });

  it('warns when it declines a span because the engine has not loaded', async () => {
    // Label text the parse does not hold (so prepare() did not load the engine) reaches the
    // provider directly: the span is shown as written, but not silently.
    const math = await freshMath();
    const warnings: Warned[] = [];
    expect(math.inline![0]!.box('x^2', inlineRequest(warnings))).toBeUndefined();
    expect(warnings.map((w) => w.code)).toEqual(['MATH_NOT_RENDERED']);
    expect(warnings[0]?.message).toContain('preload({ math: true })');
  });

  it('declines without a warning of its own in a render drawn with placeholders for it', async () => {
    const math = await freshMath();
    const warnings: Warned[] = [];
    const standIns: Resource[] = [{ kind: 'math', name: 'tex' }];
    expect(math.inline![0]!.box('x^2', inlineRequest(warnings, standIns))).toBeUndefined();
    expect(warnings).toEqual([]);
  });

  it('keeps no state from one render to the next (#1027)', async () => {
    // A render with placeholders makes missing() report the engine. A later render without
    // stand-ins (the provider called as core calls it) still warns for the span it declines.
    const math = await freshMath();
    const a = await api(math);
    expect(codes(a.renderSync(FLOW, { placeholders: true }))).toEqual(['PLACEHOLDER']);
    const warnings: Warned[] = [];
    expect(math.inline![0]!.box('x^2', inlineRequest(warnings))).toBeUndefined();
    expect(warnings.map((w) => w.code)).toEqual(['MATH_NOT_RENDERED']);
    // And the first instance's next render still gives only its PLACEHOLDER.
    expect(codes(a.renderSync(FLOW, { placeholders: true }))).toEqual(['PLACEHOLDER']);
  });

  it('does not load the engine for a diagram without a $$…$$ pair', async () => {
    const m = await api(await freshMath());
    const plain = await m.render('m', PLAIN);
    expect(codes(plain)).toEqual([]);
    expect(plain.svg).toContain('costs $5 or $10');
    expect(await m.prepare('flowchart LR\n  A["just $$ once"]')).toBeDefined();
    // Nothing above loaded it, so a diagram with math still needs prepare.
    expect(thrown(() => m.renderSync(FLOW))).toBeInstanceOf(NotLoadedError);
  });

  // Only label texts count (the diagram's `labels`, D178): a tooltip or a URL is drawn as
  // written by no label layout, and a comment is not in the parse.
  it.each([
    ['a %% comment', 'flowchart LR\n  %% $$x$$\n  A --> B', false],
    ['a click tooltip', 'flowchart LR\n  A --> B\n  click A "https://example.com" "$$x$$"', false],
    ['a click URL', 'flowchart LR\n  A --> B\n  click A "https://example.com/$$x$$"', false],
    ['a node label', 'flowchart LR\n  A["$$x$$"] --> B', true],
  ])('with $$…$$ only in %s, prepare loads the engine: %s', async (_, source, loads) => {
    const m = await api(await freshMath());
    await m.prepare(source);
    if (loads) expect(() => m.renderSync(FLOW)).not.toThrow();
    else expect(() => m.renderSync(FLOW)).toThrow(NotLoadedError);
  });

  it('renderSync after prepare equals render()', async () => {
    const m = await api(await freshMath());
    await m.prepare(FLOW);
    expect(m.renderSync(FLOW, { id: 'm' }).svg).toBe((await m.render('m', FLOW)).svg);
  });

  it('preload({ math: true }) loads the engine for renderSync', async () => {
    const m = await api(await freshMath());
    await m.preload({ math: true });
    expect(m.renderSync(FLOW).svg).not.toContain('$$');
  });

  it('draws TeX that does not parse as written, with one MATH_ERROR', async () => {
    const m = await api(await freshMath());
    const bad = 'flowchart LR\n  A["$$\\frac{a}$$"] --> B["$$\\frac{a}$$"]';
    const r = await m.render('m', bad);
    expect(r.svg).toContain('$$\\frac{a}$$');
    expect(codes(r)).toEqual(['MATH_ERROR']);
    expect(r.warnings[0]?.message).toContain('$$\\frac{a}$$ is not valid TeX (Missing argument');
  });

  it('text output shows the TeX as written and never asks for the engine (D179)', async () => {
    const m = await api(await freshMath());
    const r = await m.render('m', FLOW, { format: 'ascii' });
    expect(r.text).toContain('$$x^2$$');
    expect(thrown(() => m.renderSync(FLOW))).toBeInstanceOf(NotLoadedError);
  });

  it('renders \\fcolorbox, \\cancelto and KaTeX commands/environments with zero warnings (#1683, #1684)', async () => {
    const m = await api(await freshMath());
    const diagram = [
      'flowchart LR',
      '  A["$$\\fcolorbox{red}{yellow}{x} + 1$$"]',
      '  B["$$\\cancelto{0}{x} + 1$$"]',
      '  C["$$\\bm{x} \\xRightarrow{f} y$$"]',
      '  D["$$\\emph{note} \\coloneqq 1$$"]',
      '  E["$$\\begin{dcases} a & b \\\\ c & d \\end{dcases}$$"]',
    ].join('\n');
    const r = await m.render('m', diagram);
    expect(codes(r)).toEqual([]);
    expect(r.svg).not.toContain('$$');
    expect(() => assertInert(r.svg, { themeStyle: r.svg.includes('<style>') })).not.toThrow();
  });

  it('keeps written \\\\ verbatim inside $$…$$ across diagram types (D890, #1682)', async () => {
    const m = await api(await freshMath());
    const twoRows = await m.render(
      'a',
      'flowchart LR\n  A["$$\\begin{matrix} a \\\\ b \\end{matrix}$$"]'
    );
    const threeRows = await m.render(
      'b',
      'flowchart LR\n  B["$$\\begin{matrix} a \\\\\\\\ b \\end{matrix}$$"]'
    );
    expect(codes(twoRows)).toEqual([]);
    expect(codes(threeRows)).toEqual([]);
    expect(threeRows.height).toBeGreaterThan(twoRows.height);
  });

  it('refuses stateful TeX commands so one render never mutates a later render (#9233, R-ARCH-6)', async () => {
    const plugin = await freshMath();
    const m1 = await api(plugin);
    const m2 = await api(plugin);

    const probes = [
      {
        name: '\\DeclareMathOperator',
        setter: 'flowchart LR\n  A["$$\\DeclareMathOperator{\\sin}{HACKED} x$$"]',
        probe: 'flowchart LR\n  A["$$\\sin x$$"]',
      },
      {
        name: '\\DeclareMathOperator*',
        setter: 'flowchart LR\n  A["$$\\DeclareMathOperator*{\\cos}{HACKED} x$$"]',
        probe: 'flowchart LR\n  A["$$\\cos x$$"]',
      },
      {
        name: '\\definecolor',
        setter: 'flowchart LR\n  A["$$\\definecolor{red}{rgb}{0,0,1} x$$"]',
        probe: 'flowchart LR\n  A["$${\\color{red}y}$$"]',
      },
      {
        name: '\\newcolumntype',
        setter: 'flowchart LR\n  A["$$\\newcolumntype{c}{r} x$$"]',
        probe: 'flowchart LR\n  A["$$\\begin{array}{c} a \\\\ bbb \\end{array}$$"]',
      },
    ];

    for (const { name, setter, probe } of probes) {
      const before = await m1.render('probe', probe);
      expect(codes(before), name).toEqual([]);

      const mutated = await m1.render('setter', setter);
      expect(codes(mutated), name).toEqual(['MATH_ERROR']);
      expect(mutated.svg, name).toContain('$$');

      expect((await m1.render('probe', probe)).svg, `${name} same instance`).toBe(before.svg);
      expect((await m2.render('probe', probe)).svg, `${name} second instance`).toBe(before.svg);
    }
  });
});

const DIAGRAMS = fileURLToPath(new URL('../../../e2e/diagrams/', import.meta.url));
const corpus = (dir: string) =>
  readdirSync(join(DIAGRAMS, dir), { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.mmd'))
    .sort()
    .map((f) => [`${dir}/${f}`, readFileSync(join(DIAGRAMS, dir, f), 'utf8')] as const);

describe('with the plugin enabled (R-SEC-2, R-ARCH-6)', () => {
  it('passes the allow-list and is deterministic over the math and flowchart corpus', async () => {
    // Every type's math fixtures (D176), besides the katex folder and all flowcharts.
    const math = ['class-diagram', 'state-diagram-v2', 'er-diagram', 'sequence'].flatMap((dir) =>
      corpus(dir).filter(([, source]) => source.includes('$$'))
    );
    expect(math.length).toBeGreaterThanOrEqual(4);
    const plugin = await freshMath();
    const m = await api(plugin);
    const again = await api(plugin);
    // A postRender hook switches the writer to its tree backing, which must agree byte for byte.
    const tree = await api(plugin);
    await tree.registerPlugins([plugin, { id: 'tree', postRender: () => {} }]);
    let drawn = 0;
    for (const [id, source] of [...corpus('katex'), ...corpus('flowchart'), ...math]) {
      let first: RenderResult;
      try {
        first = await m.render('m', source);
      } catch (e) {
        if (e instanceof MermaidError) continue; // fixtures of invalid diagrams
        throw e;
      }
      if (first.svg.includes('<path d=') && source.includes('$$')) drawn++;
      expect(
        () => assertInert(first.svg, { themeStyle: first.svg.includes('<style>') }),
        id
      ).not.toThrow();
      expect((await again.render('m', source)).svg, id).toBe(first.svg);
      expect((await tree.render('m', source)).svg, id).toBe(first.svg);
      expect(codes(first), id).not.toContain('MATH_NOT_RENDERED');
    }
    expect(drawn).toBeGreaterThanOrEqual(8);
  }, 120_000);
});

// One label kind at a time holds the only math, so `prepare` must find it among the type's
// labels (D178) and `renderSync` then draws it (D176).
const ONE_LABEL: readonly [string, string, string][] = [
  ['flowchart', 'node', 'flowchart LR\n  A["$$x$$"] --> B'],
  ['flowchart', 'edge', 'flowchart LR\n  A -- "$$x$$" --> B'],
  ['flowchart', 'subgraph title', 'flowchart LR\n  subgraph S["$$x$$"]\n    A\n  end'],
  ['class', 'class label', 'classDiagram\n  class A["$$x$$"]'],
  ['class', 'member', 'classDiagram\n  class A {\n    +$$x$$ y\n  }'],
  ['class', 'annotation', 'classDiagram\n  class A {\n    <<$$x$$>>\n  }'],
  ['class', 'relation label', 'classDiagram\n  A --> B : $$x$$'],
  ['class', 'multiplicity', 'classDiagram\n  A "$$x$$" --> B'],
  ['class', 'note', 'classDiagram\n  class A\n  note for A "$$x$$"'],
  ['class', 'namespace', 'classDiagram\n  namespace N["$$x$$"] {\n    class A\n  }'],
  ['state', 'description', 'stateDiagram-v2\n  s1 : $$x$$'],
  ['state', 'state name', 'stateDiagram-v2\n  state "$$x$$" as S'],
  ['state', 'transition', 'stateDiagram-v2\n  s1 --> s2 : $$x$$'],
  ['state', 'note', 'stateDiagram-v2\n  s1\n  note right of s1 : $$x$$'],
  ['er', 'entity alias', 'erDiagram\n  A["$$x$$"]'],
  ['er', 'relationship', 'erDiagram\n  A ||--o{ B : "$$x$$"'],
  ['er', 'attribute comment', 'erDiagram\n  A {\n    string name "$$x$$"\n  }'],
  ['sequence', 'participant', 'sequenceDiagram\n  participant A as $$x$$'],
  ['sequence', 'message', 'sequenceDiagram\n  A->>B: $$x$$'],
  ['sequence', 'note', 'sequenceDiagram\n  Note over A: $$x$$'],
  ['sequence', 'fragment', 'sequenceDiagram\n  loop $$x$$\n    A->>B: hi\n  end'],
  [
    'sequence',
    'section',
    'sequenceDiagram\n  alt a\n    A->>B: hi\n  else $$x$$\n    A->>B: ho\n  end',
  ],
  ['sequence', 'box', 'sequenceDiagram\n  box $$x$$\n    participant A\n  end'],
  ['sequence', 'title', 'sequenceDiagram\n  title $$x$$\n  A->>B: hi'],
];

describe('math in every diagram type (D176, D178)', () => {
  it.each(ONE_LABEL)(
    '%s %s: prepare loads the engine and the label draws it',
    async (_, __, source) => {
      const m = createMermaid();
      m.initialize({ deterministic: true });
      await m.registerPlugins([await freshMath()]);
      await m.prepare(source);
      const r = m.renderSync(source);
      expect(codes(r)).toEqual([]);
      expect(r.svg).not.toContain('$$');
      // A box: a translated group (the label's own attributes on it too) holding the glyphs.
      expect(r.svg).toMatch(
        /<g [^>]*transform="translate\([^"]*\)"[^>]*><g role="math" aria-label="x"><path d="/
      );
    }
  );
});
