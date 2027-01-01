import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Mermaid } from 'mermaid';
import { REPO_ROOT } from '../corpus.ts';
import { pathPoints } from './path-bounds.ts';
import { sequenceApi } from './render-api.ts';

/**
 * What the sequence renderer draws (spec #125 T4), through the public `render()`: participant
 * symbols, arrowheads as inline paths, v12 class names, and v12's theme-name and `look`
 * branches as theme variables (D152): the palette, the shadow and `actorRadius`.
 */
let api: Mermaid;
beforeAll(async () => {
  api = sequenceApi();
});

const render = async (body: string, config = ''): Promise<string> => {
  const head = config ? `---\nconfig:\n${config}\n---\n` : '';
  return (await api.render('s', `${head}sequenceDiagram\n${body}`)).svg;
};
/** A sequence fixture's SVG (`e2e/diagrams/sequence/nightly-check`). */
const fixtureSvg = async (name: string): Promise<string> =>
  (
    await api.render(
      's',
      readFileSync(join(REPO_ROOT, 'e2e/diagrams/sequence/nightly-check', name), 'utf8')
    )
  ).svg;
const count = (svg: string, re: RegExp): number => svg.match(new RegExp(re, 'g'))?.length ?? 0;
/** The opening tag of the first element whose attributes match `re`. */
const tag = (svg: string, re: RegExp): string =>
  new RegExp(`<[a-z]+[^>]*${re.source}[^>]*>`).exec(svg)?.[0] ?? '';

describe('participants', () => {
  it('draws each kind as its own symbol, at the top and mirrored at the bottom', async () => {
    const kinds = [
      'participant',
      'actor',
      'boundary',
      'control',
      'entity',
      'database',
      'collections',
      'queue',
    ];
    const body = kinds.map((k, i) => `participant P${i}@{ "type": "${k}" }`).join('\n');
    const svg = await render(`${body}\nP0->>P1: x`);
    for (const k of kinds) expect(svg, k).toContain(`class="participant participant-${k}"`);
    expect(count(svg, /class="(actor-man )?actor-top"/)).toBe(kinds.length);
    expect(count(svg, /class="(actor-man )?actor-bottom"/)).toBe(kinds.length);
    expect(count(svg, /class="actor-man actor-top"/)).toBe(4);
    expect(count(svg, /class="actor-line"/)).toBe(kinds.length);
  });

  it('draws no bottom row without mirrorActors', async () => {
    const svg = await render('A->>B: x', '  sequence:\n    mirrorActors: false');
    expect(svg).not.toContain('actor-bottom');
  });

  it('takes the participant corner from actorRadius: v12 neo 6 in redux, classic 3', async () => {
    const rx = (svg: string): string | undefined =>
      /<rect class="actor"[^>]* rx="([\d.]+)"/.exec(svg)?.[1];
    expect(rx(await render('A->>B: x'))).toBe('6');
    expect(rx(await render('A->>B: x', '  theme: classic'))).toBe('3');
    expect(rx(await render('A->>B: x', '  themeVariables:\n    actorRadius: 10'))).toBe('10');
  });
});

describe('messages', () => {
  const heads = async (arrow: string): Promise<number> =>
    count(await render(`A${arrow}B: x`), /class="arrowhead"/);

  it('draws arrowheads as inline paths, one per v12 marker', async () => {
    expect(await heads('->>')).toBe(1);
    expect(await heads('-->>')).toBe(1);
    expect(await heads('->')).toBe(0);
    expect(await heads('-)')).toBe(1);
    expect(await heads('-x')).toBe(2); // the cross is two strokes
    expect(await heads('<<->>')).toBe(2);
    expect(await heads('-|\\')).toBe(1);
    expect(await heads('/|-')).toBe(1);
  });

  it('dashes dotted messages and classes lines as v12 did', async () => {
    const svg = await render('A->>B: solid\nB-->>A: dotted');
    expect(tag(svg, /class="messageLine0"/)).not.toContain('stroke-dasharray');
    expect(tag(svg, /class="messageLine1"/)).toContain('stroke-dasharray="3, 3"');
    expect(count(svg, /class="messageText"/)).toBe(2);
  });

  it('draws self messages as a loop and central connections as circles', async () => {
    const svg = await render('A->>A: self\nA->>()B: c');
    expect(tag(svg, /class="messageLine0"/)).toMatch(/^<path/);
    expect(count(svg, /class="centralConnection"/)).toBe(1);
  });

  it('draws sequence numbers as a badge', async () => {
    const svg = await render('autonumber 7\nA->>B: x\nB->>A: y');
    expect(count(svg, /class="sequenceNumberCircle"/)).toBe(2);
    expect(svg).toMatch(/class="sequenceNumber"[^>]*>7</);
    expect(svg).toMatch(/class="sequenceNumber"[^>]*>8</);
  });
});

