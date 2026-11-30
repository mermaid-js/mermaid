import { describe, expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { interactions } from './index.ts';
import { toggled } from './fold.ts';
import { mounted as mountedDom } from './testing/fake-dom.ts';

/**
 * The fold toggle (#1528, D833): a click on a JSON summary row or a folded stub rewrites the
 * text with a `path@{ view: … }` line and asks the adapter to draw again. Through the public
 * seam, with a fake mount context that records what it is asked to draw.
 */
const SOURCE = ['json', '{ "a": { "x": 1 }, "list": [ { "p": 1 }, { "q": 2 } ] }', ''].join('\n');

/** Lets the queued draws reach the mount context. */
const flush = () => new Promise((done) => setTimeout(done, 0));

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

describe('toggled (D833)', () => {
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

  it.each([
    '["a"]@{ view: collapsed }',
    '$.a@{ view: collapsed }',
    "a@{ view: 'collapsed' }",
    'a@{view:"collapsed"}',
    'a@{ view: collapsed } %% note',
  ])("takes the statement %s as the path's own: a 3-click cycle ends where it began", (line) => {
    const text = `json\n${line}\n{}\n`;
    const open = toggled(text, 'a', true, false);
    expect(open).toBe('json\n{}\n');
    const folded = toggled(open, 'a', false, false);
    expect(folded).toBe('json\n{}\na@{ view: collapsed }\n');
    expect(toggled(folded, 'a', true, false)).toBe('json\n{}\n');
  });

  it('keeps one statement per path', () => {
    const text = 'json\n["a"]@{ view: collapsed }\na@{ view: expanded }\n{}\n';
    expect(toggled(text, 'a', false, true)).toBe('json\n{}\na@{ view: collapsed }\n');
  });

  it('keeps CRLF line endings and leaves no stray carriage return', () => {
    const text = 'json\r\n{}';
    const folded = toggled(text, 'a', false, false);
    expect(folded).toBe('json\r\n{}\r\na@{ view: collapsed }\r\n');
    expect(toggled(folded, 'a', true, false)).toBe('json\r\n{}\r\n');
    expect(toggled('json\r\na@{ view: collapsed }\r\n{}\r\n', 'a', true, false)).toBe(
      'json\r\n{}\r\n'
    );
  });

  it('adds a line to a text with no final newline', () => {
    expect(toggled('json\n{}', 'a', false, false)).toBe('json\n{}\na@{ view: collapsed }\n');
  });
});

describe('the fold toggle (#1528, D833)', () => {
  it('a click on an open summary row folds it, and on a folded one unfolds it', async () => {
    const t = await bound(SOURCE);
    t.row('a').click();
    await flush();
    expect(t.asked).toEqual([`${SOURCE}a@{ view: collapsed }\n`]);
    const folded = await bound(`${SOURCE}a@{ view: collapsed }\n`);
    folded.row('a').click();
    await flush();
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
    await flush();
    expect(t.asked).toEqual([SOURCE]);
  });

  it("binds only the first of a repeated key's rows and boxes, which a path can name (D793)", async () => {
    const text = 'json\n{ "d": { "x": 1 }, "d": { "y": 2 } }\n';
    const t = await bound(text);
    const rows = t.dom.groups('d').filter((g) => g.getAttribute('class') === 'json-row');
    expect(rows.map((g) => [g.getAttribute('data-ast'), g.clicks])).toEqual([
      ['d', 1],
      ['d@2', 0],
    ]);
    rows[0]!.click();
    await flush();
    expect(t.asked).toEqual([`${text}d@{ view: collapsed }\n`]);
  });

  it('`interactions.foldToggle: false` binds nothing', async () => {
    const t = await bound(SOURCE, { interactions: { foldToggle: false } });
    expect(t.row('a').clicks).toBe(0);
  });

  it('with json.collapseDepth set, an unfold adds view: expanded', async () => {
    const text = `---\nconfig:\n  json:\n    collapseDepth: 0\n---\n${SOURCE}`;
    const t = await bound(text);
    t.row('a').click();
    await flush();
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

describe('the switch belongs to the integrator alone (#1528, D833)', () => {
  const FRONT = (on: boolean) =>
    `---\nconfig:\n  interactions:\n    foldToggle: ${on}\n---\n${SOURCE}`;

  it('diagram text cannot turn the toggle off, and warns', async () => {
    const m = createMermaid();
    await m.registerExternalDiagrams([interactions]);
    const result = await m.render('d', FRONT(false));
    expect(result.warnings.map((w) => w.code)).toContain('CONFIG_SECURE_KEY');
    const dom = mountedDom(result.svg);
    result.bindFunctions!(dom.el, { source: FRONT(false), rerender: () => Promise.resolve() });
    expect(dom.groups('a').some((g) => g.clicks > 0)).toBe(true);
  });

  it('diagram text cannot turn it back on when the integrator turned it off', async () => {
    const m = createMermaid();
    m.initialize({ interactions: { foldToggle: false } } as never);
    await m.registerExternalDiagrams([interactions]);
    const result = await m.render('d', FRONT(true));
    expect(result.warnings.map((w) => w.code)).toContain('CONFIG_SECURE_KEY');
    const dom = mountedDom(result.svg);
    result.bindFunctions!(dom.el, { source: FRONT(true), rerender: () => Promise.resolve() });
    expect(dom.groups('a').every((g) => g.clicks === 0)).toBe(true);
  });

  it("a click straight after another sees the first one's text", async () => {
    const t = await bound(SOURCE);
    t.row('a').click();
    await flush();
    t.row('list').click();
    await flush();
    expect(t.asked).toEqual([
      `${SOURCE}a@{ view: collapsed }\n`,
      `${SOURCE}a@{ view: collapsed }\nlist@{ view: collapsed }\n`,
    ]);
    t.row('a').click();
    await flush();
    expect(t.asked.at(-1)).toBe(`${SOURCE}list@{ view: collapsed }\n`);
  });
});
