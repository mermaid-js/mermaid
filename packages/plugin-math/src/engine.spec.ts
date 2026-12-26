import {
  ALLOWED_ATTRS,
  ALLOWED_TAGS,
  assertInert,
  streamWriter,
  treeWriter,
  writeFragment,
} from '@mermaid-js/core/svg';
import { describe, expect, it, vi } from 'vitest';
import { corpus, extra, katex } from '../scripts/corpus.ts';
import type { InlineBox, SvgFragment } from '@mermaid-js/core/text';
import { BLOCKED_STATEFUL_COMMANDS } from './macros.ts';
import { MathError, typeset } from './engine.ts';
import { apply, parseTransform } from './transform.ts';

const EX = 8;

function document(box: InlineBox, backing: 'stream' | 'tree' = 'stream'): string {
  const w = backing === 'stream' ? streamWriter() : treeWriter();
  w.open('svg', {
    xmlns: 'http://www.w3.org/2000/svg',
    viewBox: [0, 0, box.width, box.height],
  });
  writeFragment(w, box.node);
  w.close();
  return w.finish();
}

function glyphs(tex: string): string {
  const box = typeset(tex, { ex: EX });
  return document({ ...box, node: { tag: 'g', children: box.node.children } });
}

function leaves(node: SvgFragment): SvgFragment[] {
  const kids = (node.children ?? []).filter((c): c is SvgFragment => typeof c !== 'string');
  return kids.length ? kids.flatMap(leaves) : [node];
}

const coordinates = (d: string) => [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));