describe('message label above its line (#1237, D723)', () => {
  // mermaid 12.2.0 (the oracle's dist) in Chromium, `default` theme at 16 px, measured the
  // same way: every message's last alphabetic baseline sits 10.81 px above its line.
  const V12_GAP = 10.81;
  const num = (s: string, re: RegExp): number => Number(re.exec(s)?.[1]);
  /** Each message's line y less its last baseline, in document order. */
  const gaps = (svg: string): number[] =>
    svg
      .split('<g class="message"')
      .slice(1)
      .map((g) => {
        const text = /<text class="messageText".*?<\/text>/.exec(g)?.[0] ?? '';
        const baseline = Number([...text.matchAll(/ y="([\d.]+)"/g)].at(-1)?.[1]);
        const line = g.includes('<line class="messageLine')
          ? num(g, /<line class="messageLine\d"[^>]* y1="([\d.]+)"/)
          : num(g, /<path class="messageLine\d"[^>]* d="M[\d.]+,([\d.]+)/);
        return line - baseline;
      });
  let classic: Mermaid;
  beforeAll(async () => {
    classic = sequenceApi('classic');
    await classic.render('warm', 'sequenceDiagram\n  A->>B: x');
  });
  const baselineSvg = async (name: string): Promise<string> =>
    (
      await classic.render(
        's',
        readFileSync(join(REPO_ROOT, 'e2e/diagrams/sequence/baseline', name), 'utf8')
      )
    ).svg;

  for (const name of [
    'messages/arrows.mmd',
    'messages/self-and-central.mmd',
    'text/line-breaks-and-unicode.mmd',
  ])
    it(`${name}: v12's gap under every label, within 1 px`, async () => {
      const found = gaps(await baselineSvg(name));
      expect(found.length).toBeGreaterThan(1);
      for (const gap of found) expect(Math.abs(gap - V12_GAP)).toBeLessThanOrEqual(1);
    });
});

describe('frame title and section label below their line (#1238, D723)', () => {
  // mermaid 12.2.0 (the oracle's dist) in Chromium, `default` and `redux`: the first alphabetic
  // baseline of every frame title and section label sits 18 px below the frame's top line or
  // the section's dashed line (`boxMargin + boxTextMargin + boxTextMargin / 2`, rounded).
  const V12_DROP = 18;
  const firstY = (text: string): number => Number(/ y="([\d.]+)"/.exec(text)?.[1]);
  const lineY = (g: string): number =>
    Number(/<line class="loopLine"[^>]* y1="([\d.]+)"/.exec(g)?.[1]);
  /** Each title's and section label's first baseline less the line it hangs from. */
  const drops = (svg: string): number[] =>
    svg
      .split('<g class="fragment ')
      .slice(1)
      .flatMap((frame) => {
        const [head = '', ...sections] = frame.split('<g class="loopSection"');
        const title = /<text class="loopText".*?<\/text>/.exec(head)?.[0];
        return [
          ...(title ? [firstY(title) - lineY(head)] : []),
          ...sections.flatMap((s) => {
            const label = /<text class="sectionTitle".*?<\/text>/.exec(s)?.[0];
            return label ? [firstY(label) - lineY(s)] : [];
          }),
        ];
      });

  for (const theme of ['classic', 'redux'] as const)
    for (const name of ['blocks/fragments.mmd', 'blocks/nested.mmd'])
      it(`${name}, ${theme}: v12's drop under every line, within 1 px`, async () => {
        const source = readFileSync(
          join(REPO_ROOT, 'e2e/diagrams/sequence/baseline', name),
          'utf8'
        );
        const found = drops((await sequenceApi(theme).render('s', source)).svg);
        expect(found.length).toBeGreaterThanOrEqual(4);
        for (const drop of found) expect(Math.abs(drop - V12_DROP)).toBeLessThanOrEqual(1);
      });
});

describe('notes, frames, activations, rects and boxes', () => {
  it('uses v12 class names', async () => {
    const svg = await render(
      'box Aqua Team\nparticipant A\nend\nrect rgb(200, 220, 255)\nA->>+B: x\nalt ok\nB-->>-A: y\nelse no\nB-->>-A: z\nend\nend\nNote over A,B: n'
    );
    for (const c of [
      'note',
      'noteText',
      'loopLine',
      'labelBox',
      'labelText',
      'loopText',
      'sectionTitle',
      'activation0',
      'rect',
      'box',
    ])
      expect(svg, c).toContain(`class="${c}"`);
    expect(svg).toContain('fill="rgb(200, 220, 255)"');
  });

  it('warns about a rect colour it refuses and keeps the theme fill', async () => {
    const result = await api.render('s', 'sequenceDiagram\nrect url(x)\nA->>B: x\nend');
    expect(result.warnings.map((w) => w.code)).toContain('STYLE_VALUE_DROPPED');
    expect(result.svg).not.toContain('url(x)');
    expect(tag(result.svg, /class="rect"/)).toContain('fill="var(--_rcb)"');
  });

  it('fills a colourless rect with rectBkgColor, with no stroke and no shadow, as v12 (#774)', async () => {
    const svg = await fixtureSvg('should-render-sequence-rect-with-rectbkgcolor-override.mmd');
    expect(svg).toContain('--_rcb:var(--mermaid-rectBkgColor,#ff00ff)');
    const [plain, coloured] = svg.match(/<rect class="rect"[^>]*>/g) ?? [];
    expect(plain).toContain('fill="var(--_rcb)"');
    expect(coloured).toContain('fill="rgb(191, 223, 255)"');
    for (const r of [plain, coloured]) expect(r).not.toMatch(/ (stroke|filter)=/);
  });

  it("takes the default theme's tertiary colour for a colourless rect, as v12 (#774, D656)", async () => {
    const svg = await fixtureSvg(
      'should-render-sequence-rect-with-theme-aware-default-background-default-theme.mmd'
    );
    expect(tag(svg, /class="rect"/)).toContain('fill="var(--_rcb)"');
    // The tertiary item fill, which `default` pins where v12 keeps it under an override.
    expect(svg).toContain('--_rcb:var(--mermaid-rectBkgColor,var(--_cv3))');
    expect(svg).toContain('--_cv3:var(--mermaid-canvasItemBkg3,#f9ffec)');
  });
});

describe('theme variables (D152)', () => {
  it('colours participants from the palette in redux-color only, by declaration order', async () => {
    const svg = await render('A->>B: x');
    expect(svg).toContain('data-color-id="color-0"');
    expect(svg).toContain('data-color-id="color-1"');
    const plain = await render('A->>B: x', '  theme: redux');
    expect(plain).not.toContain('data-color-id');
  });

  it('keeps an activation opaque when the palette colours borders only', async () => {
    const svg = await render('A->>+B: x\nB-->>-A: y', '  theme: redux-dark-color');
    expect(tag(svg, /class="activation0"/)).toContain('fill="var(--_mb)"');
  });

  it('writes the drop shadow in the redux themes and none in the classic ones', async () => {
    expect(await render('A->>B: x')).toContain('filter="var(--_ds)"');
    expect(await render('A->>B: x', '  theme: classic')).not.toContain('filter=');
  });

  it('reads the v12 sequence colour variables, which themeVariables override', async () => {
    const svg = await render(
      'A->>B: x',
      "  themeVariables:\n    actorBkg: '#ff0000'\n    signalColor: '#00ff00'"
    );
    expect(svg).toContain('--_ab:var(--mermaid-actorBkg,#ff0000)');
    expect(svg).toContain('--_sc:var(--mermaid-signalColor,#00ff00)');
  });
});

describe('fonts', () => {
  it('honours a set per-key font size and leaves the Mermaid font otherwise', async () => {
    const plain = await render('A->>B: x');
    expect(tag(plain, /class="messages"/)).not.toContain('font-size');
    const sized = await render('A->>B: x', '  sequence:\n    messageFontSize: 20');
    expect(tag(sized, /class="messages"/)).toContain('font-size="20"');
  });

  // D620 (#765): a top-level fontSize the author sets scales actor, message and note text.
  const ROOT_FONT = readFileSync(
    join(REPO_ROOT, 'e2e/diagrams/sequence/baseline/config/root-font-size.mmd'),
    'utf8'
  );
  const rootBody = ROOT_FONT.slice(ROOT_FONT.indexOf('sequenceDiagram\n') + 16);
  const height = (svg: string): number =>
    Number(/viewBox="[^ ]+ [^ ]+ [^ ]+ ([^"]+)"/.exec(svg)![1]);
  const sizesOf = (svg: string): string[] =>
    ['participants', 'messages', 'notes'].map(
      (c) => /font-size="([^"]+)"/.exec(tag(svg, new RegExp(`class="${c}"`)))?.[1] ?? 'theme'
    );

  it('draws actor, message and note text at a set top-level fontSize, and grows', async () => {
    const plain = await render(rootBody);
    const sized = (await api.render('s', ROOT_FONT)).svg;
    expect(sizesOf(sized)).toEqual(['24', '24', '24']);
    expect(height(sized)).toBeGreaterThan(height(plain));
    // The title keeps the theme's size, as v12 drew it.
    expect(tag(sized, /class="sequenceTitle"/)).toMatch(/^<text(?![^>]*font-size)/);
  });

  it('keeps a set sequence.*FontSize over the top-level fontSize', async () => {
    const svg = await render(rootBody, '  fontSize: 24\n  sequence:\n    messageFontSize: 12');
    expect(sizesOf(svg)).toEqual(['24', '12', '24']);
  });

  it('stays at the theme size when the top-level fontSize is unset', async () => {
    expect(sizesOf(await render(rootBody))).toEqual(['theme', 'theme', 'theme']);
  });

  it('wins over themeVariables.fontSize when both are set', async () => {
    const svg = await render(rootBody, "  fontSize: 24\n  themeVariables:\n    fontSize: '18px'");
    expect(sizesOf(svg)).toEqual(['24', '24', '24']);
  });
});

