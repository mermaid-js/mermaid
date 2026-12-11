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

describe('toggled on YAML (D833, D869, #1634)', () => {
  it('folds by inserting before the body and unfolds by removing it', () => {
    const src = 'yaml\na:\n  x: 1\n';
    const folded = toggled(src, 'a', false, false, 'yaml');
    expect(folded).toBe('yaml\na@{ view: collapsed }\na:\n  x: 1\n');
    expect(toggled(folded, 'a', true, false, 'yaml')).toBe(src);
  });

  it('unfolds a row folded by depth with view: expanded before the body, and folds over that', () => {
    const src = 'yaml\na:\n  x: 1\n';
    const open = toggled(src, 'a', true, true, 'yaml');
    expect(open).toBe('yaml\na@{ view: expanded }\na:\n  x: 1\n');
    expect(toggled(open, 'a', false, true, 'yaml')).toBe(
      'yaml\na@{ view: collapsed }\na:\n  x: 1\n'
    );
  });

  it('inserts before a `---` separator and after existing statements', () => {
    const withSep = 'yaml\n---\na:\n  x: 1\n';
    const foldedSep = toggled(withSep, 'a', false, false, 'yaml');
    expect(foldedSep).toBe('yaml\na@{ view: collapsed }\n---\na:\n  x: 1\n');
    expect(toggled(foldedSep, 'a', true, false, 'yaml')).toBe(withSep);

    const withStmts = 'yaml\ndirection TB\nclassDef hot fill:#f00\n---\na:\n  x: 1\n';
    const foldedStmts = toggled(withStmts, 'a', false, false, 'yaml');
    expect(foldedStmts).toBe(
      'yaml\ndirection TB\nclassDef hot fill:#f00\na@{ view: collapsed }\n---\na:\n  x: 1\n'
    );
    expect(toggled(foldedStmts, 'a', true, false, 'yaml')).toBe(withStmts);
  });

  it('keeps front matter, directives, yaml-beta header and multi-line accDescr intact', () => {
    const src = [
      '---',
      'title: Demo',
      '---',
      '%%{init: {"theme": "classic-dark"}}%%',
      'yaml-beta',
      'accDescr {',
      '  line 1',
      '',
      '  line 2',
      '}',
      'a:',
      '  x: 1',
      '',
    ].join('\n');
    const folded = toggled(src, 'a', false, false, 'yaml');
    expect(folded).toBe(
      [
        '---',
        'title: Demo',
        '---',
        '%%{init: {"theme": "classic-dark"}}%%',
        'yaml-beta',
        'accDescr {',
        '  line 1',
        '',
        '  line 2',
        '}',
        'a@{ view: collapsed }',
        'a:',
        '  x: 1',
        '',
      ].join('\n')
    );
    expect(toggled(folded, 'a', true, false, 'yaml')).toBe(src);
  });

  it('never modifies lines inside the YAML body (e.g. a literal block scalar)', () => {
    const src = 'yaml\nnote: |\n  a@{ view: collapsed }\na:\n  x: 1\n';
    const folded = toggled(src, 'a', false, false, 'yaml');
    expect(folded).toBe(
      'yaml\na@{ view: collapsed }\nnote: |\n  a@{ view: collapsed }\na:\n  x: 1\n'
    );
    expect(toggled(folded, 'a', true, false, 'yaml')).toBe(src);
  });

  it('keeps a line for another path, and a path that only looks alike', () => {
    const text = 'yaml\nab@{ view: collapsed }\na@{ view: collapsed }\na:\n  x: 1\n';
    expect(toggled(text, 'a', true, false, 'yaml')).toBe(
      'yaml\nab@{ view: collapsed }\na:\n  x: 1\n'
    );
  });

  it.each([
    '["a"]@{ view: collapsed }',
    '$.a@{ view: collapsed }',
    "a@{ view: 'collapsed' }",
    'a@{view:"collapsed"}',
    'a@{ view: collapsed } %% note',
  ])("takes the statement %s as the path's own: a 3-click cycle ends where it began", (line) => {
    const text = `yaml\n${line}\na:\n  x: 1\n`;
    const open = toggled(text, 'a', true, false, 'yaml');
    expect(open).toBe('yaml\na:\n  x: 1\n');
    const folded = toggled(open, 'a', false, false, 'yaml');
    expect(folded).toBe('yaml\na@{ view: collapsed }\na:\n  x: 1\n');
    expect(toggled(folded, 'a', true, false, 'yaml')).toBe('yaml\na:\n  x: 1\n');
  });

  it('keeps one statement per path', () => {
    const text = 'yaml\n["a"]@{ view: collapsed }\na@{ view: expanded }\na:\n  x: 1\n';
    expect(toggled(text, 'a', false, true, 'yaml')).toBe(
      'yaml\na@{ view: collapsed }\na:\n  x: 1\n'
    );
  });

  it('keeps indentation on indented YAML diagrams (with or without statements and `---`)', () => {
    const md = '    yaml\n    services:\n      web:\n        image: nginx\n';
    const mdFolded = toggled(md, 'services.web', false, false, 'yaml');
    expect(mdFolded).toBe(
      '    yaml\n    services.web@{ view: collapsed }\n    services:\n      web:\n        image: nginx\n'
    );
    expect(toggled(mdFolded, 'services.web', true, false, 'yaml')).toBe(md);

    const mdSep = '  yaml\n  direction TB\n  ---\n  a:\n    x: 1\n';
    const mdSepFolded = toggled(mdSep, 'a', false, false, 'yaml');
    expect(mdSepFolded).toBe(
      '  yaml\n  direction TB\n  a@{ view: collapsed }\n  ---\n  a:\n    x: 1\n'
    );
    expect(toggled(mdSepFolded, 'a', true, false, 'yaml')).toBe(mdSep);
  });

  it('keeps CRLF line endings and leaves no stray carriage return', () => {
    const text = 'yaml\r\na:\r\n  x: 1\r\n';
    const folded = toggled(text, 'a', false, false, 'yaml');
    expect(folded).toBe('yaml\r\na@{ view: collapsed }\r\na:\r\n  x: 1\r\n');
    expect(toggled(folded, 'a', true, false, 'yaml')).toBe(text);
    expect(
      toggled('yaml\r\na@{ view: collapsed }\r\n---\r\na:\r\n  x: 1\r\n', 'a', true, false, 'yaml')
    ).toBe('yaml\r\n---\r\na:\r\n  x: 1\r\n');
  });

  it('adds a line when the header has no final newline', () => {
    expect(toggled('yaml', 'a', false, false, 'yaml')).toBe('yaml\na@{ view: collapsed }\n');
  });

  it('inserts after a directive-split YAML header (#1626)', () => {
    const src = 'ya%%{init: {}}%%ml\na:\n  b: 1\n';
    const folded = toggled(src, 'a', false, false);
    expect(folded).toBe('ya%%{init: {}}%%ml\na@{ view: collapsed }\na:\n  b: 1\n');
    expect(toggled(folded, 'a', true, false)).toBe(src);

    const indented = '  ya%%{init: {}}%%ml\n  a:\n    b: 1\n';
    const foldedInd = toggled(indented, 'a', false, false, 'yaml');
    expect(foldedInd).toBe('  ya%%{init: {}}%%ml\n  a@{ view: collapsed }\n  a:\n    b: 1\n');
    expect(toggled(foldedInd, 'a', true, false, 'yaml')).toBe(indented);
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

const YAML_SOURCE = ['yaml', 'a:', '  x: 1', 'list:', '  - p: 1', '  - q: 2', ''].join('\n');

const withYamlStatement = (text: string, line: string): string => {
  const nl = text.indexOf('\n');
  return `${text.slice(0, nl + 1)}${line}\n${text.slice(nl + 1)}`;
};

describe('the fold toggle on YAML (#1634, D833)', () => {
  it('a click on an open summary row folds it, and on a folded one unfolds it', async () => {
    const t = await bound(YAML_SOURCE);
    t.row('a').click();
    await flush();
    const foldedText = withYamlStatement(YAML_SOURCE, 'a@{ view: collapsed }');
    expect(t.asked).toEqual([foldedText]);

    const folded = await bound(foldedText);
    expect(folded.row('a')).toBeDefined();
    folded.row('a').click();
    await flush();
    expect(folded.asked).toEqual([YAML_SOURCE]);
  });

  it('a click on a row with no box under it does nothing', async () => {
    const t = await bound(YAML_SOURCE);
    expect(t.row('a').clicks).toBe(1);
    expect(t.dom.groups('$').every((g) => g.clicks === 0)).toBe(true);
  });

  it('a click on a fan-out item stub unfolds it', async () => {
    const text = withYamlStatement(YAML_SOURCE, 'list[0]@{ view: collapsed }');
    const t = await bound(text);
    expect(t.box('list[0]').clicks).toBe(1);
    t.box('list[0]').click();
    await flush();
    expect(t.asked).toEqual([YAML_SOURCE]);
  });

  it('`interactions.foldToggle: false` binds nothing', async () => {
    const t = await bound(YAML_SOURCE, { interactions: { foldToggle: false } });
    expect(t.row('a').clicks).toBe(0);
  });

  it('with json.collapseDepth set, an unfold adds view: expanded before the body', async () => {
    const text = `---\nconfig:\n  json:\n    collapseDepth: 0\n---\n${YAML_SOURCE}`;
    const t = await bound(text);
    t.row('a').click();
    await flush();
    expect(t.asked).toEqual([
      `---\nconfig:\n  json:\n    collapseDepth: 0\n---\n${withYamlStatement(YAML_SOURCE, 'a@{ view: expanded }')}`,
    ]);
  });

  it('binds nothing without a mount context', async () => {
    const m = createMermaid();
    await m.registerExternalDiagrams([interactions]);
    const result = await m.render('d', YAML_SOURCE);
    const dom = mountedDom(result.svg);
    result.bindFunctions!(dom.el);
    expect(dom.groups('a').every((g) => g.clicks === 0)).toBe(true);
  });

  it('inserts before `---` and preserves indentation for indented YAML and yaml-beta', async () => {
    const withSep = ['yaml', 'direction TB', '---', 'a:', '  x: 1', ''].join('\n');
    const tSep = await bound(withSep);
    tSep.row('a').click();
    await flush();
    expect(tSep.asked).toEqual([
      ['yaml', 'direction TB', 'a@{ view: collapsed }', '---', 'a:', '  x: 1', ''].join('\n'),
    ]);

    const indented = [
      '    yaml-beta',
      '    services:',
      '      web:',
      '        image: nginx',
      '',
    ].join('\n');
    const tInd = await bound(indented);
    tInd.row('services.web').click();
    await flush();
    const foldedInd = [
      '    yaml-beta',
      '    services.web@{ view: collapsed }',
      '    services:',
      '      web:',
      '        image: nginx',
      '',
    ].join('\n');
    expect(tInd.asked).toEqual([foldedInd]);

    const reopened = await bound(foldedInd);
    reopened.row('services.web').click();
    await flush();
    expect(reopened.asked).toEqual([indented]);
  });

  it('diagram text cannot turn the toggle off or back on, and warns', async () => {
    const front = (on: boolean) =>
      `---\nconfig:\n  interactions:\n    foldToggle: ${on}\n---\n${YAML_SOURCE}`;
    const m = createMermaid();
    await m.registerExternalDiagrams([interactions]);
    const result = await m.render('d', front(false));
    expect(result.warnings.map((w) => w.code)).toContain('CONFIG_SECURE_KEY');
    const dom = mountedDom(result.svg);
    result.bindFunctions!(dom.el, { source: front(false), rerender: () => Promise.resolve() });
    expect(dom.groups('a').some((g) => g.clicks > 0)).toBe(true);

    const mOff = createMermaid();
    mOff.initialize({ interactions: { foldToggle: false } } as never);
    await mOff.registerExternalDiagrams([interactions]);
    const resOff = await mOff.render('d', front(true));
    expect(resOff.warnings.map((w) => w.code)).toContain('CONFIG_SECURE_KEY');
    const domOff = mountedDom(resOff.svg);
    resOff.bindFunctions!(domOff.el, { source: front(true), rerender: () => Promise.resolve() });
    expect(domOff.groups('a').every((g) => g.clicks === 0)).toBe(true);
  });

  it('folds and unfolds non-identifier and numeric keys in YAML (`["first name"]`, `["1"]`)', async () => {
    const src = ['yaml', 'first name:', '  x: 1', '1:', '  y: 2', ''].join('\n');
    const t = await bound(src);
    t.row('["first name"]').click();
    await flush();
    const foldedFirst = withYamlStatement(src, '["first name"]@{ view: collapsed }');
    expect(t.asked).toEqual([foldedFirst]);

    const folded = await bound(foldedFirst);
    folded.row('["first name"]').click();
    await flush();
    expect(folded.asked).toEqual([src]);

    const tNum = await bound(src);
    tNum.row('["1"]').click();
    await flush();
    expect(tNum.asked).toEqual([withYamlStatement(src, '["1"]@{ view: collapsed }')]);
  });

  it("a click straight after another sees the first one's text", async () => {
    const t = await bound(YAML_SOURCE);
    t.row('a').click();
    await flush();
    t.row('list').click();
    await flush();
    expect(t.asked).toEqual([
      withYamlStatement(YAML_SOURCE, 'a@{ view: collapsed }'),
      [
        'yaml',
        'a@{ view: collapsed }',
        'list@{ view: collapsed }',
        'a:',
        '  x: 1',
        'list:',
        '  - p: 1',
        '  - q: 2',
        '',
      ].join('\n'),
    ]);
    t.row('a').click();
    await flush();
    expect(t.asked.at(-1)).toBe(withYamlStatement(YAML_SOURCE, 'list@{ view: collapsed }'));
  });

  it('does not bind or fold a collection alias row even though it holds a port (#1626)', async () => {
    const src = ['yaml', 'db: &db', '  image: postgres', 'replica: *db', ''].join('\n');
    const t = await bound(src);
    const replica = t.row('replica');
    expect(replica.all().some((e) => e.getAttribute('class') === 'json-port')).toBe(true);
    expect(replica.clicks).toBe(0);
    expect(replica.style.cursor).toBeUndefined();
    replica.click();
    await flush();
    expect(t.asked).toEqual([]);

    t.row('db').click();
    await flush();
    expect(t.asked).toEqual([withYamlStatement(src, 'db@{ view: collapsed }')]);
  });

  it('folds and unfolds cleanly when the YAML header is split by an inline directive (#1626)', async () => {
    const src = 'ya%%{init: {}}%%ml\na:\n  b: 1\n';
    const t = await bound(src);
    t.row('a').click();
    await flush();
    const folded = 'ya%%{init: {}}%%ml\na@{ view: collapsed }\na:\n  b: 1\n';
    expect(t.asked).toEqual([folded]);

    const reopened = await bound(folded);
    reopened.row('a').click();
    await flush();
    expect(reopened.asked).toEqual([src]);
  });
});
