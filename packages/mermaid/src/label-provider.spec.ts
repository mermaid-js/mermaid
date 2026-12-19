import { describe, expect, it } from 'vitest';
import { assertInert } from '@mermaid-js/core/svg';
import type { InlineBox, LabelRequest } from '@mermaid-js/core/text';
import { createMermaid, MermaidError, type ExtensionPlugin } from './index.ts';

/** What a provider was asked with, and the hook context's fields the spec reads. */
interface Asked {
  readonly raw: string;
  readonly request: LabelRequest;
  readonly diagram: string;
  readonly deterministic: boolean | undefined;
}

/** A box `width` × 40 px drawn as a classed frame, with its baseline 30 px down. */
const frame = (width: number): InlineBox => ({
  width,
  height: 40,
  baseline: 30,
  node: {
    tag: 'g',
    attrs: { class: 'fixture-label' },
    children: [{ tag: 'rect', attrs: { width, height: 40, fill: 'none' } }],
  },
});

/** An extension that boxes every label `accept` takes, and notes what it was asked. */
function boxer(
  id: string,
  asked: Asked[],
  accept: (raw: string) => boolean = () => true,
  width = 300
): ExtensionPlugin {
  return {
    id,
    label: {
      box(raw, request, ctx) {
        asked.push({ raw, request, diagram: ctx.diagram, deterministic: ctx.deterministic });
        return accept(raw) ? frame(width) : undefined;
      },
    },
  };
}

function api(...extensions: ExtensionPlugin[]) {
  const m = createMermaid();
  m.initialize({ deterministic: true });
  return { m, ready: m.registerPlugins(extensions) };
}

const FLOW = 'flowchart LR\n  A["Alpha <b>one</b>"] -->|goes| B("`**Beta**`")';
const frames = (svg: string): number => svg.split('class="fixture-label"').length - 1;