describe('review fixes (#143)', () => {
  it('paints nested activations in start order, so the inner bar is on top', async () => {
    const svg = await render('activate A\nactivate A\nA->>B: x\ndeactivate A\ndeactivate A');
    const order = [...svg.matchAll(/class="activation(\d)"/g)].map((m) => m[1]);
    expect(order).toEqual(['0', '1']);
  });

  it('moves numbered lines with central connections clear of the badge, as v12', async () => {
    const svg = await render(
      'participant A\nparticipant B\nautonumber\nB()<<->>A: y\nA/|-()B: r2\nB()/|-A: r3',
      // v12 classic numbers; neo moves a bidirectional start 3 more (messageEndGap).
      '  theme: classic'
    );
    const lines = [...svg.matchAll(/<line class="messageLine0"[^>]*>/g)].map((m) => m[0]);
    const attr = (l: string, a: string): number =>
      Number(new RegExp(` ${a}="([^"]*)"`).exec(l)![1]);
    expect(attr(lines[0]!, 'x1')).toBe(250.5);
    expect(attr(lines[1]!, 'x2')).toBe(273);
    expect([attr(lines[2]!, 'x1'), attr(lines[2]!, 'x2')]).toEqual([267.5, 85]);
  });

  it('gives a + or () activation its message id, and no data-ast', async () => {
    const svg = await render('A->>+B: x\nB-->>-A: y');
    const bar = tag(svg, /class="activation0"/);
    expect(bar).toContain('data-id="m:A&gt;B"');
    expect(bar).not.toContain('data-ast');
  });

  it('warns about a refused font family and measures in the font it draws', async () => {
    const bad = await api.render(
      's',

      '%%{init:{"sequence":{"actorFontFamily":"x;color:red","actorFontSize":20}}}%%\nsequenceDiagram\nA->>B: x'
    );
    const good = await render('A->>B: x', '  sequence:\n    actorFontSize: 20');
    expect(bad.warnings.map((w) => w.code)).toContain('STYLE_VALUE_DROPPED');
    expect(bad.svg).toBe(good);
  });

  it('gives participant labels a data-id', async () => {
    const svg = await render('A->>B: x');
    expect(svg).toMatch(/<text class="actor actor-box" data-id="A"/);
  });

  it('draws sequence numbers in the inherited font', async () => {
    const svg = await render('autonumber\nA->>B: x');
    expect(tag(svg, /class="sequenceNumber"/)).not.toContain('font-family');
  });

  it('draws no title for a fragment label that is empty once read', async () => {
    // A tag labels do not draw is text (#1440); a drawn tag with nothing in it reads as empty.
    const svg = await render('loop <b></b>\nA->>B: x\nend');
    expect(svg).not.toContain('class="loopText"');
  });
});

