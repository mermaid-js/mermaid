// Label modes per diagram type (#763, #781, D564). The expected texts are what mermaid 12.2.0
// draws: its `markdownToHTML` reads bold and italic, and hands back a list item or a code span
// as written. Requirement reads markdown only in a markdown string (#1368), and in every
// label with `markdownAlwaysOn: true`. Bullets and inline code in a mindmap markdown string are
// v13's own (D56), and so is the mindmap fixture with `markdownAlwaysOn`, where every label is
// markdown (#1368).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { corpusLabels, drawnRuns } from './testing/labels.ts';

const { drawnBy, textOf } = corpusLabels(readFileSync);

const render = (path: string): Promise<string[]> => drawnBy(path, drawnRuns);

describe('label modes per diagram type (#763, D564)', () => {
  it('mindmap with markdownAlwaysOn: list markers are list items, unquoted backticks code (#1368)', async () => {
    const texts = await render('mindmap/baseline/text/list-markers-and-backticks.mmd');
    expect(texts).toEqual([
      'root',
      '• 5 degrees',
      '• starred',
      '• quoted item',
      '<code>The dog in **the** hog</code>',
      'The dog in <b>the</b> hog',
      'plain <b>bold</b> and <i>italic</i>',
      '• one item / ◦ two items',
    ]);
  });

  it('mindmap: by default (D927), unquoted backticks render as inline code and quoted markdown strings as markdown', async () => {
    const texts = await render('mindmap/baseline/text/backtick-label-on-two-lines.mmd');
    expect(texts).toEqual([
      '`<b>Start</b> with / a second line`',
      '<code>The dog in **the** hog</code>',
      'The dog in <b>the</b> hog',
    ]);
  });

  // The fixture sets markdownAlwaysOn (#1368): every state label is markdown, list items and
  // inline code included, also in a state with several description lines.
  it('state: with markdownAlwaysOn, list items, inline code and emphasis in every label', async () => {
    const texts = await render('state-diagram-v2/baseline/text/list-markers-and-backticks.mmd');
    expect(texts).toEqual([
      '• item',
      '<code>code</code>',
      '<b>bold</b> and <i>italic</i>',
      '• one',
      '• two',
      'C',
      'D',
      'E',
      'first line',
      'second <b>line</b>',
      '• note item',
      'a <code>note</code> in backticks',
    ]);
  });

  it('requirement: by default (D927), every label is read as markdown (bullets, inline code, tags)', async () => {
    const texts = await render('requirement/baseline/text/backticks-and-emphasis.mmd');
    expect(texts).toEqual([
      '<<Requirement>>',
      '<b>bold</b>',
      'ID: 1',
      'Text: <i>it</i>',
      '<<Requirement>>',
      '<b>strong name</b>',
      'ID: 2',
      'Text: - not a <i>bullet</i>',
      '<<Element>>',
      '<b><code>code</code></b><b> element</b>',
      'Type: sim',
    ]);
  });

  it('requirement, markdownAlwaysOn: every label is markdown, a code span is inline code (#1368)', async () => {
    const texts = await render('requirement/baseline/text/emphasis-beside-code-span.mmd');
    expect(texts).toEqual([
      '<<Requirement>>',
      '<b><i>italic</i></b><b> beside </b><b><code>**not bold**</code></b>',
      'ID: 1',
      'Text: <b>bold</b> and <code>code</code>',
      '<<Element>>',
      '<b><code>x_1</code></b><b> and bold</b>',
      'Type: <code>sim</code> <i>model</i>',
    ]);
  });

  // The fixture sets `markdownAlwaysOn: true`: every label is markdown (#1368, #1389).
  it('class with markdownAlwaysOn: every label is markdown, cardinalities as written', async () => {
    const texts = await render(
      'class-diagram/baseline/text/list-markers-backticks-and-entities.mmd'
    );
    expect(texts).toEqual([
      'uses B <i>often</i>',
      '1..*',
      '*',
      '<b>An important class</b>',
      '+run() : <code>fast</code>',
      '<b>B</b>',
      '• a note item / unknown #bogus; stays, : draws',
      '<code>code</code> in a note',
    ]);
  });

  it('class by default (D927): plain markdown of every label kind is read, with no warning (#1389)', async () => {
    const { svg, warnings } = await corpusLabels(readFileSync).svgOf(
      'class-diagram/nightly-check/label-syntax.mmd'
    );
    expect(warnings).toEqual([]);
    const texts = drawnRuns(svg);
    for (const kind of ['relation', 'note', 'namespace', '+member'])
      expect(texts).toContain(`${kind} <b>bold</b> <i>ital</i>`);
    expect(texts).toContain('+method <b>bold</b> <i>ital</i>()');
    expect(texts).toContain('<b>class bold </b><b><i>ital</i></b>');
    // Marks stay only inside code spans (bare backticks and the method's markdown string).
    expect(texts.filter((t) => t.includes('**') && !t.includes('<code>'))).toEqual([]);
  });

  it('class with markdownAlwaysOn: false: plain markdown drawn as written, markdown strings read, \\n breaks (#1389, D927)', async () => {
    const { svg, warnings } = await corpusLabels(readFileSync).svgOf(
      'class-diagram/nightly-check/label-syntax-compat.mmd'
    );
    expect(warnings.map((w) => w.code)).toEqual(['MARKDOWN_NOT_READ']);
    const texts = drawnRuns(svg);
    for (const kind of ['relation', 'note', 'namespace'])
      expect(texts).toContain(`${kind} **bold** _ital_`);
    expect(texts).toContain('+member **bold** _ital_');
    expect(texts).toContain('<b>class **bold** _ital_</b>');
    for (const kind of ['relation', 'note', 'namespace'])
      expect(texts).toContain(`${kind} <b>bold</b> <i>ital</i>`);
    expect(texts).toContain('+member <b>bold</b> <i>ital</i>');
    expect(texts).toContain('<b>class bold </b><b><i>ital</i></b>');
    for (const kind of ['relation', 'note', 'namespace', '+member'])
      expect(texts).toContain(`${kind} one / two`);
  });

  it('sequence: a written backslash-n breaks the line, as <br> does (#1368, #1400)', async () => {
    const texts = await render('sequence/baseline/text/written-backslash-n.mmd');
    expect(texts).toEqual([
      'Al / ice',
      'Al / ice',
      'B',
      'B',
      'loop',
      '[l / x]',
      'n / x',
      'm / x',
      'one / two',
      'C: / ew\\path',
    ]);
  });

  it('sequence: text output breaks at the written backslash-n (#1368, #1400)', async () => {
    const r = await textOf('sequence/baseline/text/written-backslash-n.mmd');
    for (const text of ['Al', 'ice', '[l', 'x]', 'ew\\path']) expect(r.text).toContain(text);
    for (const text of ['Al\\nice', 'm\\nx', 'n\\nx', 'l\\nx', 'C:\\new'])
      expect(r.text).not.toContain(text);
  });

  it('requirement: text output draws what the SVG draws (#1368, D927)', async () => {
    const r = await textOf('requirement/baseline/text/backticks-and-emphasis.mmd');
    for (const text of [
      ' bold ',
      'strong name',
      'Text: - not a bullet',
      'Type: sim',
      'code element',
    ])
      expect(r.text).toContain(text);
    expect(r.text).not.toContain('`**bold**`');
    expect(r.text).not.toContain('`code`');
  });
});
