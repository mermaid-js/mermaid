import type { DiagramPlugin } from '@mermaid-js/core';
import { describe, expect, it } from 'vitest';
import { pxProfile } from '@mermaid-js/core/layout';
import { tableMeasurer } from '@mermaid-js/core/text';
import { createTheme, loadTheme, type Theme } from '@mermaid-js/core/theme';
import type { ResolvedConfig } from '@mermaid-js/core/config';
import { parseClass } from '../testing.ts';
import { layoutClass, type ClassLayout, type ClassLayoutContext } from './index.ts';
import { MARKER_ROOM } from './prepare.ts';
import { CLASS_CURVE } from './curve.ts';
import type { RelationType } from '../parser/model.ts';
import { classDiagram as diagramPlugin } from '../plugin.ts';

/** The diagram's own theme table (D331), passed to `createTheme` as the pipeline does. */
const { theme: diagramTheme }: Pick<DiagramPlugin, 'id' | 'theme'> = diagramPlugin;

let theme: Theme | undefined;

/** Lays `src` out with the table measurer (16 px Arimo: line height 18.4). */
async function lay(
  src: string,
  config: Record<string, unknown> = {},
  warn?: ClassLayoutContext['warn']
): Promise<ClassLayout> {
  theme ??= createTheme(await loadTheme('classic'), { diagram: diagramTheme });
  const parse = parseClass(src);
  expect(parse.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  const ctx: ClassLayoutContext = {
    config: config as ResolvedConfig,
    measurer: tableMeasurer,
    theme,
    ...(warn ? { warn } : {}),
  };
  return layoutClass(parse.model, ctx);
}

const LINE = 18.4;

describe('class boxes', () => {
  it('stacks the name row, a divider, the attributes and a divider, then the methods', async () => {
    const out = await lay(`classDiagram
class Animal {
  +int age
  +isMammal() bool
}`);
    const box = out.class!.boxes[0]!;
    // 12 px padding (v12's class box) above and below each part.
    expect(box.height).toBeCloseTo(3 * (12 + LINE + 12));
    expect(box.dividers.map((d) => +d.toFixed(3))).toEqual([42.4, 84.8]);
    expect(box.compartments.map((c) => [c.kind, c.rows.length])).toEqual([
      ['attributes', 1],
      ['methods', 1],
    ]);
    expect(box.compartments[1]!.rows[0]!.text).toBe('+isMammal() : bool');
    expect(out.nodes.get(box.layoutId)!.height).toBeCloseTo(box.height);
  });

  it('sizes compartments as v12: 1.5 P each with no members, 2 P when only one is empty', async () => {
    const out = await lay(`classDiagram
class A
class B {
  +int x
}
class C {
  +run()
}`);
    const [a, b, c] = out.class!.boxes;
    const parts = (box: typeof a) => box!.compartments.map((k) => [k.rows.length, k.height]);
    // No members: label + 5 P (header P + label + P, then 1.5 P twice).
    expect(a!.height).toBeCloseTo(LINE + 5 * 12);
    expect(parts(a)).toEqual([
      [0, 18],
      [0, 18],
    ]);
    // Attributes only: the empty methods compartment is 2 P.
    expect(b!.height).toBeCloseTo(2 * LINE + 6 * 12);
    expect(parts(b)[1]).toEqual([0, 24]);
    // Methods only: the empty attributes compartment is 2 P, and methods start P down (D822).
    expect(c!.height).toBeCloseTo(2 * LINE + 6 * 12);
    expect(parts(c)[0]).toEqual([0, 24]);
    const methods = c!.compartments[1]!;
    expect(methods.rows[0]!.y - methods.top).toBeCloseTo(12);
    expect(methods.height).toBeCloseTo(12 + LINE + 12);
  });

  it('pads every non-empty compartment symmetrically with P above and below (D822, #1321)', async () => {
    const out = await lay(`classDiagram
    namespace Platform {
        namespace Auth {
            class UserService {
                +login()
                +logout()
            }
        }
        namespace Data {
            class Repository {
                +find()
                +save()
            }
        }
        class Gateway {
            +route()
        }
    }
    Gateway --> UserService : delegates
    Gateway --> Repository : delegates`);
    expect(out.class!.boxes.map((b) => b.id)).toEqual(['UserService', 'Repository', 'Gateway']);
    for (const box of out.class!.boxes) {
      const [attrs, methods] = box.compartments;
      expect(attrs!.rows).toHaveLength(0);
      expect(attrs!.height).toBeCloseTo(24);
      const first = methods!.rows[0]!;
      const last = methods!.rows.at(-1)!;
      const topGap = first.y - methods!.top;
      const bottomGap = methods!.top + methods!.height - (last.y + last.label.height);
      expect(topGap, box.id).toBeCloseTo(12);
      expect(bottomGap, box.id).toBeCloseTo(12);
    }
  });

  it('drops every empty compartment when hideEmptyMembersBox is enabled (#6192)', async () => {
    const src = `classDiagram
class Both {
  +a
  +foo()
}
class AttrsOnly {
  +a
}
class MethodsOnly {
  +foo()
}
class Empty`;
    const hidden = (await lay(src, { class: { hideEmptyMembersBox: true } })).class!.boxes;
    const shown = (await lay(src, { class: { hideEmptyMembersBox: false } })).class!.boxes;
    const [both, attrsOnly, methodsOnly, empty] = hidden;
    const [bothShown, attrsShown, methodsShown, emptyShown] = shown;

    const header = 12 + LINE + 12;
    const oneRow = 12 + LINE + 12;

    // Both sections present: two compartments, two dividers, unchanged height.
    expect(both!.compartments.map((c) => [c.kind, c.rows.length])).toEqual([
      ['attributes', 1],
      ['methods', 1],
    ]);
    expect(both!.dividers).toHaveLength(2);
    expect(both!.height).toBeCloseTo(bothShown!.height);

    // Attributes only: empty methods compartment and second divider are omitted.
    expect(attrsOnly!.compartments.map((c) => [c.kind, c.rows.length])).toEqual([
      ['attributes', 1],
    ]);
    expect(attrsOnly!.dividers).toHaveLength(1);
    expect(attrsOnly!.dividers[0]).toBeCloseTo(header);
    expect(attrsOnly!.height).toBeCloseTo(header + oneRow);
    expect(attrsOnly!.height).toBeLessThan(attrsShown!.height);

    // Methods only: empty attributes compartment is omitted and methods sit directly under header.
    expect(methodsOnly!.compartments.map((c) => [c.kind, c.rows.length])).toEqual([['methods', 1]]);
    expect(methodsOnly!.dividers).toHaveLength(1);
    expect(methodsOnly!.dividers[0]).toBeCloseTo(header);
    expect(methodsOnly!.compartments[0]!.top).toBeCloseTo(header);
    expect(methodsOnly!.compartments[0]!.rows[0]!.y).toBeCloseTo(header + 12);
    expect(methodsOnly!.height).toBeCloseTo(header + oneRow);
    expect(methodsOnly!.height).toBeLessThan(methodsShown!.height);

    // Neither attributes nor methods: no compartments or dividers.
    expect(empty!.compartments).toEqual([]);
    expect(empty!.dividers).toEqual([]);
    expect(empty!.height).toBeCloseTo(header);
    expect(empty!.height).toBeLessThan(emptyShown!.height);

    // Default (hideEmptyMembersBox: false) keeps both compartments and both dividers on all four.
    for (const box of shown) {
      expect(box.compartments).toHaveLength(2);
      expect(box.dividers).toHaveLength(2);
    }
  });

  it('reads member and name text as markdown with markdownAlwaysOn', async () => {
    const box = (
      await lay(
        'classDiagram\nclass A {\n__boldmethod__()\n_italicmethod_()\n+a<br>b\n+List~T~ items\n}',
        { markdownAlwaysOn: true }
      )
    ).class!.boxes[0]!;
    const [attrs, methods] = box.compartments;
    const runs = (r: { label: { lines: { text: string; style: number }[][] } }) =>
      r.label.lines.map((l) => l.map((x) => [x.text, x.style]));
    expect(runs(methods!.rows[0]!)).toEqual([
      [
        ['boldmethod', 1],
        ['()', 0],
      ],
    ]);
    expect(runs(methods!.rows[1]!)).toEqual([
      [
        ['italicmethod', 2],
        ['()', 0],
      ],
    ]);
    expect(runs(attrs!.rows[0]!)).toEqual([[['+a', 0]], [['b', 0]]]);
    expect(attrs!.rows[1]!.y - attrs!.rows[0]!.y).toBeCloseTo(2 * LINE + 3);
    // A generic is text, not a tag.
    expect(runs(attrs!.rows[1]!)).toEqual([[['+List<T> items', 0]]]);
  });

  it('keeps a line for a blank name', async () => {
    const box = (await lay('classDiagram\nclass A[" "]')).class!.boxes[0]!;
    expect(box.dividers[0]).toBeCloseTo(12 + LINE + 12);
  });

  it('puts the first annotation above the name, and the generic type after it', async () => {
    const box = (
      await lay('classDiagram\nclass Shape~T~ {\n<<interface>>\n<<other>>\n+draw()*\n+count$\n}')
    ).class!.boxes[0]!;
    expect(box.annotation?.text).toBe('«interface»');
    expect(box.name.text).toBe('Shape&lt;T&gt;');
    expect(
      box.name.label.lines
        .flat()
        .map((r) => r.text)
        .join('')
    ).toBe('Shape<T>');
    expect(box.name.y).toBeCloseTo(12 + LINE);
    expect(box.dividers[0]).toBeCloseTo(12 + 2 * LINE + 12);
    const [attr, meth] = box.compartments;
    expect(attr!.rows[0]!.text).toBe('+count');
    expect(attr!.rows[0]!.style).toBe(32); // underline
    expect(meth!.rows[0]!.style).toBe(2); // italic
    expect(attr!.rows[0]!.x).toBe(12);
    expect(box.name.x).toBeCloseTo(box.width / 2);
  });

  it('spaces member rows 3 px apart and honours class.padding', async () => {
    const box = (await lay('classDiagram\nclass A {\n+a\n+b\n}', { class: { padding: 5 } })).class!
      .boxes[0]!;
    const rows = box.compartments[0]!.rows;
    expect(rows[1]!.y - rows[0]!.y).toBeCloseTo(LINE + 3);
    expect(box.compartments[0]!.height).toBeCloseTo(5 + 2 * LINE + 3 + 5);
    expect(box.width).toBeCloseTo(
      Math.max(box.name.label.width, ...rows.map((r) => r.label.width)) + 10
    );
  });
});

describe('generic types named like HTML tags (#756, D619)', () => {
  /** What a row draws, and the style bits of each run. */
  const shown = (r: { label: { lines: { text: string; style: number }[][] } }) => ({
    text: r.label.lines.map((l) => l.map((x) => x.text).join('')).join('\n'),
    styles: [...new Set(r.label.lines.flat().map((x) => x.style))],
  });
  const boxOf = async (src: string, id: string) => {
    const out = await lay(src);
    const box = out.class!.boxes.find((b) => b.id === id);
    expect(box).toBeDefined();
    return box!;
  };

  it.each([
    ['classDiagram\nclass B~U~', 'B', 'B<U>'],
    ['classDiagram\nA --> B~U~', 'B', 'B<U>'],
    // Read as bold and italic before the fix, with no warning.
    ['classDiagram\nclass B~B~', 'B', 'B<B>'],
    ['classDiagram\nclass C~I~', 'C', 'C<I>'],
    ['classDiagram\nclass List~Data~', 'List', 'List<Data>'],
    ['classDiagram\nclass Foo~List~T~~', 'Foo', 'Foo<List<T>>'],
    ['classDiagram\nclass People~List~List~Person~~~', 'People', 'People<List<List<Person>>>'],
    [
      'classDiagram\nclass C1~List~T~~["Class 1 with text label"]',
      'C1',
      'Class 1 with text label<List<T>>',
    ],
  ])('draws the title of %j as written', async (src, id, text) => {
    const box = await boxOf(src, id);
    expect(shown(box.name)).toEqual({ text, styles: [1] });
  });

  it('draws a member generic as written, and still reads a tag typed in a member', async () => {
    const box = await boxOf(
      'classDiagram\nclass A {\n+List~Data~ items\n+get(Map~K, Option~ m) Box~B~\n+a<br>b\n+<b>x</b>\n}',
      'A'
    );
    const [attrs, methods] = box.compartments;
    expect(attrs!.rows.map((r) => shown(r))).toEqual([
      { text: '+List<Data> items', styles: [0] },
      { text: '+a\nb', styles: [0] },
      { text: '+x', styles: [0, 1] },
    ]);
    expect(shown(methods!.rows[0]!)).toEqual({
      text: '+get(Map<K, Option> m) : Box<B>',
      styles: [0],
    });
  });

  it('lists the title and members as they are measured (DiagramPlugin.labels)', () => {
    const model = parseClass('classDiagram\nclass B~U~ {\n+List~Data~ items\n+a<br>b\n}').model;
    expect(diagramPlugin.labels(model)).toEqual([
      'B&lt;U&gt;',
      '+List&lt;Data&gt; items',
      '+a<br>b',
    ]);
  });
});

describe('class graph', () => {
  it('nests namespaces as groups, or flattens them when hierarchicalNamespaces is off', async () => {
    const src = 'classDiagram\nnamespace A.B {\nclass C\n}\nnamespace D {\nclass E\n}';
    const nested = await lay(src);
    expect(nested.class!.graph.groups.map((g) => [g.id, g.parent])).toEqual([
      ['s:A', undefined],
      ['s:D', undefined],
      ['s:A.B', 's:A'],
    ]);
    expect(nested.class!.groups.map((g) => g.label.lines.flat()[0]!.text)).toEqual(['A', 'D', 'B']);
    const node = nested.class!.graph.nodes.find((n) => n.id === 'c:C')!;
    expect(node.parent).toBe('s:A.B');
    const flat = await lay(src, { class: { hierarchicalNamespaces: false } });
    expect(flat.class!.graph.groups.map((g) => [g.id, g.parent])).toEqual([
      ['s:A.B', undefined],
      ['s:D', undefined],
    ]);
    expect(flat.class!.groups[0]!.label.lines.flat()[0]!.text).toBe('A.B');
    for (const out of [nested, flat]) {
      const g = out.groups.get('s:A.B')!;
      const c = out.nodes.get('c:C')!;
      expect(c.x - c.width / 2).toBeGreaterThanOrEqual(g.x - g.width / 2);
      expect(c.y + c.height / 2).toBeLessThanOrEqual(g.y + g.height / 2);
    }
  });

  it('gives relationships their kind, markers, line, label and multiplicities', async () => {
    const out = await lay(`classDiagram
A "1" *-- "many" B : has
B ..|> C
D ()-- A
note for A "a note"
note "floating"`);
    const edges = out.class!.edges;
    expect(
      edges.map((e) => [e.kind, e.source, e.target, e.line, e.startMarker, e.endMarker])
    ).toEqual([
      ['note', 't:note0', 'c:A', 'dashed', 'none', 'none'],
      ['relation', 'c:A', 'c:B', 'solid', 'composition', 'none'],
      ['relation', 'c:B', 'c:C', 'dashed', 'none', 'extension'],
      ['lollipop', 'i:interface0', 'c:A', 'solid', 'lollipop', 'none'],
    ]);
    const has = edges[1]!;
    const placed = out.edges.get(has.layoutId)!;
    expect(placed.label && placed.startLabel && placed.endLabel).toBeTruthy();
    const ge = out.class!.graph.edges[1]!;
    expect(ge.startLabel).toEqual({ width: has.startLabel!.width, height: has.startLabel!.height });
    expect(ge.endLabel).toEqual({ width: has.endLabel!.width, height: has.endLabel!.height });
    expect(out.class!.notes.map((n) => n.id)).toEqual(['note0', 'note1']);
    expect(out.nodes.has('t:note1')).toBe(true);
    expect(out.nodes.get('i:interface0')).toBeDefined();
  });

  it('joins a lollipop to its interface, even beside a class named like it', async () => {
    const out = await lay('classDiagram\nclass interface0\nfoo ()-- B');
    const edges = out.class!.edges.map((e) => [e.kind, e.source, e.target]);
    expect(edges).toEqual([['lollipop', 'i:interface0', 'c:B']]);
    expect(out.class!.interfaces[0]!.label.lines.flat()[0]!.text).toBe('foo');
  });

  it('pads namespaces with class.padding, 16 by default', async () => {
    const src = 'classDiagram\nnamespace N {\nclass A\n}';
    expect((await lay(src)).class!.graph.groups[0]!.padding).toEqual({
      top: 16,
      right: 16,
      bottom: 16,
      left: 16,
    });
    const padded = (await lay(src, { class: { padding: 5 } })).class!.graph.groups[0]!;
    expect(padded.padding).toEqual({ top: 5, right: 5, bottom: 5, left: 5 });
  });

  it('names the default curve, rounded right angles (D733)', () => {
    expect(CLASS_CURVE).toBe('rounded');
  });

  it('routes and draws edges with class.curve, rounded right angles by default', async () => {
    const src = 'classDiagram\nA --> B';
    const plain = (await lay(src)).class!;
    expect([plain.curve, plain.graph.routing]).toEqual([CLASS_CURVE, 'stepped']);
    const linear = (await lay(src, { class: { curve: 'linear' } })).class!;
    expect([linear.curve, linear.graph.routing]).toEqual(['linear', 'straight']);
    const basis = (await lay(src, { class: { curve: 'basis' } })).class!;
    expect([basis.curve, basis.graph.routing]).toEqual(['curved', 'curved']);
    const step = (await lay(src, { class: { curve: 'stepAfter' } })).class!;
    expect([step.curve, step.graph.routing]).toEqual(['stepAfter', 'stepped']);
  });

  it('draws class.curve over the top-level curve, and that over the default (D733)', async () => {
    const src = 'classDiagram\nA --> B';
    const both = (await lay(src, { curve: 'basis', class: { curve: 'linear' } })).class!;
    expect([both.curve, both.graph.routing]).toEqual(['linear', 'straight']);
    const global = (await lay(src, { curve: 'linear' })).class!;
    expect([global.curve, global.graph.routing]).toEqual(['linear', 'straight']);
  });

  it('is not changed by flowchart.curve (D733)', async () => {
    const src = 'classDiagram\nA --> B';
    const plain = (await lay(src)).class!;
    const flowchart = (await lay(src, { flowchart: { curve: 'linear' } })).class!;
    expect([flowchart.curve, flowchart.graph.routing]).toEqual([plain.curve, plain.graph.routing]);
    expect(flowchart.edges).toEqual(plain.edges);
  });

  it('draws an unknown curve name as the default and warns CURVE_UNKNOWN once (D681)', async () => {
    const src = 'classDiagram\nA --> B\nB --> C';
    const plain = (await lay(src)).class!;
    for (const config of [{ class: { curve: 'bogus' } }, { curve: 'bogus' }]) {
      const codes: string[] = [];
      const bogus = (await lay(src, config, (w) => codes.push(w.code))).class!;
      expect([bogus.curve, bogus.graph.routing]).toEqual([plain.curve, plain.graph.routing]);
      expect(codes.filter((c) => c === 'CURVE_UNKNOWN')).toHaveLength(1);
    }
  });

  it('keeps an interface in the namespace of its class', async () => {
    const out = await lay('classDiagram\nnamespace N {\nclass A\n}\nI ()-- A');
    expect(out.class!.interfaces[0]!.parent).toBe('s:N');
  });

  // #363: a cardinality stands past its end's marker, and clear of the relation's own label.
  const ALONG = pxProfile.engine.endLabelAlong;
  // Each marker type with the marker at the target end, then at the source end.
  const ARROWS: [RelationType, string, string][] = [
    ['aggregation', '--o', 'o--'],
    ['composition', '--*', '*--'],
    ['extension', '--|>', '<|--'],
    ['dependency', '-->', '<--'],
    ['lollipop', '--()', '()--'],
  ];
  const MARKED = ARROWS.flatMap(([kind, end, start]) =>
    ['TB', 'LR'].flatMap((dir) => [
      [kind, dir, 'end', end],
      [kind, dir, 'start', start],
    ])
  ) as [RelationType, string, string, string][];
  it.each(MARKED)(
    '%s %s: the %s cardinality is past the marker, clear of the label',
    async (kind, dir, at, arrow) => {
      const out = await lay(`classDiagram\ndirection ${dir}\nA "1" ${arrow} "*" B : uses`);
      const ge = out.class!.graph.edges[0]!;
      const placed = out.edges.get(ge.id)!;
      const head = at === 'end';
      const size = (head ? ge.endLabel : ge.startLabel)!;
      const centre = (head ? placed.endLabel : placed.startLabel)!;
      const marker = (head ? ge.endMarker : ge.startMarker)!;
      expect(marker.length).toBe(MARKER_ROOM[kind]);
      const p = head ? placed.points.at(-1)! : placed.points[0]!;
      const axis = dir === 'TB' ? 'y' : 'x';
      const dim = axis === 'y' ? 'height' : 'width';
      // Distance along the flow from the end to the near side of a box, and to its far side.
      const span = (c: { x: number; y: number }, s: { width: number; height: number }) => {
        const d = Math.abs(c[axis] - p[axis]);
        return [d - s[dim] / 2, d + s[dim] / 2] as const;
      };
      const [near, far] = span(centre, size);
      expect.soft(near, 'past the marker').toBeGreaterThanOrEqual(marker.length - 1e-6);
      const [labelNear] = span(placed.label!, ge.label!);
      expect.soft(labelNear - far, 'clear of the label').toBeGreaterThanOrEqual(ALONG - 1e-6);
    }
  );

  it('takes direction, spacing and diagramPadding from the diagram and class config', async () => {
    const out = await lay('classDiagram\ndirection LR\nA --> B', {
      class: { nodeSpacing: 10, rankSpacing: 90, diagramPadding: 30 },
    });
    const g = out.class!.graph;
    expect(g.direction).toBe('LR');
    expect(g.spacing).toMatchObject({ node: 10, rank: 90 });
    expect(g.diagramPadding).toBe(30);
    const a = out.nodes.get('c:A')!;
    const b = out.nodes.get('c:B')!;
    expect(b.x - b.width / 2 - (a.x + a.width / 2)).toBeGreaterThanOrEqual(90);
    expect(a.x - a.width / 2).toBeCloseTo(30);
    const plain = (await lay('classDiagram\nA --> B')).class!.graph;
    expect([plain.direction, plain.spacing.node, plain.spacing.rank, plain.diagramPadding]).toEqual(
      ['TB', 50, 50, 8]
    );
  });
});