describe('a whole-label provider (D695)', () => {
  it('is asked with the label as written, its wrap width, its markup mode and the context', async () => {
    const asked: Asked[] = [];
    const { m, ready } = api(boxer('whole', asked, () => false));
    await ready;
    await m.render('x', FLOW);
    const alpha = asked.find((a) => a.raw === 'Alpha <b>one</b>');
    expect(alpha).toBeDefined();
    expect(alpha!.request.markup).toBe('plain');
    expect(alpha!.request.maxWidth).toBeGreaterThan(0);
    expect(alpha!.request.font.size).toBeGreaterThan(0);
    expect(alpha!.diagram).toBe('flowchart');
    expect(alpha!.deterministic).toBe(true);
    expect(asked.find((a) => a.raw === '**Beta**')?.request.markup).toBe('markdown');
    expect(asked.some((a) => a.raw === 'goes')).toBe(true);
  });

  it('draws the box instead of the text, and the node grows to hold it', async () => {
    const plain = await api().m.render('x', FLOW);
    const { m, ready } = api(boxer('whole', []));
    await ready;
    const r = await m.render('x', FLOW);
    expect(frames(r.svg)).toBe(3);
    expect(r.svg).not.toContain('Alpha');
    expect(r.svg).not.toContain('Beta');
    expect(r.width).toBeGreaterThan(plain.width);
    assertInert(r.svg);
  });

  it('leaves a label it declines to core: the output is the one without the provider', async () => {
    const plain = await api().m.render('x', FLOW);
    const { m, ready } = api(boxer('whole', [], () => false));
    await ready;
    expect((await m.render('x', FLOW)).svg).toBe(plain.svg);
  });

  it('boxes only the labels it takes', async () => {
    const { m, ready } = api(boxer('whole', [], (raw) => raw === 'goes'));
    await ready;
    const r = await m.render('x', FLOW);
    expect(frames(r.svg)).toBe(1);
    expect(r.svg).toContain('Alpha');
  });

  it('asks in registration order and takes the first box', async () => {
    const first: Asked[] = [];
    const second: Asked[] = [];
    const { m, ready } = api(
      boxer('first', first, (raw) => raw === 'goes', 50),
      boxer('second', second, () => true, 300)
    );
    await ready;
    const r = await m.render('x', FLOW);
    expect(r.svg).toContain('<rect width="50"');
    expect(second.some((a) => a.raw === 'goes')).toBe(false);
    expect(second.some((a) => a.raw === 'Alpha <b>one</b>')).toBe(true);
  });

  it('wins over inline providers, which then see none of the label', async () => {
    let spans = 0;
    const math: ExtensionPlugin = {
      id: 'fixture-math',
      inline: [{ open: '$$', close: '$$', box: () => (spans++, frame(10)) }],
    };
    const { m, ready } = api(math, boxer('whole', []));
    await ready;
    await m.render('x', 'flowchart LR\n  A["From $$x$$"]');
    expect(spans).toBe(0);
  });

  it('is never asked for text output', async () => {
    const asked: Asked[] = [];
    const { m, ready } = api(boxer('whole', asked));
    await ready;
    const r = await m.render('x', FLOW, { format: 'ascii' });
    expect(asked).toEqual([]);
    expect(r.text).toContain('Alpha');
  });

  it('shares the hook state with afterMount', async () => {
    const seen: unknown[] = [];
    const stateful: ExtensionPlugin = {
      id: 'stateful',
      label: {
        box(raw, _request, ctx) {
          ((ctx.state.labels ??= []) as string[]).push(raw);
          return undefined;
        },
      },
      afterMount: (_el, _result, state) => void seen.push(state.labels),
    };
    const { m, ready } = api(stateful);
    await ready;
    const r = await m.render('x', 'flowchart LR\n  A["Alpha"]');
    r.bindFunctions!({} as Element);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toContain('Alpha');
  });

  it('rejects a box off the allow-list and blames the extension', async () => {
    const bad: ExtensionPlugin = {
      id: 'bad-label',
      label: {
        box: () => ({ width: 1, height: 1, baseline: 1, node: { tag: 'foreignObject' } }) as never,
      },
    };
    const { m, ready } = api(bad);
    await ready;
    const e = await m.render('x', FLOW).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(MermaidError);
    expect((e as MermaidError).message).toMatch(/"bad-label" failed in label/);
  });

  it('reports a failing provider as the extension that failed', async () => {
    const broken: ExtensionPlugin = {
      id: 'broken-label',
      label: {
        box: () => {
          throw new Error('boom');
        },
      },
    };
    const { m, ready } = api(broken);
    await ready;
    const e = await m.render('x', FLOW).catch((x: unknown) => x);
    expect((e as MermaidError).message).toBe('Extension "broken-label" failed in label: boom');
  });

  it('needs a box() function', async () => {
    const { ready } = api({ id: 'no-box', label: {} as never });
    await expect(ready).rejects.toThrow(/"no-box": label needs a box\(\) function/);
  });

  it('says whether the render is deterministic', async () => {
    const asked: Asked[] = [];
    const m = createMermaid();
    await m.registerPlugins([boxer('whole', asked, () => false)]);
    await m.render('x', FLOW);
    expect(asked[0]!.deterministic).toBeUndefined();
  });

  it('says what each flowchart label names: a node, an edge or a group (D699)', async () => {
    const asked: Asked[] = [];
    const { m, ready } = api(boxer('whole', asked, () => false));
    await ready;
    await m.render(
      'x',
      'flowchart LR\n  subgraph G["Group"]\n    A["Alpha"]\n  end\n  A -->|goes| B'
    );
    const roleOf = (raw: string) => asked.find((a) => a.raw === raw)?.request.role;
    expect(roleOf('Alpha')).toBe('node');
    expect(roleOf('goes')).toBe('edge');
    expect(roleOf('Group')).toBe('group');
  });

  it("asks for a flowchart node's label to be at least minNodeWidth wide, as v12 did (mermaid-js/mermaid#9229)", async () => {
    const asked: Asked[] = [];
    const { m, ready } = api(boxer('whole', asked, () => false));
    await ready;
    const text = [
      'flowchart LR',
      '  subgraph G["Group"]',
      '    A["Alpha"]',
      '  end',
      '  A -->|goes| C(("Circle"))',
    ].join('\n');
    await m.render('x', text);
    const minOf = (raw: string) => asked.find((a) => a.raw === raw)?.request.minWidth;
    expect(minOf('Alpha')).toBe(120);
    // v12 widened neither a round node, an edge label nor a group title.
    expect(minOf('Circle')).toBeUndefined();
    expect(minOf('goes')).toBeUndefined();
    expect(minOf('Group')).toBeUndefined();

    asked.length = 0;
    await m.render(
      'y',
      '---\nconfig:\n  flowchart:\n    minNodeWidth: 200\n---\nflowchart LR\n  A["Alpha"]'
    );
    expect(minOf('Alpha')).toBe(200);
  });

  it("asks for a state's label to be at least minNodeWidth wide, as v12 did (mermaid-js/mermaid#9229)", async () => {
    const asked: Asked[] = [];
    const { m, ready } = api(boxer('whole', asked, () => false));
    await ready;
    await m.render('x', 'stateDiagram-v2\n  state Comp {\n    s1 --> s2 : go\n  }');
    const minOf = (raw: string) => asked.find((a) => a.raw === raw)?.request.minWidth;
    expect(minOf('s1')).toBe(120);
    // v12 widened neither a transition's label nor a composite's title.
    expect(minOf('go')).toBeUndefined();
    expect(minOf('Comp')).toBeUndefined();
  });

  it("asks for an agentflow vertex's label to be at least minNodeWidth wide, as v12 did (D930)", async () => {
    const asked: Asked[] = [];
    const { m, ready } = api(boxer('whole', asked, () => false));
    await ready;
    await m.render(
      'x',
      'agentflow-beta TB\n  flow F["Group"]\n    A["Alpha"] -->|goes| B["Beta"]\n  end'
    );
    const minOf = (raw: string) => asked.find((a) => a.raw === raw)?.request.minWidth;
    expect(minOf('Alpha')).toBe(120);
    // v12 widened neither an edge label nor a flow's title.
    expect(minOf('goes')).toBeUndefined();
    expect(minOf('Group')).toBeUndefined();
  });

  it("asks for a use case's and a note's label to be at least minNodeWidth wide, as v12 did (D930)", async () => {
    const asked: Asked[] = [];
    const { m, ready } = api(boxer('whole', asked, () => false));
    await ready;
    const text = [
      'usecase-beta',
      '  actor User("User")',
      '  systemBoundary "Group"',
      '    Login("Login")',
      '  end',
      '  note for Login "Needs a session"',
      '  User -- "enters" --> Login',
    ].join('\n');
    await m.render('x', text);
    const minOf = (raw: string) => asked.find((a) => a.raw === raw)?.request.minWidth;
    expect(minOf('Login')).toBe(120);
    expect(minOf('Needs a session')).toBe(120);
    // v12 widened neither an actor, an association's label nor a boundary's title.
    expect(minOf('User')).toBeUndefined();
    expect(minOf('enters')).toBeUndefined();
    expect(minOf('Group')).toBeUndefined();
  });

  it.each([
    [
      'class',
      'classDiagram\n  namespace Ns {\n    class Duck\n  }\n  Duck "1" --> "2" Fish : eats',
      [
        ['Duck', 'node'],
        ['eats', 'edge'],
        ['1', 'edge'],
        ['Ns', 'group'],
      ],
    ],
    [
      'state',
      'stateDiagram-v2\n  state Comp {\n    s1 --> s2 : go\n  }',
      [
        ['s1', 'node'],
        ['go', 'edge'],
        ['Comp', 'group'],
      ],
    ],
    [
      'er',
      'erDiagram\n  CUSTOMER ||--o{ ORDER : places',
      [
        ['CUSTOMER', 'node'],
        ['places', 'edge'],
      ],
    ],
    [
      'requirement',
      'requirementDiagram\n  requirement r1 {\n    id: 1\n    text: hello\n  }\n  element e1 {\n    type: sim\n  }\n  e1 - satisfies -> r1',
      [
        ['r1', 'node'],
        ['&lt;&lt;satisfies&gt;&gt;', 'edge'],
      ],
    ],
    [
      'architecture',
      'architecture-beta\n  group api[API]\n  service db[Database] in api\n  service app[App]\n  app:R -[calls]-> L:db',
      [
        ['Database', 'node'],
        ['calls', 'edge'],
        ['API', 'group'],
      ],
    ],
    [
      'agentflow',
      'agentflow-beta TB\n  flow F["Group"]\n    A["Alpha"] -->|goes| B["Beta"]\n  end',
      [
        ['Alpha', 'node'],
        ['goes', 'edge'],
        ['Group', 'group'],
      ],
    ],
    [
      'block',
      'block\n  block:grp["Group"]\n    a["Alpha"]\n  end\n  b["Beta"]\n  a -- "goes" --> b',
      [
        ['Alpha', 'node'],
        ['goes', 'edge'],
        ['Group', 'group'],
      ],
    ],
    [
      'c4',
      'C4Context\n  Boundary(b1, "Group") {\n    Person(u, "User")\n  }\n  System(s, "Sys")\n  Rel(u, s, "Uses")',
      [
        ['User', 'node'],
        ['Uses', 'edge'],
        ['Group', 'group'],
      ],
    ],
    [
      'usecase',
      'usecase-beta\n  actor User("User")\n  systemBoundary "Group"\n    Login("Login")\n  end\n  User -- "enters" --> Login',
      [
        ['User', 'node'],
        ['Login', 'node'],
        ['enters', 'edge'],
        ['Group', 'group'],
      ],
    ],
    ['mindmap', 'mindmap\n  root((Root))\n    Leaf', [['Root', 'node']]],
    [
      'kanban',
      'kanban\n  todo[Todo]\n    c1[Task]',
      [
        ['Task', 'node'],
        ['Todo', 'group'],
      ],
    ],
    [
      'ishikawa',
      'ishikawa-beta\n  Effect\n    Cause\n      Detail',
      [
        ['Effect', 'node'],
        ['Cause', 'node'],
      ],
    ],
    [
      'eventmodeling',
      'eventmodeling\n  tf 01 cmd PlaceOrder\n  tf 02 evt OrderPlaced',
      [
        ['OrderPlaced', 'node'],
        ['Events', 'group'],
      ],
    ],
  ] as const)('passes label roles for %s diagrams (D699)', async (_name, source, expected) => {
    const asked: Asked[] = [];
    const { m, ready } = api(boxer('whole', asked, () => false));
    await ready;
    await m.render('x', source);
    for (const [raw, role] of expected) {
      const hit = asked.find((a) => a.raw === raw);
      expect(hit, `expected label ${JSON.stringify(raw)}`).toBeDefined();
      expect(hit!.request.role).toBe(role);
    }
  });

  it('gets no role from a diagram that sets none', async () => {
    const asked: Asked[] = [];
    const { m, ready } = api(boxer('whole', asked, () => false));
    await ready;
    await m.render('x', 'pie\n  title Pets\n  "Dogs" : 3');
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((a) => a.request.role === undefined)).toBe(true);
  });
});
