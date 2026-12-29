import { describe, expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { interactions } from './index.ts';
import { interactionsLoader } from './loader.ts';
import { mounted as mountedDom, type FakeEl } from './testing/fake-dom.ts';

/**
 * The fold toggle of flowcharts (mermaid-js/mermaid#5508): a click on a folded subgraph or
 * `mermaid` block, or on an open one's title, changes the `id@{ view: … }` statements and asks the
 * adapter to draw again. Through the public seam, with a fake mount context that records what
 * it is asked to draw.
 */
const flush = () => new Promise((done) => setTimeout(done, 0));
const has = (e: FakeEl, cls: string) => (e.getAttribute('class') ?? '').split(' ').includes(cls);

async function bound(
  text: string,
  config: Record<string, unknown> = {},
  plugin: typeof interactions | typeof interactionsLoader = interactions
) {
  const m = createMermaid();
  m.initialize({ securityLevel: 'loose', ...config });
  await m.registerPlugins([plugin]);
  const result = await m.render('d', text);
  const dom = mountedDom(result.svg);
  const asked: string[] = [];
  result.bindFunctions?.(dom.el, {
    source: text,
    rerender: (t) => {
      asked.push(t);
      return Promise.resolve();
    },
  });
  const group = (id: string) =>
    dom.groups(id).find((e) => has(e, 'cluster') || has(e, 'embed') || has(e, 'node'))!;
  const targets = (id: string) => [group(id), ...group(id).all()].filter((e) => e.clicks > 0);
  return { asked, group, targets };
}

/** Draws `text`, clicks the toggle of `id` and returns the text it asks for. */
async function click(text: string, id: string): Promise<string> {
  const { asked, targets } = await bound(text);
  targets(id)[0]!.click();
  await flush();
  expect(asked).toHaveLength(1);
  return asked[0]!;
}

const OPEN = 'flowchart TD\n  S --> one\n  subgraph one [Group]\n    A --> B\n  end\n';
const FOLDED = `${OPEN}  one@{ view: collapsed }\n`;
const BLOCK = [
  'flowchart LR',
  '  A --> login',
  '  mermaid login["Login"] {',
  '    sequenceDiagram',
  '      U->>S: hi',
  '  }',
  '',
].join('\n');

describe('the text a click on a flowchart asks for (#5508)', () => {
  it('folds by adding a statement, and opens by removing it', async () => {
    expect(await click(FOLDED, 'one')).toBe(OPEN);
    const folded = await click(OPEN, 'one');
    expect(folded).toMatch(/one@\{ view: collapsed \}\n$/);
    expect(await click(folded, 'one')).toBe(OPEN);
  });

  it('folds and opens an embedded block', async () => {
    const folded = await click(BLOCK, 'login');
    expect(folded).toBe(`${BLOCK}  login@{ view: collapsed }\n`);
    expect(await click(folded, 'login')).toBe(BLOCK);
  });

  it.each([
    ['other keys', 'one@{ view: collapsed, note: "x" }', 'one@{ view: expanded, note: "x" }'],
    ['quoted', `one@{ "view": 'collapsed', a: 1 }`, `one@{ "view": 'expanded', a: 1 }`],
    ['a string that looks alike', 'one@{ a: "view: collapsed", view: collapsed }', undefined],
    ['a link on its line', 'one@{ view: collapsed } --> Z', 'one@{ view: expanded } --> Z'],
    ['two statements on a line', 'one@{ view: collapsed }; Y --> Z', undefined],
  ])('rewrites the view in place: %s', async (_, line, want) => {
    const opened = await click(`${OPEN}  ${line}\n`, 'one');
    const at = line.lastIndexOf('collapsed');
    expect(opened).toBe(
      `${OPEN}  ${want ?? `${line.slice(0, at)}expanded${line.slice(at + 'collapsed'.length)}`}\n`
    );
    const again = await click(opened, 'one');
    expect(again).toBe(`${opened}  one@{ view: collapsed }\n`);
    expect(await click(again, 'one')).toBe(opened);
  });

  it('keeps a statement inside a subgraph, which also makes the id a member of it', async () => {
    const text = `${OPEN}  subgraph outer\n    one@{ view: collapsed }\n  end\n`;
    expect(await click(text, 'one')).toBe(text.replace('collapsed', 'expanded'));
  });

  it('opens an id that several statements fold', async () => {
    const text = `${FOLDED}  one@{ view: collapsed, a: 1 }\n`;
    expect(await click(text, 'one')).toBe(`${OPEN}  one@{ view: expanded, a: 1 }\n`);
  });

  it('leaves the statements of other ids alone', async () => {
    const text = `${FOLDED}  subgraph one-b\n    C\n  end\n  one-b@{ view: collapsed }\n`;
    expect(await click(text, 'one')).toBe(text.replace('  one@{ view: collapsed }\n', ''));
  });

  it('keeps CRLF line endings, and adds a missing final line break', async () => {
    const crlf = OPEN.replaceAll('\n', '\r\n');
    const folded = await click(crlf, 'one');
    expect(folded).toBe(`${crlf}  one@{ view: collapsed }\r\n`);
    expect(await click(folded, 'one')).toBe(crlf);
    expect(await click(OPEN.trimEnd(), 'one')).toBe(FOLDED);
  });

  it('folds a subgraph named by its title or by its number', async () => {
    const titled = await click('flowchart TD\n  subgraph Two Words\n    A\n  end\n', 'subGraph0');
    expect(titled).toContain('subGraph0@{ view: collapsed }');
    expect((await bound(titled)).group('subGraph0').getAttribute('class')).toContain('collapsed');
  });
});

describe('what a click on a flowchart reaches (#5508)', () => {
  it('an open subgraph folds by its title or badge, a folded one opens anywhere on it', async () => {
    const open = await bound(OPEN);
    expect(open.targets('one').map((e) => e.getAttribute('class'))).toEqual([
      'cluster-label',
      'fold-badge',
    ]);
    expect(open.group('A').clicks).toBe(0);
    // The badge of an open box is written in the colour of its title, whatever the theme.
    const [title, badge] = open.targets('one');
    expect(badge!.children[1]!.getAttribute('fill')).toBe(title!.getAttribute('fill'));
    const folded = await bound(FOLDED);
    expect(folded.targets('one')).toEqual([folded.group('one')]);
    expect(folded.group('one').style).toMatchObject({ cursor: 'pointer', pointerEvents: 'all' });
  });

  it('an open block folds by its frame, title or badge, never by the diagram in it', async () => {
    const { group, targets } = await bound(BLOCK);
    expect(targets('login').map((e) => e.tagName)).toEqual(['rect', 'text', 'g']);
    expect(
      group('login')
        .all()
        .find((e) => has(e, 'embed-panel'))!.clicks
    ).toBe(0);
  });

  it('a click straight after another sees the first', async () => {
    const text = `${OPEN}  subgraph two\n    C\n  end\n`;
    const { asked, targets } = await bound(text);
    targets('one')[0]!.click();
    targets('two')[0]!.click();
    targets('one')[0]!.click();
    await flush();
    expect(asked).toEqual([
      `${text}  one@{ view: collapsed }\n`,
      `${text}  one@{ view: collapsed }\n  two@{ view: collapsed }\n`,
      `${text}  two@{ view: collapsed }\n`,
    ]);
  });

  it("keeps the author's click on an id", async () => {
    const { group } = await bound(`${FOLDED}  click one "https://example.com"\n`);
    expect(group('one').clicks).toBe(0);
  });

  it('does not fold a subgraph whose id cannot start a statement', async () => {
    for (const title of ['"`**Bold**`"', '"a(b)"']) {
      const m = createMermaid();
      await m.registerPlugins([interactions]);
      const text = `flowchart TD\n  subgraph ${title}\n    A\n  end\n`;
      const r = await m.render('d', text);
      const dom = mountedDom(r.svg);
      r.bindFunctions!(dom.el, { source: text, rerender: () => Promise.resolve() });
      expect(dom.root.all().filter((e) => e.clicks > 0)).toEqual([]);
    }
  });

  it('`interactions.foldToggle: false` binds nothing', async () => {
    const { targets } = await bound(FOLDED, { interactions: { foldToggle: false } });
    expect(targets('one')).toEqual([]);
  });

  it('a badge says what a click does and how many nodes a folded subgraph hides', async () => {
    const badge = (b: Awaited<ReturnType<typeof bound>>, id: string) =>
      b
        .group(id)
        .children.find((e) => has(e, 'fold-badge'))
        ?.children.at(-1)?.textContent;
    const nested = [
      'flowchart TD',
      '  subgraph outer',
      '    A --> B',
      '    subgraph inner',
      '      B --> C',
      '    end',
      '    mermaid login {',
      '      sequenceDiagram',
      '        U->>S: hi',
      '    }',
      '  end',
      '  A --> D',
      '',
    ].join('\n');
    const open = await bound(nested);
    expect([badge(open, 'outer'), badge(open, 'inner'), badge(open, 'A')]).toEqual([
      '−',
      '−',
      undefined,
    ]);
    // B is listed twice and counts once: A, B, C and the block.
    const outer = await bound(`${nested}  outer@{ view: collapsed }\n`);
    expect(badge(outer, 'outer')).toBe('+4');
    const inner = await bound(`${nested}  inner@{ view: collapsed }\n`);
    expect([badge(inner, 'outer'), badge(inner, 'inner')]).toEqual(['−', '+2']);
    // What a folded block holds is another diagram, so there is no number.
    expect(badge(await bound(`${BLOCK}  login@{ view: collapsed }\n`), 'login')).toBe('+');
  });

  it('a folded box has a dashed border, and one under the pointer a thicker one', async () => {
    const { group } = await bound(FOLDED);
    const box = group('one').children[0]!;
    expect(box.style.strokeDasharray).toBe('4 3');
    group('one').dispatch('pointerenter');
    expect(box.style.strokeWidth).toBe('3px');
    group('one').dispatch('pointerleave');
    expect(box.style.strokeWidth).toBe('');
  });

  it('the lazy loader loads for a subgraph or a block, and not without one', async () => {
    for (const text of [OPEN, BLOCK]) {
      const { targets } = await bound(text, {}, interactionsLoader);
      expect(targets(text === OPEN ? 'one' : 'login').length).toBeGreaterThan(0);
    }
    const m = createMermaid();
    await m.registerPlugins([interactionsLoader]);
    expect((await m.render('d', 'flowchart TD\n  A --> B\n')).bindFunctions).toBeUndefined();
    m.initialize({ interactions: { foldToggle: false } } as never);
    expect((await m.render('d', OPEN)).bindFunctions).toBeUndefined();
  });
});
