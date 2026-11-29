import { describe, expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { interactions } from './index.ts';
import { toggled } from './fold.ts';
import { mounted as mountedDom } from './testing/fake-dom.ts';

/**
 * The fold toggle (#1528, D811): a click on a JSON summary row or a folded stub rewrites the
 * text with a `path@{ view: … }` line and asks the adapter to draw again. Through the public
 * seam, with a fake mount context that records what it is asked to draw.
 */
const SOURCE = ['json', '{ "a": { "x": 1 }, "list": [ { "p": 1 }, { "q": 2 } ] }', ''].join('\n');

async function bound(text: string, config: Record<string, unknown> = {}) {
  const m = createMermaid();
  m.initialize({ securityLevel: 'loose', ...config });
  await m.registerExternalDiagrams([interactions]);
  const result = await m.render('d', text);
  const dom = mountedDom(result.svg);
  const asked: string[] = [];
  result.bindFunctions!(dom.el, {
    source: text,
    rerender: (t) => {
      asked.push(t);
      return Promise.resolve();
    },
  });
  const group = (cls: string, id: string) =>
    dom.groups(id).find((e) => (e.getAttribute('class') ?? '').split(' ').includes(cls))!;
  return {
    dom,
    asked,
    row: (id: string) => group('json-row', id),
    box: (id: string) => group('json-box', id),
  };
}

describe('toggled (D811)', () => {
  it('folds by appending a collapsed line, and unfolds by removing it', () => {
    const folded = toggled('json\n{}\n', 'a', false, false);
    expect(folded).toBe('json\n{}\na@{ view: collapsed }\n');
    expect(toggled(folded, 'a', true, false)).toBe('json\n{}\n');
  });

  it('unfolds a row folded by depth with view: expanded, and folds it again over that', () => {
    const open = toggled('json\n{}\n', 'a', true, true);
    expect(open).toBe('json\n{}\na@{ view: expanded }\n');
    expect(toggled(open, 'a', false, true)).toBe('json\n{}\na@{ view: collapsed }\n');
  });

  it('keeps a line for another path, and a path that only looks alike', () => {
    const text = 'json\nab@{ view: collapsed }\na@{ view: collapsed }\n{}';
    expect(toggled(text, 'a', true, false)).toBe('json\nab@{ view: collapsed }\n{}');
  });

  it('appends an expanded line when the folding statement spells the path another way', () => {
    const text = 'json\n["a"]@{ view: collapsed }\n{}';
    expect(toggled(text, 'a', true, false)).toBe(
      'json\n["a"]@{ view: collapsed }\n{}\na@{ view: expanded }\n'
    );
  });

  it('adds a line to a text with no final newline', () => {
    expect(toggled('json\n{}', 'a', false, false)).toBe('json\n{}\na@{ view: collapsed }\n');
  });
});

describe('the fold toggle (#1528, D811)', () => {
  it('a click on an open summary row folds it, and on a folded one unfolds it', async () => {
    const t = await bound(SOURCE);
    t.row('a').click();
    expect(t.asked).toEqual([`${SOURCE}a@{ view: collapsed }\n`]);
    const folded = await bound(`${SOURCE}a@{ view: collapsed }\n`);
    folded.row('a').click();
    expect(folded.asked).toEqual([SOURCE]);
  });

  it('a click on a row with no box under it does nothing', async () => {
    const t = await bound(SOURCE);
    expect(t.row('a').clicks).toBe(1);
    expect(t.dom.groups('$').every((g) => g.clicks === 0)).toBe(true);
  });

  it('a click on a fan-out item stub unfolds it', async () => {
    const text = `${SOURCE}list[0]@{ view: collapsed }\n`;
    const t = await bound(text);
    expect(t.box('list[0]').clicks).toBe(1);
    t.box('list[0]').click();
    expect(t.asked).toEqual([SOURCE]);
  });

  it('`interactions.foldToggle: false` binds nothing', async () => {
    const t = await bound(SOURCE, { interactions: { foldToggle: false } });
    expect(t.row('a').clicks).toBe(0);
  });

  it('with json.collapseDepth set, an unfold adds view: expanded', async () => {
    const text = `---\nconfig:\n  json:\n    collapseDepth: 0\n---\n${SOURCE}`;
    const t = await bound(text);
    t.row('a').click();
    expect(t.asked).toEqual([`${text}a@{ view: expanded }\n`]);
  });

  it('binds nothing without a mount context, and nothing in other diagrams', async () => {
    const m = createMermaid();
    await m.registerExternalDiagrams([interactions]);
    const result = await m.render('d', SOURCE);
    const dom = mountedDom(result.svg);
    result.bindFunctions!(dom.el);
    expect(dom.groups('a').every((g) => g.clicks === 0)).toBe(true);
  });
});
