// Entity codes in the text a screen reader or a hover shows: `accTitle`, `accDescr`, tooltips and
// the name of an embedded diagram draw `#35;` and `#quot;` as their characters, as labels do
// (D563), and a name core does not know as the author wrote it (D561).
import { describe, expect, it } from 'vitest';
import { createMermaid } from './index.ts';

const svgOf = async (text: string): Promise<string> =>
  (await createMermaid().render('d', text)).svg;

/** What each `<title>` and `<desc>` of the drawing holds, as written in the markup. */
const spoken = (svg: string): string[] =>
  [...svg.matchAll(/<(title|desc)\b[^>]*>([^<]*)<\/\1>/g)].map((m) => m[2]!);

const CODES = 'PR #35;1 #quot;q#quot; #lt;b#gt; #amp;lt; #bogus;';
const SHOWN = 'PR #1 &quot;q&quot; &lt;b&gt; &amp;lt; #bogus;';

describe('entity codes in accTitle and accDescr (D561, D563)', () => {
  const TYPES: readonly (readonly [type: string, header: string, body: string])[] = [
    ['flowchart', 'flowchart LR', 'A --> B'],
    ['sequence', 'sequenceDiagram', 'A->>B: hi'],
    ['c4', 'C4Context', 'Person(a, "A")'],
    ['railroad', 'railroad-beta', 'a = terminal("b") ;'],
    // Their parsers already decode, so the text must not be decoded a second time (`#amp;lt;`).
    ['usecase', 'usecase-beta', 'A --> B'],
    ['wardley', 'wardley-beta', 'component A [0.5, 0.5]'],
  ];

  it.each(TYPES)('%s writes their characters, decoded once', async (_type, header, body) => {
    const svg = await svgOf(`${header}\naccTitle: ${CODES}\naccDescr: ${CODES}\n${body}`);
    expect(spoken(svg)).toEqual([SHOWN, SHOWN]);
  });

  it('event modeling, whose parser already decodes, writes them decoded once', async () => {
    const svg = await svgOf(`eventmodeling accTitle: ${CODES}\ntf 01 ui A`);
    expect(spoken(svg)).toEqual([SHOWN]);
  });

  it('ishikawa, named by its effect as drawn, writes them decoded once', async () => {
    expect(spoken(await svgOf(`ishikawa-beta\n  ${CODES}\n  Cause`))).toEqual([SHOWN]);
  });

  it('venn, named by its title, writes the characters it draws', async () => {
    const svg = await svgOf('venn-beta\ntitle "R#amp;D #quot;x#quot;"\nset A\nset B');
    expect(spoken(svg)).toEqual(['R&amp;D &quot;x&quot;']);
  });

  it('decodes a typed reference as labels do, but not where the type keeps it', async () => {
    const acc = 'accTitle: R&amp;D';
    expect(spoken(await svgOf(`pie\n${acc}\n"a" : 1`))).toEqual(['R&amp;D']);
    for (const kept of [
      `wardley-beta\n${acc}\ncomponent A [0.5, 0.5]`,
      `usecase-beta\n${acc}\nA --> B`,
      `json\n${acc}\n{"a": 1}`,
    ])
      expect(spoken(await svgOf(kept))).toEqual(['R&amp;amp;D']);
  });
});

describe('entity codes in tooltips (D561, D563)', () => {
  it.each([
    ['flowchart', `flowchart LR\nA --> B\nclick A "https://example.com" "${CODES}"`],
    ['class', `classDiagram\nclass A\nclick A href "https://example.com" "${CODES}"`],
    ['state', `stateDiagram-v2\nA --> B\nclick A "https://example.com" "${CODES}"`],
    ['agentflow', `agentflow-beta LR\na["A"]\nclick a "https://example.com" "${CODES}"`],
    ['c4 relation', `C4Context\nPerson(a, "A")\nPerson(b, "B")\nRel(a, b, "x", "y", "${CODES}")`],
  ])('%s writes their characters', async (_type, text) => {
    expect(spoken(await svgOf(text))).toEqual([SHOWN]);
  });
});

describe('entity codes in the name of an embedded diagram (D561, D563)', () => {
  it.each(['flowchart LR', 'stateDiagram-v2'])('%s writes their characters', async (header) => {
    const svg = await svgOf(`${header}\nmermaid X["${CODES}"] {\n  pie\n    "a" : 1\n}`);
    expect(/ aria-label="([^"]*)"/.exec(svg)?.[1]).toBe(SHOWN);
  });
});