describe('v12 neo geometry as theme variables (#194, D152)', () => {
  const KINDS =
    'participant P\nactor A\nparticipant D@{ "type": "database" }\nparticipant C@{ "type": "collections" }\nP->>C: x';
  const lifelines = (svg: string): Record<string, number> =>
    Object.fromEntries(
      [...svg.matchAll(/class="actor-line" data-id="(\w+)"[^>]* y1="([\d.]+)"/g)].map((m) => [
        m[1]!,
        Number(m[2]),
      ])
    );
  /** The markup of one participant's group. */
  const group = (svg: string, kind: string): string => {
    const at = svg.indexOf(`class="participant participant-${kind}"`);
    const end = svg.indexOf('class="participant participant-', at + 1);
    return svg.slice(at, end < 0 ? undefined : end);
  };
  const attr = (markup: string, re: RegExp): number => Number(re.exec(markup)?.[1]);

  it('starts every lifeline at the bottom of the row in redux, per kind in classic', async () => {
    const neo = lifelines(await render(KINDS));
    expect(new Set(Object.values(neo)).size).toBe(1);
    // v12 classic: the box height 65, the stick figure 80, the database 65 + 2 × 5.
    const classic = lifelines(await render(KINDS, '  theme: classic'));
    expect(classic).toEqual({ P: 65, A: 80, D: 75, C: 65 });
  });

  it('scales the stick figure to the 44 px glyph band in redux (v12 15 × 44 / 65)', async () => {
    const r = (svg: string): number => attr(group(svg, 'actor'), /<circle[^>]* r="([\d.]+)"/);
    expect(r(await render(KINDS))).toBeCloseTo((15 * 44) / 65, 1);
    expect(r(await render(KINDS, '  theme: classic'))).toBe(15);
  });

  /** The y of every bounding point of the database's top cylinder, bulges included. */
  const cylinder = (svg: string): number[] => {
    const d = /<path[^>]* d="([^"]+)"/.exec(group(svg, 'database'))?.[1] ?? '';
    return pathPoints(d).map((p) => p.y);
  };

  it('draws the database cylinder exactly on the 44 px band in redux', async () => {
    // One-line labels make the row the band stack exactly, so the band runs from 0 to 44.
    const ys = cylinder(await render(KINDS));
    expect(Math.min(...ys)).toBeCloseTo(0, 2);
    expect(Math.max(...ys)).toBeCloseTo(44, 2);
    // Classic: width / 3 = 50 tall plus its bottom end's ry (25 / 3.5), from the box top.
    const classic = cylinder(await render(KINDS, '  theme: classic'));
    expect(Math.max(...classic) - Math.min(...classic)).toBeCloseTo(50, 1);
  });

  it('scales the round symbols, the figure and the cylinder to any band', async () => {
    const SYMBOLS =
      'participant S@{ "type": "control" }\nparticipant E@{ "type": "entity" }\nparticipant B@{ "type": "boundary" }\nparticipant D@{ "type": "database" }\nactor A\nS->>A: x';
    for (const band of [10, 20, 44, 100]) {
      const svg = await render(SYMBOLS, `  themeVariables:\n    actorGlyphBand: ${band}`);
      const lines = lifelines(svg);
      const at = `band ${band}`;
      for (const kind of ['control', 'entity', 'boundary']) {
        const g = group(svg, kind);
        const r = attr(g, /<circle[^>]* r="([\d.]+)"/);
        const cy = attr(g, /<circle[^>]* cy="([\d.]+)"/);
        // v12 neo: a 22 px circle on a 44 px band, so half the band.
        expect(r, `${at} ${kind}`).toBeCloseTo(band / 2, 1);
        // Inside the row, and clear of the label and lifeline below.
        expect(cy - r, `${at} ${kind}`).toBeGreaterThanOrEqual(-0.01);
        expect(cy + r, `${at} ${kind}`).toBeLessThan(lines.S!);
      }
      // The control's head rides on its circle and scales with it.
      const head = (/<polygon points="([^"]+)"/.exec(group(svg, 'control'))?.[1] ?? '')
        .split(/[ ,]/)
        .map(Number)
        .filter((_, i) => i % 2 === 1);
      // It rises about 10 px over the circle at band 44, so up to v12 neo's 0.11 px past the
      // viewBox's top margin (render.spec's documented tolerance), never more.
      const viewTop = Number(/viewBox="(-?[\d.]+) (-?[\d.]+)/.exec(svg)![2]);
      expect(Math.min(...head), at).toBeGreaterThanOrEqual(viewTop - 0.12);
      const ys = cylinder(svg);
      expect(Math.max(...ys) - Math.min(...ys), `${at} database`).toBeCloseTo(band, 1);
      expect(Math.min(...ys), at).toBeGreaterThanOrEqual(-0.01);
      expect(Math.max(...ys), at).toBeLessThan(lines.D!);
      const r = attr(group(svg, 'actor'), /<circle[^>]* r="([\d.]+)"/);
      expect(r, `${at} actor`).toBeCloseTo((15 * band) / 65, 1);
    }
  });

  it('draws a collections stack 6 px shorter in redux, so it stops at the lifeline', async () => {
    const heights = (svg: string, kind: string): number[] =>
      [...group(svg, kind).matchAll(/<rect[^>]* height="([\d.]+)"/g)].map((m) => Number(m[1]));
    const neo = await render(KINDS);
    const [box] = heights(neo, 'participant');
    // Top and bottom row, front and back rect each.
    expect(heights(neo, 'collections')).toEqual(Array(4).fill(box! - 6));
    const classic = await render(KINDS, '  theme: classic');
    const [classicBox] = heights(classic, 'participant');
    expect(heights(classic, 'collections')).toEqual(Array(4).fill(classicBox));
  });

  it('draws fragment label tabs 15 px taller in redux', async () => {
    const tab = (svg: string): number => {
      const pts = (/class="labelBox" points="([^"]+)"/.exec(svg)?.[1] ?? '').split(/[ ,]/);
      const ys = pts.filter((_, i) => i % 2 === 1).map(Number);
      return Math.max(...ys) - Math.min(...ys);
    };
    expect(tab(await render('loop every minute\nA->>B: x\nend'))).toBe(35);
    expect(tab(await render('loop every minute\nA->>B: x\nend', '  theme: classic'))).toBe(20);
  });

  it('stops messages 3 px further short in redux, from messageEndGap', async () => {
    const x2 = (svg: string): number => attr(tag(svg, /class="messageLine0"/), / x2="([\d.]+)"/);
    const neo = x2(await render('A->>B: x'));
    expect(x2(await render('A->>B: x', '  themeVariables:\n    messageEndGap: 0'))).toBe(neo + 3);
  });

  it('draws classic geometry in redux when the variables say so', async () => {
    const off =
      '  themeVariables:\n    actorGlyphBand: 0\n    messageEndGap: 0\n    labelBoxExtraHeight: 0\n    actorFooterPadding: 0';
    const lines = lifelines(await render(KINDS, off));
    expect(lines.A).toBe(80);
  });
});
