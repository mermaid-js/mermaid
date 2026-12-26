import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assertInert } from '@mermaid-js/core/svg';
import { journey } from '@mermaid-js/diagram-journey';
import { createMermaid } from './index.ts';
import { createMermaid as createSlim } from './slim.ts';

// User journey is a first-party type (#327): `journey` goes to `@mermaid-js/diagram-journey`
// through the generated registry, between stateDiagram and quadrantChart as in v12.
const TEXT = 'journey\n  title My day\n  section Work\n    Make tea: 5: Me\n';

describe('user journeys through the public API (#327)', () => {
  it('prepares both text and SVG formats (D931)', async () => {
    const m = createMermaid();
    expect(m.supportsFormat('journey', 'svg')).toBe(true);
    expect(m.supportsFormat('journey', 'ascii')).toBe(true);
    const result = await m.render('j', TEXT, { format: 'ascii' });
    expect(m.renderSync(TEXT, { id: 'j', format: 'ascii' })).toEqual(result);
    expect(result.text).toContain('Make tea');
  });

  it('renders a journey', async () => {
    const result = await createMermaid().render('j1', TEXT);
    expect(result.diagramType).toBe('journey');
    expect(result.svg).toContain('aria-roledescription="journey"');
    expect(result.svg).toContain('class="mermaid mermaid-journey"');
    expect(result.svg).toContain('My day');
    expect(result.svg).toContain('Make tea');
    expect(result.warnings).toEqual([]);
    expect(result.width).toBeGreaterThan(0);
    assertInert(result.svg);
  });

  it('renders synchronously once prepared', async () => {
    const m = createMermaid();
    await m.prepare(TEXT);
    expect(m.renderSync(TEXT).svg).toContain('mermaid-journey');
  });

  it('fills sections from the theme: v12 forest values (#327)', async () => {
    const forest = await createMermaid().render('j', '---\nconfig:\n  theme: forest\n---\n' + TEXT);
    expect(forest.svg).toContain('#cde498');
  });

  it('reads the journey config section (useMaxWidth, leftMargin, sectionColours)', async () => {
    const m = createMermaid();
    const wide = await m.render('j', TEXT);
    expect(wide.svg).toMatch(/<svg[^>]* width="100%"/);
    const fixed = await m.render(
      'j',
      '---\nconfig:\n  journey:\n    useMaxWidth: false\n---\n' + TEXT
    );
    expect(fixed.svg).toMatch(/<svg[^>]* width="\d+(\.\d+)?"/);
    const roomy = await m.render(
      'j',
      '---\nconfig:\n  journey:\n    leftMargin: 400\n---\n' + TEXT
    );
    expect(roomy.width).toBeGreaterThan(wide.width);
    // v12 read sectionColours once at module load; a per-diagram value now applies.
    const coloured = await m.render(
      'j',
      "---\nconfig:\n  journey:\n    sectionColours: ['#b91c1c']\n---\n" + TEXT
    );
    expect(coloured.svg).toContain('#b91c1c');
    expect(wide.svg).not.toContain('#b91c1c');
  });

  it("replaces the default actor colours with an author's actorColours (#290 review)", async () => {
    const { svg } = await createMermaid().render(
      'j',
      "---\nconfig:\n  journey:\n    actorColours: ['#00f', '#f00']\n---\njourney\n  A: 5: Me, You\n"
    );
    const fills = [...svg.matchAll(/<circle class="actor-(\d+)"[^>]* fill="([^"]+)"/g)].map((m) => [
      m[1],
      m[2],
    ]);
    expect(fills.length).toBeGreaterThan(0);
    for (const [slot, fill] of fills) expect(fill).toBe(slot === '0' ? '#00f' : '#f00');
    expect(svg).not.toContain('#8FBC8F');
  });

  it('keeps the default for a length over 10000 px, never writing Infinity (#290 review)', async () => {
    const m = createMermaid();
    const plain = await m.render('j', TEXT);
    const huge = await m.render(
      'j',
      '---\nconfig:\n  journey:\n    leftMargin: 1e307\n---\n' + TEXT
    );
    expect(huge.svg).not.toContain('Infinity');
    expect(huge.svg).toBe(plain.svg);
    for (const key of ['width', 'height', 'taskMargin', 'boxTextMargin', 'diagramMarginX']) {
      const r = await m.render('j', `---\nconfig:\n  journey:\n    ${key}: 1e308\n---\n` + TEXT);
      expect(r.svg, key).toBe(plain.svg);
    }
  });

  it('warns once per refused journey length and keeps its default (#290 review)', async () => {
    const { warnings } = await createMermaid().render(
      'j',
      "---\nconfig:\n  journey:\n    leftMargin: -5\n    width: 'wide'\n    height: 20000\n    taskMargin: 60\n---\n" +
        TEXT
    );
    expect(warnings.map((w) => [w.code, w.path])).toEqual([
      ['JOURNEY_CONFIG', 'journey.leftMargin'],
      ['JOURNEY_CONFIG', 'journey.width'],
      ['JOURNEY_CONFIG', 'journey.height'],
    ]);
  });

  it('warns that sectionFills was removed, names fillType0 to fillType7 and draws as without it (#1293, D708)', async () => {
    const source = 'journey\n  section S\n    Task: 3: Me\n';
    const m = createMermaid();
    const plain = await m.render('j', source);
    const set = await m.render(
      'j',
      "---\nconfig:\n  journey:\n    sectionFills: ['#ff0000', '#00ff00']\n---\n" + source
    );
    expect(set.svg).toBe(plain.svg);
    expect(set.warnings.map((w) => [w.code, w.path])).toEqual([
      ['CONFIG_REMOVED_KEY', 'journey.sectionFills'],
    ]);
    expect(set.warnings[0]?.message).toMatch(/fillType<n>.*0 to 7/);
  });

  it("maps each task dot to its actor mention; '' draws none and legend rows carry data-id only", async () => {
    const { svg } = await createMermaid().render('j', 'journey\n  A: 5: Me, , You\n  B: 3: Me,\n');
    const dots = [
      ...svg.matchAll(/<circle class="actor-\d+" data-id="[^"]+" data-ast="([^"]+)"/g),
    ].map((m) => m[1]);
    expect(dots).toEqual(['a:Me', 'a:You', 'a:Me@2']);
    expect(svg).toContain('data-id="a:Me"');
    expect(svg).not.toMatch(/legend-entry[^>]*data-ast/);
  });

  it('titles each task dot with the legend text and gives it the legend data-id (#290 review)', async () => {
    const { svg } = await createMermaid().render(
      'j',
      'journey\n  A: 5: A#amp;B, x<br>y\n  B: 3: A#amp;B\n'
    );
    const dots = [
      ...svg.matchAll(
        /<circle class="actor-\d+" data-id="([^"]+)" data-ast="([^"]+)"[^>]*><title>([^<]*)<\/title>/g
      ),
    ].map((m) => [m[1], m[2], m[3]]);
    // The title is the plain text the legend shows (`A&B`, the break a space); the data-id
    // is the legend entry's.
    expect(dots).toEqual([
      ['a:A&amp;amp;B', 'a:A&amp;amp;B', 'A&amp;B'],
      ['a:x&lt;br&gt;y', 'a:x&lt;br%3Ey', 'x y'],
      ['a:A&amp;amp;B', 'a:A&amp;amp;B@2', 'A&amp;B'],
    ]);
    const legend = [...svg.matchAll(/<g class="legend-entry" data-id="([^"]+)"/g)].map((m) => m[1]);
    expect(legend).toEqual(['a:A&amp;amp;B', 'a:x&lt;br&gt;y']);
  });

  it('points JOURNEY_SCORE at the score alone (#3261)', async () => {
    const source = 'journey\n  title T\n  section S\n    Do it: 9: Me\n';
    const { warnings } = await createMermaid().render('j', source);
    const start = source.indexOf('9');
    expect(warnings).toMatchObject([{ code: 'JOURNEY_SCORE', range: { start, end: start + 1 } }]);
    expect(warnings[0]!.related).toBeUndefined();
  });

  it('warns once and links the other invalid scores in source order (D226, D947)', async () => {
    const source = 'journey\r\n  A: 7: Me\r\n  B: 5: Me\r\n  A: x: Me\r\n  C: -2\r\n';
    const m = createMermaid();
    const { warnings } = await m.render('j', source);
    const rangeOf = (score: string) => {
      const start = source.indexOf(score);
      return { start, end: start + score.length };
    };
    expect(warnings).toMatchObject([
      {
        code: 'JOURNEY_SCORE',
        range: rangeOf('7'),
        related: [{ range: rangeOf('x') }, { range: rangeOf('-2') }],
      },
    ]);
    expect((await m.parse(source)).warnings).toEqual(warnings);
    expect(m.renderSync(source).warnings).toEqual(warnings);
  });

  it('keeps tall labels clear of the rows below them (D615, #769)', async () => {
    const source = readFileSync(
      new URL('../../../e2e/diagrams/journey/baseline/text/tall-labels.mmd', import.meta.url),
      'utf8'
    );
    const { svg, warnings } = await createMermaid().render('j', source);
    expect(warnings).toEqual([]);
    const title = /<text class="journey-title"[^>]*>(.*?)<\/text>/s.exec(svg)![1]!;
    const baselines = [...title.matchAll(/<tspan [^>]*y="([-\d.]+)"/g)].map((m) => Number(m[1]));
    expect(baselines).toHaveLength(3);
    expect(baselines.at(-1)).toBe(25);
    const rect = /<rect x="[^"]*" y="([-\d.]+)" width="[^"]*" height="([\d.]+)"/g;
    const boxes = [...svg.matchAll(rect)].map((m) => ({
      y: Number(m[1]),
      bottom: Number(m[1]) + Number(m[2]),
    }));
    // Bands are drawn first, at v12's y 50; the tall section's band is the first.
    const band = boxes[0];
    const task = boxes.find((b) => b.y !== 50);
    expect(band!.y).toBe(50);
    expect(task!.y).toBeGreaterThanOrEqual(band!.bottom + 10);
    const arrow = Number(/class="activity-line" x1="[^"]*" y1="([\d.]+)"/.exec(svg)![1]);
    expect(arrow).toBeGreaterThan(task!.bottom + 2);
  });

  it('renders through mermaid/slim with the journey plugin passed in, alike', async () => {
    const slim = createSlim();
    await slim.registerPlugins([journey]);
    expect((await slim.render('j', TEXT)).svg).toBe((await createMermaid().render('j', TEXT)).svg);
  });
});
