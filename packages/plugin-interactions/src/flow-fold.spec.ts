import { describe, expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { withView } from './flow-fold.ts';
import { interactions } from './index.ts';
import { mounted } from './testing/fake-dom.ts';

/** The fold toggle of flowchart subgraphs (#5508), with a fake mount context. */
const OPEN = 'flowchart TD\n  subgraph one [Group]\n    A --> B\n  end\n';
const FOLDED = `${OPEN}  one@{ view: collapsed }\n`;

async function draw(text: string, config = {}) {
  const m = createMermaid();
  m.initialize(config);
  await m.registerPlugins([interactions]);
  const result = await m.render('d', text);
  const dom = mounted(result.svg);
  const asked: string[] = [];
  result.bindFunctions?.(dom.el, {
    source: text,
    rerender: (t) => Promise.resolve(void asked.push(t)),
  });
  const group = (id: string) => dom.groups(id)[0]!;
  const click = async (id: string) => {
    group(id).click();
    await new Promise((done) => setTimeout(done, 0));
    return asked.at(-1);
  };
  return { dom, group, click, result };
}

describe('the fold toggle of a flowchart (#5508)', () => {
  it('a click folds an open subgraph and opens a folded one', async () => {
    const folded = await (await draw(OPEN)).click('one');
    expect(folded).toBe(FOLDED);
    const opened = await (await draw(folded!)).click('one');
    expect(opened).toBe(FOLDED.replace('collapsed', 'expanded'));
    expect((await draw(opened!)).dom.groups('A')).toHaveLength(1);
  });

  it.each([
    ['one with other keys', `${OPEN}  one@{ view: collapsed, note: "x" }\n`],
    ['one in a link', `${OPEN}  one@{ view: collapsed } --> Z\n`],
    ['one inside a subgraph', `${OPEN}  subgraph two\n    one@{ view: collapsed }\n  end\n`],
  ])('leaves the text of the author alone: %s', async (_, text) => {
    const opened = await (await draw(text)).click('one');
    expect(opened).toBe(`${text}  one@{ view: expanded }\n`);
    expect((await draw(opened!)).dom.groups('A')).toHaveLength(1);
  });

  it('keeps the view lines of other subgraphs', () => {
    expect(withView(`${FOLDED}  two@{ view: collapsed }\n`, 'one', 'expanded')).toBe(
      `${OPEN}  two@{ view: collapsed }\n  one@{ view: expanded }\n`
    );
  });

  it('keeps the class and the click of a subgraph', async () => {
    const styled = `${OPEN}  class one hot\n`;
    const folded = await (await draw(styled)).click('one');
    expect((await draw(folded!)).group('one').getAttribute('class')).toContain('hot');
    const linked = await draw(
      `${OPEN}  click one "https://example.com"\n  one@{ view: collapsed }\n`
    );
    expect(linked.group('one').clicks).toBe(0);
  });

  it('marks what folds, once however often it is bound', async () => {
    const { dom, group, result } = await draw(FOLDED);
    result.bindFunctions!(dom.el, { source: `${FOLDED}\n`, rerender: () => Promise.resolve() });
    expect(
      group('one')
        .all()
        .filter((e) => e.getAttribute('class') === 'fold-badge')
    ).toHaveLength(1);
    expect(group('one').clicks).toBe(1);
    expect(group('one').children.at(-1)!.getAttribute('class')).toBe('fold-badge');
    expect(group('one').children[0]!.style.strokeDasharray).toBe('4 3');
    expect((await draw(OPEN)).group('A').clicks).toBe(0);
  });

  it.each<[string, string, object]>([
    ['a click statement', `${OPEN}  click one "https://example.com"\n`, {}],
    ['a title that cannot be an id', 'flowchart TD\n  subgraph "a(b)"\n    A\n  end\n', {}],
    ...['class', 'class-a', '1end', '_blank', 'a--b', '𠮷'].map((id): [string, string, object] => [
      id,
      `flowchart TD\n  subgraph "${id}"\n    A\n  end\n`,
      {},
    ]),
    ['foldToggle: false', OPEN, { interactions: { foldToggle: false } }],
  ])('binds nothing with %s', async (_, text, config) => {
    const { dom } = await draw(text, config);
    expect(dom.root.all().filter((e) => e.clicks > 0)).toEqual([]);
  });
});
