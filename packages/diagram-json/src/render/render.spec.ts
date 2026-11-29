import { assertInert } from '@mermaid-js/core/svg';
import { describe, expect, it } from 'vitest';
import { renderJsonForTest } from './harness.ts';

/**
 * The tracer of the JSON diagram (#1521, D793, D795): a flat object drawn as one box, through
 * the package's render harness, which runs parse → layout → render as the pipeline does and
 * also returns the model and the layout.
 */
const FLAT = [
  'json',
  '{',
  '  "name": "Apple",',
  '  "calories": 52,',
  '  "ripe": true,',
  '  "origin": null',
  '}',
].join('\n');

/** The literal colours of redux-color, the default theme (D795). */
const LITERAL = { cssVariables: false };

const all = (svg: string, re: RegExp): RegExpMatchArray[] => [...svg.matchAll(re)];
/** `[class, text]` of every `<text>` drawn, in order. */
const texts = (svg: string): [string, string][] =>
  all(svg, /<text class="([^"]*)"[^>]*>([^<]*)<\/text>/g).map((m) => [m[1]!, m[2]!]);
/** The value of `attr` on each `<text>` whose class starts with `cls`. */
const attrOf = (svg: string, cls: string, attr: string): string[] =>
  all(svg, new RegExp(`<text class="${cls}[^"]*"[^>]*? ${attr}="([^"]*)"`, 'g')).map((m) => m[1]!);

describe('a flat object is one box (#1521)', () => {
  it('draws one box with a row per key, strings without quotes', async () => {
    const { svg, warnings } = await renderJsonForTest(FLAT);
    expect(svg).toContain('class="mermaid mermaid-json"');
    expect(all(svg, /<g class="json-box"/g)).toHaveLength(1);
    expect(all(svg, /<g class="json-row"/g)).toHaveLength(4);
    expect(texts(svg)).toEqual([
      ['json-key', 'name'],
      ['json-value json-string', 'Apple'],
      ['json-key', 'calories'],
      ['json-value json-number', '52'],
      ['json-key', 'ripe'],
      ['json-value json-boolean', 'true'],
      ['json-key', 'origin'],
      ['json-value json-null', 'null'],
    ]);
    expect(warnings).toEqual([]);
    assertInert(svg);
  });

  it('aligns the keys in one column and the values in another', async () => {
    const { svg, layout } = await renderJsonForTest(FLAT);
    const keys = new Set(attrOf(svg, 'json-key', 'x'));
    const values = new Set(attrOf(svg, 'json-value', 'x'));
    expect(keys.size).toBe(1);
    expect(values.size).toBe(1);
    const [box] = layout.json!.boxes;
    // The value column starts after the widest key, `calories`, whatever key the row holds.
    const widest = Math.max(...box!.rows.map((r) => r.key!.width));
    expect(box!.rows.find((r) => r.key!.lines[0]![0]!.text === 'calories')!.key!.width).toBe(
      widest
    );
    expect(Number([...values][0]) - Number([...keys][0])).toBeGreaterThan(widest);
    // Rows stack top to bottom, none over another, all inside the box.
    const tops = box!.rows.map((r) => r.y);
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    for (const [i, row] of box!.rows.entries()) {
      expect(row.y + row.height).toBeLessThanOrEqual(box!.rows[i + 1]?.y ?? box!.height);
    }
    const placed = layout.nodes.get(box!.id)!;
    expect([placed.width, placed.height]).toEqual([box!.width, box!.height]);
  });

  it('colours each value by its type, from the json* theme variables (D795)', async () => {
    const { svg } = await renderJsonForTest(FLAT, LITERAL);
    const fill = (cls: string): string | undefined => attrOf(svg, cls, 'fill')[0];
    expect(fill('json-key')).toBe('#4b48c9');
    expect(fill('json-value json-string')).toBe('#28253d');
    expect(fill('json-value json-number')).toBe('#b4530a');
    expect(fill('json-value json-boolean')).toBe('#0b7a5c');
    expect(fill('json-value json-null')).toBe('#6b6880');
    expect(svg).toMatch(/<text class="json-value json-null"[^>]*font-style="italic"/);
    // The box: white, bordered in the first slot of the border palette.
    expect(svg).toMatch(/<rect class="json-box-outline"[^>]*fill="#ffffff"[^>]*stroke="#e879f9"/);
  });

  it('follows an author’s json* theme variables', async () => {
    const { svg } = await renderJsonForTest(FLAT, {
      cssVariables: false,
      config: { themeVariables: { jsonNumberColor: '#123456', jsonKeyColor: '#654321' } },
    });
    expect(attrOf(svg, 'json-value json-number', 'fill')).toEqual(['#123456']);
    expect(new Set(attrOf(svg, 'json-key', 'fill'))).toEqual(new Set(['#654321']));
  });

  it('heads the root with the front-matter title, and draws no header without one', async () => {
    const titled = await renderJsonForTest(`---\ntitle: Fruits\n---\n${FLAT}`, LITERAL);
    expect(texts(titled.svg)[0]).toEqual(['json-header', 'Fruits']);
    expect(titled.svg).toMatch(/<path class="json-header-bkg"[^>]*fill="#fdf4ff"/);
    const plain = await renderJsonForTest(FLAT);
    expect(plain.svg).not.toContain('json-header');
    // The header takes room: the titled box is taller, by the header's height.
    const [a] = titled.layout.json!.boxes;
    const [b] = plain.layout.json!.boxes;
    expect(a!.height - b!.height).toBeCloseTo(a!.rows[0]!.y - b!.rows[0]!.y, 6);
    expect(a!.headerHeight).toBe(a!.rows[0]!.y);
    expect(a!.height).toBeGreaterThan(b!.height);
  });

  it('draws a string as its text: escapes decoded, markup and entities left alone', async () => {
    const source = String.raw`json
{ "a": "say \"hi\" é", "b": "<b>x</b> &amp; #quot; **y**", "c": "tab\there", "": "", "d": " a  b " }`;
    const { svg, model } = await renderJsonForTest(source);
    const values = texts(svg).filter(([c]) => c.startsWith('json-value'));
    expect(values.map(([, t]) => t)).toEqual([
      'say &quot;hi&quot; é',
      '&lt;b&gt;x&lt;/b&gt; &amp;amp; #quot; **y**',
      String.raw`tab\there`,
      // An empty string draws nothing; blanks at the ends and runs of blanks are kept.
      ' a  b ',
    ]);
    expect(svg).toMatch(
      /<text class="json-value json-string"[^>]*xml:space="preserve"[^>]*> a {2}b <\/text>/
    );
    expect(svg.match(/xml:space/g)).toHaveLength(1);
    expect(model.root).toMatchObject({ type: 'object' });
    assertInert(svg);
  });

  it('writes a character a line of text cannot hold as its JSON escape', async () => {
    const source = String.raw`json
["a\nb", "\u0001\u007f", "\ud83d\ude00", "half \ud83d", "nbsp\u00a0"]`;
    const { svg } = await renderJsonForTest(source);
    expect(
      texts(svg)
        .filter(([c]) => c.startsWith('json-value'))
        .map(([, t]) => t)
    ).toEqual([
      String.raw`a\nb`,
      String.raw`\u0001\u007f`,
      '😀',
      String.raw`half \ud83d`,
      'nbsp\u00a0',
    ]);
    assertInert(svg);
  });

  it('keeps a number as written', async () => {
    const { svg } = await renderJsonForTest('json\n{ "a": 1.0, "b": -2.5e+3, "c": 0 }');
    expect(texts(svg).filter(([c]) => c.endsWith('json-number'))).toEqual([
      ['json-value json-number', '1.0'],
      ['json-value json-number', '-2.5e+3'],
      ['json-value json-number', '0'],
    ]);
  });

  it('gives every row and the box the path of its value as data-ast', async () => {
    const { svg } = await renderJsonForTest('json\n{ "a": 1, "first name": "x", "a": 2 }');
    expect(
      all(svg, /<g class="json-(?:box|row)"[^>]*data-ast="([^"]*)"/g).map((m) => m[1])
    ).toEqual(['$', 'a', '[&quot;first name&quot;]', 'a@2']);
  });

  it('honours useMaxWidth', async () => {
    const wide = await renderJsonForTest(FLAT);
    expect(wide.svg).toMatch(/<svg[^>]* width="100%"/);
    const fixed = await renderJsonForTest(FLAT, { config: { json: { useMaxWidth: false } } });
    expect(fixed.svg).toMatch(/<svg[^>]* width="\d+" height="\d+"/);
  });

  it('draws nothing but the root for a header alone', async () => {
    const { svg, layout } = await renderJsonForTest('json-beta\n');
    expect(svg).toContain('class="mermaid mermaid-json"');
    expect(svg).not.toContain('json-box');
    expect(layout.json!.boxes).toEqual([]);
  });

  it('is deterministic', async () => {
    const a = await renderJsonForTest(FLAT);
    const b = await renderJsonForTest(FLAT);
    expect(a.svg).toBe(b.svg);
  });
});