describe('typeset', () => {
  it('finds the whole corpus: 16 katex spans and 5 sequence strings', () => {
    expect(katex).toHaveLength(16);
    expect(corpus).toHaveLength(21);
  });

  it.each(corpus.map((tex) => [tex]))('typesets %s into a box of plain paths', (tex) => {
    const box = typeset(tex, { ex: EX });
    expect(box.width).toBeGreaterThan(0);
    expect(box.height).toBeGreaterThan(0);
    expect(box.baseline).toBeGreaterThanOrEqual(0);
    expect(box.baseline).toBeLessThanOrEqual(box.height);
    expect(box.node.tag).toBe('g');
    const drawn = leaves(box.node);
    expect(drawn.length).toBeGreaterThan(0);
    for (const leaf of drawn) {
      expect(leaf.tag).toBe('path');
      expect(Object.keys(leaf.attrs ?? {})).toEqual(['d']);
    }
  });

  it.each([...corpus, ...extra].map((tex) => [tex]))(
    'output of %s passes the R-SEC-2 allow-list, the same through both writer backings',
    (tex) => {
      const box = typeset(tex, { ex: EX });
      const svg = document(box);
      expect(document(box, 'tree')).toBe(svg);
      assertInert(svg);
      for (const leaf of leaves(box.node)) {
        expect(ALLOWED_TAGS.has(leaf.tag)).toBe(true);
        for (const name of Object.keys(leaf.attrs ?? {}))
          expect(ALLOWED_ATTRS.has(name)).toBe(true);
      }
      expect(svg.match(/<svg/g)).toHaveLength(1);
      expect(svg).not.toMatch(/<(use|defs|foreignObject|style|image|a)\b|style=|data-|stroke/);
    }
  );

  it.each([...corpus, ...extra].map((tex) => [tex]))(
    'draws %s inside its box: transforms applied, extenders clipped',
    (tex) => {
      const box = typeset(tex, { ex: EX });
      // Glyph outlines may overhang their advance box a little (italic letters); 1 px is plenty.
      const slack = 1;
      for (const leaf of leaves(box.node)) {
        const values = coordinates(String(leaf.attrs?.d));
        const xs = values.filter((_, i) => i % 2 === 0);
        const ys = values.filter((_, i) => i % 2 === 1);
        if (String(leaf.attrs?.d).includes('A')) continue; // arcs carry radii and flags, not points
        expect(Math.min(...xs)).toBeGreaterThanOrEqual(-slack);
        expect(Math.max(...xs)).toBeLessThanOrEqual(box.width + slack);
        expect(Math.min(...ys)).toBeGreaterThanOrEqual(-slack);
        expect(Math.max(...ys)).toBeLessThanOrEqual(box.height + slack);
      }
    }
  );

  it("sizes in MathJax's own ex: x^2 is 2.282ex × 2.025ex, 0.025ex below the baseline", () => {
    // MathJax's SVG for `x^2` says width="2.282ex" height="2.025ex" vertical-align: -0.025ex.
    for (const ex of [4, 8, 10]) {
      const box = typeset('x^2', { ex });
      expect(box.width).toBeCloseTo(2.282 * ex, 2);
      expect(box.height).toBeCloseTo(2.025 * ex, 2);
      expect(box.height - box.baseline).toBeCloseTo(0.025 * ex, 2);
    }
  });

  it('is deterministic: same bytes twice, in any order, and from a fresh engine', async () => {
    const all = [...corpus, ...extra];
    const first = all.map((tex) => document(typeset(tex, { ex: EX })));
    const reversed = [...all]
      .reverse()
      .map((tex) => document(typeset(tex, { ex: EX })))
      .reverse();
    expect(reversed).toEqual(first);
    vi.resetModules();
    const fresh = await import('./engine.ts');
    expect(fresh.typeset).not.toBe(typeset);
    expect(all.map((tex) => document(fresh.typeset(tex, { ex: EX })))).toEqual(first);
  });

  it('turns strokes into filled outlines, so a box only ever inherits its fill', () => {
    for (const tex of ['\\cancel{x}', '\\boxed{x}', '\\phase{x}', '\\enclose{circle}{x}']) {
      const plain = leaves(
        typeset(tex.replace(/\\(cancel|boxed|phase)|\\enclose\{circle\}/, ''), { ex: EX }).node
      );
      const drawn = leaves(typeset(tex, { ex: EX }).node);
      expect(drawn.length).toBeGreaterThan(plain.length);
      for (const leaf of drawn) expect(Object.keys(leaf.attrs ?? {})).toEqual(['d']);
    }
  });

  it('keeps a colour the TeX names, as a checked fill', () => {
    // As in LaTeX and KaTeX, \color switches the colour until its group ends.
    const [x, plus, y] = leaves(typeset('{\\color{red}x}+y', { ex: EX }).node);
    expect(x?.attrs?.fill).toBe('red');
    expect(plus?.attrs?.fill).toBeUndefined();
    expect(y?.attrs?.fill).toBeUndefined();
  });

  it("knows v12 KaTeX's texvc names", () => {
    const same = (a: string, b: string) => expect(glyphs(a)).toBe(glyphs(b));
    same('\\Alpha\\Reals\\empty', '\\mathrm{A}\\mathbb{R}\\emptyset');
    same('\\phase{x}', '\\enclose{phasorangle}{x}');
  });

  it.each([
    ['\\frac{a}', 'Missing argument'],
    ['\\nosuchmacro', 'Undefined control sequence \\nosuchmacro'],
    // No state between formulas: definitions are not available at all.
    ['\\def\\x{1}\\x', 'Undefined control sequence \\def'],
    ['\\gdef\\x{1}\\x', 'Undefined control sequence \\gdef'],
    ['\\let\\x=1\\x', 'Undefined control sequence \\let'],
    ['\\newcommand{\\x}{1}', 'Undefined control sequence \\newcommand'],
    ['\\renewcommand{\\x}{1}', 'Undefined control sequence \\renewcommand'],
    ['\\providecommand{\\x}{1}', 'Undefined control sequence \\providecommand'],
    // Links, classes, styles and raw HTML are not loaded.
    ['\\href{javascript:alert(1)}{x}', 'Undefined control sequence \\href'],
    ['\\style{color:red}{x}', 'Undefined control sequence \\style'],
    ['\\class{c}{x}', 'Undefined control sequence \\class'],
    // An equation tag makes MathJax lay out a full-width table; there is no width to fill.
    ['\\tag{1} x', 'MathJax gave no single SVG'],
    ['\\tag*{1} x', 'MathJax gave no single SVG'],
  ])('refuses %s with a MathError', (tex, message) => {
    expect(() => typeset(tex, { ex: EX })).toThrow(MathError);
    expect(() => typeset(tex, { ex: EX })).toThrow(message);
  });

  it('refuses stateful TeX commands so formulas never leak state (#9094, #9233, R-ARCH-6)', () => {
    const beforeSin = glyphs('\\sin x + {\\color{red}y}');
    const beforeArray = glyphs('\\begin{array}{c} a \\\\ bbb \\end{array}');

    for (const name of BLOCKED_STATEFUL_COMMANDS) {
      expect(() => typeset(`\\${name}{\\x}`, { ex: EX }), name).toThrow(MathError);
      expect(() => typeset(`\\${name}{\\x}`, { ex: EX }), name).toThrow(
        `Undefined control sequence \\${name}`
      );
    }
    expect(() => typeset('\\DeclareMathOperator*{\\sin}{HACKED} x', { ex: EX })).toThrow(
      'Undefined control sequence \\DeclareMathOperator'
    );
    expect(() => typeset('\\definecolor{red}{rgb}{0,0,1} x', { ex: EX })).toThrow(
      'Undefined control sequence \\definecolor'
    );
    expect(() => typeset('\\newcolumntype{c}{r} x', { ex: EX })).toThrow(
      'Undefined control sequence \\newcolumntype'
    );

    expect(glyphs('\\sin x + {\\color{red}y}')).toBe(beforeSin);
    expect(glyphs('\\begin{array}{c} a \\\\ bbb \\end{array}')).toBe(beforeArray);
    expect(typeset('x + y', { ex: EX }).width).toBeGreaterThan(0);
  });

  it('typesets \\fcolorbox frames as checked filled paths without emitting style or polygon (#1684)', () => {
    const cases = [
      '\\fcolorbox{red}{yellow}{x}',
      '\\fcolorbox{#ff0000}{rgb(255, 255, 0)}{x}',
      '\\fcolorbox[RGB]{255,0,0}{255,255,0}{x}',
      '\\fcolorbox{}{yellow}{x}',
      '\\fcolorbox{none}{yellow}{x}',
    ];
    for (const tex of cases) {
      const box = typeset(tex, { ex: EX });
      const svg = document(box);
      expect(document(box, 'tree'), tex).toBe(svg);
      assertInert(svg);
      expect(svg, tex).not.toMatch(/<polygon|style=|stroke/);
      expect(box.width, tex).toBeGreaterThan(0);
      expect(box.height, tex).toBeGreaterThan(0);
    }
    const fills = leaves(typeset('\\fcolorbox{red}{yellow}{x}', { ex: EX }).node).map(
      (l) => l.attrs?.fill
    );
    expect(fills).toContain('yellow');
    expect(fills.filter((f) => f === 'red')).toHaveLength(4);
    expect(() => typeset('\\fcolorbox{url(#x)}{yellow}{x}', { ex: EX })).toThrow(MathError);
    expect(() => typeset('\\fcolorbox{red}{url(#x)}{x}', { ex: EX })).toThrow(MathError);
  });

  it('typesets \\cancelto and rotated \\enclose arrows as inert paths inside their box (#1684)', () => {
    const cases = [
      '\\cancelto{0}{x}',
      '\\cancelto{\\infty}{x + y}',
      '\\cancelto{0}{\\frac{a+b}{c+d}}',
      '\\enclose{updiagonalarrow}{x}',
      '\\enclose{uparrow}{x}',
      '\\enclose{downarrow}{x}',
      '\\enclose{leftarrow}{x}',
      '\\enclose{southeastarrow}{x}',
    ];
    for (const tex of cases) {
      const box = typeset(tex, { ex: EX });
      const svg = document(box);
      expect(document(box, 'tree'), tex).toBe(svg);
      assertInert(svg);
      expect(svg, tex).not.toMatch(/transform=|style=|stroke/);
      for (const leaf of leaves(box.node)) {
        const values = coordinates(String(leaf.attrs?.d));
        const xs = values.filter((_, i) => i % 2 === 0);
        const ys = values.filter((_, i) => i % 2 === 1);
        expect(Math.min(...xs), tex).toBeGreaterThanOrEqual(-1);
        expect(Math.max(...xs), tex).toBeLessThanOrEqual(box.width + 1);
        expect(Math.min(...ys), tex).toBeGreaterThanOrEqual(-1);
        expect(Math.max(...ys), tex).toBeLessThanOrEqual(box.height + 1);
      }
    }
  });

  it('typesets v12 KaTeX commands and environments (#1683)', () => {
    const cases = [
      // Text & bold
      '\\emph{note}',
      '\\textmd{plain}',
      '\\verb|a + b|',
      '\\bm{x}',
      '\\bold{x}',
      // Extensible arrows (with and without optional subscript)
      '\\xRightarrow{f}',
      '\\xRightarrow[g]{f}',
      '\\xLeftarrow{f}',
      '\\xleftrightarrow{f}',
      '\\xLeftrightarrow{f}',
      '\\xmapsto{f}',
      '\\xhookrightarrow{f}',
      '\\xtwoheadrightarrow{f}',
      '\\xtwoheadleftarrow{f}',
      '\\xlongequal[g]{f}',
      '\\xtofrom{f}',
      '\\xrightleftharpoons{f}',
      // Over & under
      '\\overbracket{x}',
      '\\underbracket{x}',
      '\\overgroup{x}',
      '\\undergroup{x}',
      '\\utilde{x}',
      '\\overlinesegment{AB}',
      '\\underlinesegment{AB}',
      '\\Overrightarrow{AB}',
      '\\widecheck{x}',
      // Delimiters
      '\\llbracket x \\rrbracket',
      // Operator names
      '\\argmax_x \\argmin_y \\plim_n',
      '\\tg \\ctg \\cotg \\arctg \\arcctg \\ch \\sh \\th \\cth \\cosec',
      // Colon relations
      'a \\coloneqq b \\eqqcolon c \\coloneq d \\Coloneqq e \\vcentcolon f \\dblcolon g \\ratio h',
      // Symbols
      '\\pounds \\P \\copyright 90\\degree \\dag \\ddag \\lq x\\rq \\minuso \\aa \\KaTeX',
      // Lines & enclosures
      '\\sout{x} + \\angl{n}',
      // Spacing & overlap
      'a \\medspace b \\thickspace c \\raisebox{2pt}{d}',
      '\\mathclap{x} \\mathllap{y} \\mathrlap{z} \\clap{w}',
      // Environments
      '\\begin{pmatrix*}[r] -1 & 2 \\\\ 3 & -4 \\end{pmatrix*}',
      '\\begin{bmatrix*}[l] a & b \\\\ c & d \\end{bmatrix*}',
      '\\begin{dcases} \\frac{a}{b} & x > 0 \\\\ 0 & x \\le 0 \\end{dcases}',
      '\\begin{rcases} a \\\\ b \\end{rcases} = c',
      '\\begin{CD} A @>f>> B \\\\ @VVgV @VVhV \\\\ C @>k>> D \\end{CD}',
      // Equation number suppression (standalone and in align)
      'x \\notag',
      'x \\nonumber',
      '\\begin{align} x &= 1 \\notag \\\\ y &= 2 \\nonumber \\end{align}',
    ];
    for (const tex of cases) {
      const box = typeset(tex, { ex: EX });
      const svg = document(box);
      expect(document(box, 'tree'), tex).toBe(svg);
      assertInert(svg);
      expect(svg, tex).not.toMatch(/<polygon|style=|stroke/);
      expect(box.width, tex).toBeGreaterThan(0);
      expect(box.height, tex).toBeGreaterThan(0);
    }
    // Legacy KaTeX colon semantics: \coloneq is `:-`, different from \coloneqq (`:=`).
    expect(glyphs('\\coloneq')).not.toBe(glyphs('\\coloneqq'));
  });

  it('draws \\xtwoheadrightarrow with its double arrowhead, mirroring \\xtwoheadleftarrow (#9232)', () => {
    const right = typeset('\\xtwoheadrightarrow{f}', { ex: EX });
    const left = typeset('\\xtwoheadleftarrow{f}', { ex: EX });
    expect(right.height).toBeCloseTo(left.height, 2);
    const spanY = (leaf: SvgFragment) => {
      const ys = coordinates(String(leaf.attrs?.d)).filter((_, i) => i % 2 === 1);
      return Math.max(...ys) - Math.min(...ys);
    };
    const rightHead = leaves(right.node)[0]!;
    const leftHead = leaves(left.node)[0]!;
    expect(spanY(rightHead)).toBeCloseTo(spanY(leftHead), 1);
    expect(spanY(rightHead)).toBeGreaterThan(EX * 0.5);
  });

  it('draws \\Overrightarrow above its base like \\overrightarrow (#9232)', () => {
    const dbl = typeset('\\Overrightarrow{abc}', { ex: EX });
    const sgl = typeset('\\overrightarrow{abc}', { ex: EX });
    // Depth below baseline is only the base letters' tiny overshoot, not an under-arrow.
    expect(dbl.height - dbl.baseline).toBeCloseTo(sgl.height - sgl.baseline, 2);
    expect(dbl.height - dbl.baseline).toBeLessThan(1);
    // Arrow leaves sit above the base letters (smaller y in screen coordinates).
    const arrowYs = leaves(dbl.node)
      .slice(3)
      .flatMap((l) => coordinates(String(l.attrs?.d)).filter((_, i) => i % 2 === 1));
    const baseMinY = Math.min(
      ...leaves(dbl.node)
        .slice(0, 3)
        .flatMap((l) => coordinates(String(l.attrs?.d)).filter((_, i) => i % 2 === 1))
    );
    expect(Math.max(...arrowYs)).toBeLessThan(baseMinY);
  });

  it('stretches \\utilde with discrete TeX accent sizes matching \\widetilde (D933, #9232)', () => {
    const spanX = (leaf: SvgFragment) => {
      const xs = coordinates(String(leaf.attrs?.d)).filter((_, i) => i % 2 === 0);
      return Math.max(...xs) - Math.min(...xs);
    };
    const narrowUnder = typeset('\\utilde{x}', { ex: EX });
    const narrowTilde = leaves(narrowUnder.node).at(-1)!;
    // Medium (53 px) and wide (136 px) bases: matches \widetilde and caps at 1.889em (D933).
    for (const base of ['abcdef', 'abcdefghijklmno']) {
      const under = typeset(`\\utilde{${base}}`, { ex: EX });
      const over = typeset(`\\widetilde{${base}}`, { ex: EX });
      const underTilde = leaves(under.node).at(-1)!;
      const overTilde = leaves(over.node).at(-1)!;
      expect(under.width, base).toBeCloseTo(over.width, 2);
      expect(spanX(underTilde), base).toBeCloseTo(spanX(overTilde), 1);
      expect(spanX(underTilde), base).toBeGreaterThan(spanX(narrowTilde) * 2);
      expect(spanX(underTilde), base).toBeLessThan(under.width);
      const tildeYs = coordinates(String(underTilde.attrs?.d)).filter((_, i) => i % 2 === 1);
      expect(Math.min(...tildeYs), base).toBeGreaterThan(under.baseline);
    }
  });

  it('stretches \\widecheck with discrete TeX accent sizes matching inverted \\widehat (D933, #9232)', () => {
    const spanX = (leaf: SvgFragment) => {
      const xs = coordinates(String(leaf.attrs?.d)).filter((_, i) => i % 2 === 0);
      return Math.max(...xs) - Math.min(...xs);
    };
    const centerY = (leaf: SvgFragment, cx: number) => {
      const nums = coordinates(String(leaf.attrs?.d));
      let bestDist = Infinity;
      let bestY = 0;
      for (let i = 0; i + 1 < nums.length; i += 2) {
        const dist = Math.abs(nums[i]! - cx);
        if (dist < bestDist) {
          bestDist = dist;
          bestY = nums[i + 1]!;
        }
      }
      return bestY;
    };
    const narrowCheck = typeset('\\widecheck{x}', { ex: EX });
    const narrowLeaf = leaves(narrowCheck.node).at(-1)!;
    // Medium (53 px) and wide (136 px) bases: matches \widehat and caps at 1.889em (D933).
    for (const base of ['abcdef', 'abcdefghijklmno']) {
      const check = typeset(`\\widecheck{${base}}`, { ex: EX });
      const hat = typeset(`\\widehat{${base}}`, { ex: EX });
      expect(check.width, base).toBeCloseTo(hat.width, 2);
      expect(check.height, base).toBeCloseTo(hat.height, 2);
      const checkLeaf = leaves(check.node).at(-1)!;
      const hatLeaf = leaves(hat.node).at(-1)!;
      expect(spanX(checkLeaf), base).toBeCloseTo(spanX(hatLeaf), 1);
      expect(spanX(checkLeaf), base).toBeGreaterThan(spanX(narrowLeaf) * 2);
      expect(spanX(checkLeaf), base).toBeLessThan(check.width);
      // Inverted geometry: near the center x, the check dips downward (larger y) than the hat.
      expect(String(checkLeaf.attrs?.d), base).not.toBe(String(hatLeaf.attrs?.d));
      expect(centerY(checkLeaf, check.width / 2), base).toBeGreaterThan(
        centerY(hatLeaf, hat.width / 2)
      );
    }
  });

  it('typesets \\enclose{longdiv} with an inward-bowing left arc and spanning top bar (#9232)', () => {
    /** Extracts actual (x, y) vertices from an absolute path (for `A`, reads only the endpoint). */
    const pathPoints = (d: string): [number, number][] => {
      const tokens = [...d.matchAll(/[MLCQAZ]|-?\d+(?:\.\d+)?/g)].map((m) => m[0]);
      const pts: [number, number][] = [];
      let op = '';
      for (let i = 0; i < tokens.length; ) {
        const t = tokens[i]!;
        if (/^[MLCQAZ]$/.test(t)) {
          op = t;
          i++;
          continue;
        }
        if (op === 'A') {
          pts.push([Number(tokens[i + 5]), Number(tokens[i + 6])]);
          i += 7;
        } else {
          pts.push([Number(t), Number(tokens[i + 1])]);
          i += 2;
        }
      }
      return pts;
    };

    for (const tex of ['\\enclose{longdiv}{x}', '\\enclose{longdiv}{1234}']) {
      const box = typeset(tex, { ex: EX });
      const svg = document(box);
      expect(document(box, 'tree'), tex).toBe(svg);
      assertInert(svg);
      expect(svg, tex).not.toMatch(/style=|stroke/);
      const drawn = leaves(box.node);
      expect(drawn.length).toBeGreaterThan(1);
      // Every leaf — including the long-division outline containing round-cap arcs — stays inside the box.
      for (const leaf of drawn) {
        expect(leaf.tag).toBe('path');
        const pts = pathPoints(String(leaf.attrs?.d));
        expect(pts.length, tex).toBeGreaterThan(0);
        for (const [x, y] of pts) {
          expect(x, tex).toBeGreaterThanOrEqual(-1);
          expect(x, tex).toBeLessThanOrEqual(box.width + 1);
          expect(y, tex).toBeGreaterThanOrEqual(-1);
          expect(y, tex).toBeLessThanOrEqual(box.height + 1);
        }
      }
      // Content glyphs precede the enclosure outline.
      const contentPts = drawn.slice(0, -1).flatMap((l) => pathPoints(String(l.attrs?.d)));
      const contentMinX = Math.min(...contentPts.map(([x]) => x));
      const contentMaxX = Math.max(...contentPts.map(([x]) => x));
      const enclosurePts = pathPoints(String(drawn.at(-1)!.attrs?.d));
      const minY = Math.min(...enclosurePts.map(([, y]) => y));
      const maxY = Math.max(...enclosurePts.map(([, y]) => y));
      // Top horizontal bar spans across the enclosed content.
      const topBarXs = enclosurePts.filter(([, y]) => y <= minY + 2).map(([x]) => x);
      expect(Math.min(...topBarXs), tex).toBeLessThan(contentMinX);
      expect(Math.max(...topBarXs), tex).toBeGreaterThan(contentMaxX);
      // Left curved side bows inward (rightward) rather than dropping as a straight vertical chord.
      const leftSidePts = enclosurePts.filter(([x]) => x < contentMinX);
      const midY = (minY + maxY) / 2;
      const endLeftXs = leftSidePts
        .filter(([, y]) => y <= minY + 2 || y >= maxY - 2)
        .map(([x]) => x);
      const midArcXs = leftSidePts.filter(([, y]) => Math.abs(y - midY) < 2).map(([x]) => x);
      expect(midArcXs.length, tex).toBeGreaterThan(0);
      expect(Math.max(...midArcXs), tex).toBeGreaterThan(Math.max(...endLeftXs) + 1);
    }
  });

  it('draws \\overgroup and \\undergroup on short bases as snug TeX paths, not fallback text (#9232)', () => {
    for (const tex of [
      '\\overgroup{i}',
      '\\overgroup{ab}',
      '\\undergroup{i}',
      '\\undergroup{ab}',
    ]) {
      const box = typeset(tex, { ex: EX });
      const svg = document(box);
      expect(document(box, 'tree'), tex).toBe(svg);
      assertInert(svg);
      const drawn = leaves(box.node);
      expect(
        drawn.every((l) => l.tag === 'path'),
        tex
      ).toBe(true);
      expect(box.height, tex).toBeLessThan(3 * EX);
      for (const leaf of drawn) {
        const values = coordinates(String(leaf.attrs?.d));
        const xs = values.filter((_, i) => i % 2 === 0);
        const ys = values.filter((_, i) => i % 2 === 1);
        expect(Math.min(...xs), tex).toBeGreaterThanOrEqual(-1);
        expect(Math.max(...xs), tex).toBeLessThanOrEqual(box.width + 1);
        expect(Math.min(...ys), tex).toBeGreaterThanOrEqual(-1);
        expect(Math.max(...ys), tex).toBeLessThanOrEqual(box.height + 1);
      }
    }
  });

  it('draws \\KaTeX with upright roman letters rather than math italics (#9232)', () => {
    const logo = typeset('\\KaTeX', { ex: EX });
    const uprightK = typeset('\\mathrm{K}', { ex: EX });
    const italicK = typeset('K', { ex: EX });
    const spanX = (leaf: SvgFragment) => {
      const xs = coordinates(String(leaf.attrs?.d)).filter((_, i) => i % 2 === 0);
      return Math.max(...xs) - Math.min(...xs);
    };
    const logoK = leaves(logo.node)[0]!;
    expect(spanX(logoK)).toBeCloseTo(spanX(leaves(uprightK.node)[0]!), 1);
    expect(spanX(logoK)).not.toBeCloseTo(spanX(leaves(italicK.node)[0]!), 1);
  });

  it('parses rotate transforms and rejects invalid arity or unknown functions', () => {
    const rot90 = parseTransform('rotate(90)');
    expect(rot90).toBeDefined();
    const [rx, ry] = apply(rot90!, 1, 0);
    expect(rx).toBeCloseTo(0, 9);
    expect(ry).toBeCloseTo(1, 9);

    const rotPivot = parseTransform('rotate(90 10 20)');
    expect(rotPivot).toBeDefined();
    const [px, py] = apply(rotPivot!, 10, 20);
    expect(px).toBeCloseTo(10, 9);
    expect(py).toBeCloseTo(20, 9);
    const [qx, qy] = apply(rotPivot!, 11, 20);
    expect(qx).toBeCloseTo(10, 9);
    expect(qy).toBeCloseTo(21, 9);

    expect(parseTransform('rotate(90 10)')).toBeUndefined();
    expect(parseTransform('translate(1 2 3)')).toBeUndefined();
    expect(parseTransform('matrix(1 2)')).toBeUndefined();
    expect(parseTransform('skewX(15)')).toBeUndefined();
  });

  it('refuses a colour outside the allow-list', () => {
    expect(() => typeset('\\color{url(#x)}{x}', { ex: EX })).toThrow(MathError);
  });

  // A thrown colour would show the whole formula as TeX, so a word CSS does not know passes (D690).
  it('keeps a formula whose colour is misspelt', () => {
    expect(typeset('\\color{redd}{x}', { ex: EX }).width).toBeGreaterThan(0);
  });

  it('still typesets after an error', () => {
    expect(() => typeset('\\frac{a}', { ex: EX })).toThrow(MathError);
    expect(typeset('x', { ex: EX }).width).toBeGreaterThan(0);
  });

  it("sizes characters the TeX font lacks with the caller's measure, as text in px", () => {
    // MathJax's own guess is 1 math em per CJK character: 8 / 0.442 = 18.1 px at ex = 8.
    const guessed = typeset('\\text{日本}', { ex: EX, em: 16 });
    const measured = typeset('\\text{日本}', { ex: EX, em: 16, measure: () => 50 });
    expect(guessed.width).toBeCloseTo(36.2, 1);
    expect(measured.width).toBeCloseTo(50, 0);
    const text = leaves(measured.node).find((l) => l.tag === 'text');
    expect(text?.children).toEqual(['日本']);
    // Each call measures afresh: an earlier call's widths are not reused.
    expect(typeset('\\text{日本}', { ex: EX, em: 16 }).width).toBeCloseTo(36.2, 1);
  });

  it('passes italic and bold to the measure', () => {
    const seen: [string, boolean, boolean][] = [];
    typeset('\\textbf{日}', { ex: EX, em: 16, measure: (t, i, b) => (seen.push([t, i, b]), 10) });
    expect(seen).toEqual([['日', false, true]]);
  });

  it('needs a positive ex', () => {
    expect(() => typeset('x', { ex: 0 })).toThrow(RangeError);
    expect(() => typeset('x', { ex: Number.NaN })).toThrow(RangeError);
  });

  it('wraps each formula in role="math" with the TeX source as aria-label (R-A11Y-2, D932)', () => {
    const box = typeset('x^2 + y^2 = z^2', { ex: EX });
    expect(box.node.attrs).toEqual({ role: 'math', 'aria-label': 'x^2 + y^2 = z^2' });
    const svg = document(box);
    expect(svg).toContain('<g role="math" aria-label="x^2 + y^2 = z^2">');
    expect(document(box, 'tree')).toBe(svg);
    assertInert(svg);
  });

  it('normalizes whitespace in aria-label and omits ARIA attributes for blank TeX', () => {
    const multi = typeset('  x^2 +\n\ty^2  ', { ex: EX });
    expect(multi.node.attrs).toEqual({ role: 'math', 'aria-label': 'x^2 + y^2' });
    const svg = document(multi);
    expect(svg).not.toContain('&#10;');
    expect(svg).not.toContain('&#9;');
    assertInert(svg);

    const blank = typeset('   \n\t  ', { ex: EX });
    expect(blank.node.attrs).toBeUndefined();
  });

  it('escapes XML special characters in aria-label (R-SEC-2)', () => {
    const tex = 'a < b \\& "c" > d';
    const box = typeset(tex, { ex: EX });
    expect(box.node.attrs).toEqual({ role: 'math', 'aria-label': tex });
    const svg = document(box);
    expect(svg).toContain('aria-label="a &lt; b \\&amp; &quot;c&quot; &gt; d"');
    assertInert(svg);
  });

  it('marks fallback <text> leaves aria-hidden="true" so assistive tech does not read text twice', () => {
    const box = typeset('\\text{日本} + x', { ex: EX, em: 16 });
    expect(box.node.attrs).toEqual({ role: 'math', 'aria-label': '\\text{日本} + x' });
    const text = leaves(box.node).find((l) => l.tag === 'text');
    expect(text?.attrs?.['aria-hidden']).toBe('true');
    assertInert(document(box));
  });
});