describe('invalid JSON draws nothing (#1521)', () => {
  it('throws the parse error, or with errors allowed draws an empty diagram', async () => {
    const source = 'json\n{ "a": tru, "b": 01, }';
    await expect(renderJsonForTest(source)).rejects.toThrow('json parse error: Invalid JSON: ');
    const r = await renderJsonForTest(source, { allowErrors: true });
    expect(r.rejected).toBe(true);
    expect(r.model.root).toBeUndefined();
    expect(r.svg).not.toContain('json-box');
  });
});

describe('summaries, empty values and documents that are no object (#1521)', () => {
  it('shows a nested value as a summary in its row, and an empty one inline', async () => {
    const { svg } = await renderJsonForTest(
      'json\n{ "o": { "a": 1, "b": 2 }, "one": { "a": 1 }, "l": [1, 2, 3], "e": {}, "n": [] }'
    );
    expect(texts(svg).filter(([c]) => /json-(?:summary|empty)$/.test(c))).toEqual([
      ['json-value json-summary', '{2 keys}'],
      ['json-value json-summary', '{1 key}'],
      ['json-value json-summary', '[3 items]'],
      ['json-value json-empty', '{ }'],
      ['json-value json-empty', '[ ]'],
    ]);
    // The root's rows come first; the boxes of `o` and `one` follow (#1522).
    expect(
      all(svg, /<g class="json-row" data-id="([^"]*)"/g)
        .map((m) => m[1])
        .slice(0, 5)
    ).toEqual(['o', 'one', 'l', 'e', 'n']);
  });

  it('draws a top-level array as index rows and a top-level scalar as one row with no key', async () => {
    const list = await renderJsonForTest('json\n["a", 2]');
    expect(texts(list.svg)).toEqual([
      ['json-key json-index', '0'],
      ['json-value json-string', 'a'],
      ['json-key json-index', '1'],
      ['json-value json-number', '2'],
    ]);
    const scalar = await renderJsonForTest('json\n"alone"');
    expect(texts(scalar.svg)).toEqual([['json-value json-string', 'alone']]);
  });
});
