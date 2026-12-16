import { describe, expect, it, vi } from 'vitest';
import { streamWriter } from '../svg/index.ts';
import {
  Style,
  inlineSpans,
  layoutLabel,
  tableMeasurer,
  type FontKey,
  type InlineSpans,
  type LabelMarkup,
  type LabelOptions,
  type MeasuredLabel,
  type Measurer,
} from './index.ts';

// Arial at 10px: a 5.56, space 2.78, x 5, - 3.33; characters outside Latin-1 (•, ◦) take the
// mean a–z advance, 4.89; CJK and emoji take one em, 10. Bold a is also 5.56.
const arial: FontKey = { family: 'Arial', size: 10, weight: 400 };
const layout = (raw: string, maxWidth = Infinity, markdown = false): MeasuredLabel =>
  layoutLabel(raw, arial, maxWidth, tableMeasurer, { markup: markdown ? 'markdown' : 'plain' });
const texts = (box: MeasuredLabel): string[] =>
  box.lines.map((line) => line.map((r) => r.text).join(''));
const runs = (box: MeasuredLabel): [string, number][][] =>
  box.lines.map((line) => line.map((r): [string, number] => [r.text, r.style]));

describe('plain labels', () => {
  it('measures a label that fits as one run on one line', () => {
    const box = layout('aaa aaa', 100);
    expect(runs(box)).toEqual([[['aaa aaa', 0]]]);
    expect(box.width).toBeCloseTo(36.14, 9);
    expect(box.lineHeight).toBeCloseTo(11.5, 9); // Arial hhea: ascent + descent + line gap
    expect(box.baseline).toBeCloseTo(9.05, 9);
    expect(box.height).toBeCloseTo(11.5, 9);
  });

  it('measures the label once on the fast path', () => {
    let calls = 0;
    const counting = {
      ...tableMeasurer,
      width: (...a: Parameters<typeof tableMeasurer.width>) => (calls++, tableMeasurer.width(...a)),
    };
    layoutLabel('  Hello World  ', arial, 200, counting);
    expect(calls).toBe(1);
  });

  it('returns an empty box for an empty label', () => {
    expect(layout('')).toMatchObject({ lines: [], width: 0, height: 0 });
  });

  it('wraps greedily at spaces only when the label overflows', () => {
    // 'aaa aaa' = 36.14, 'aaa aaa aaa' = 55.6
    const box = layout('aaa aaa aaa aaa aaa', 40);
    expect(texts(box)).toEqual(['aaa aaa', 'aaa aaa', 'aaa']);
    expect(box.width).toBeCloseTo(36.14, 9);
    expect(box.widths.map((w) => +w.toFixed(2))).toEqual([36.14, 36.14, 16.68]);
    expect(box.height).toBeCloseTo(3 * 11.5, 9);
  });

  it('splits a word wider than the box at characters so nothing overflows', () => {
    // 7 × a = 38.92 fits in 40; 8 do not.
    expect(texts(layout('aaaaaaaaaaaaaaaaaa', 40))).toEqual(['aaaaaaa', 'aaaaaaa', 'aaaa']);
  });

  it('with keepWords, keeps a word wider than the box whole on its own line', () => {
    const keep = (raw: string, markdown = false): MeasuredLabel =>
      layoutLabel(raw, arial, 40, tableMeasurer, {
        keepWords: true,
        markup: markdown ? 'markdown' : 'plain',
      });
    // 18 × a = 100.08; 'aaa aaa' = 36.14 still wraps as without the option.
    const box = keep('aaa aaaaaaaaaaaaaaaaaa aaa aaa');
    expect(texts(box)).toEqual(['aaa', 'aaaaaaaaaaaaaaaaaa', 'aaa aaa']);
    expect(box.width).toBeCloseTo(100.08, 9);
    expect(box.widths.map((w) => +w.toFixed(2))).toEqual([16.68, 100.08, 36.14]);
    expect(box.height).toBeCloseTo(3 * 11.5, 9);
    // The slow path (markup) and a word alone keep it whole too.
    expect(texts(keep('**aaaaaaaaaaaaaaaaaa**', true))).toEqual(['aaaaaaaaaaaaaaaaaa']);
    expect(keep('aaaaaaaaaaaaaaaaaa').width).toBeCloseTo(100.08, 9);
    // Words that fit wrap exactly as without the option.
    expect(keep('aaa aaa aaa aaa aaa')).toEqual(layout('aaa aaa aaa aaa aaa', 40));
  });

  it('measures each word of a wrapped label once, and a long word once per character', () => {
    const measured: string[] = [];
    const counting = {
      ...tableMeasurer,
      width: (...a: Parameters<typeof tableMeasurer.width>) => (
        measured.push(a[0]),
        tableMeasurer.width(...a)
      ),
    };
    const long = 'abcdefghij'.repeat(30);
    const box = layoutLabel(`one two three ${long} four`, arial, 40, counting);
    expect(box.lines.length).toBeGreaterThan(5);
    const repeats = measured.filter((t, i) => t.length > 1 && measured.indexOf(t) !== i);
    // Only the per-line run measure in finish repeats a string; nothing is measured per prefix.
    expect(measured.filter((t) => t.length > 1).length).toBeLessThan(box.lines.length + 10);
    expect(repeats.length).toBeLessThanOrEqual(box.lines.length);
  });

  it('breaks lines at <br> and newlines, and keeps a two-character \\n as text', () => {
    expect(texts(layout('a<br>b<BR/>c<br />d\ne\\nf'))).toEqual(['a', 'b', 'c', 'd', 'e\\nf']);
  });

  it('keeps empty lines from consecutive breaks', () => {
    expect(texts(layout('a<br><br>b'))).toEqual(['a', '', 'b']);
  });

  it('collapses runs of spaces as SVG text does', () => {
    expect(texts(layout('a   b\t c'))).toEqual(['a b c']);
  });

  it('never treats "- " or "* " as a bullet', () => {
    expect(texts(layout('- one\n* two'))).toEqual(['- one', '* two']);
  });

  it('keeps markdown markers as literal text', () => {
    expect(runs(layout('**a** _b_ `c`'))).toEqual([[['**a** _b_ `c`', 0]]]);
  });

  it('uses the base style from the options', () => {
    const box = layoutLabel('aaa', arial, Infinity, tableMeasurer, { style: Style.Italic });
    expect(runs(box)).toEqual([[['aaa', Style.Italic]]]);
  });
});

describe('wrapping (R-TEXT-8)', () => {
  it('breaks between CJK characters, which measure one em', () => {
    // 漢 = 10 each, so 4 fit in 45
    const box = layout('漢字漢字漢字', 45);
    expect(texts(box)).toEqual(['漢字漢字', '漢字']);
    expect(box.widths).toEqual([40, 20]);
  });

  it('keeps closing punctuation with the character before it (kinsoku)', () => {
    // '漢字漢。' would start the next line with '。' if broken after the fourth character.
    expect(texts(layout('漢字漢字。字', 45))).toEqual(['漢字漢', '字。字']);
  });

  it('keeps opening punctuation with the character after it (kinsoku)', () => {
    expect(texts(layout('漢字漢「字」', 45))).toEqual(['漢字漢', '「字」']);
  });

  it('measures emoji as wide and never splits a surrogate pair', () => {
    const box = layout('😀😀😀😀😀', 25);
    expect(texts(box)).toEqual(['😀😀', '😀😀', '😀']);
    expect(box.widths).toEqual([20, 20, 10]);
  });

  // D646: the zero-width space is a break opportunity but stays in the text, as in v12.
  it('breaks at a zero-width space and keeps it in the output (D646)', () => {
    // aaaa = 22.24; the zero-width space measures 0
    const broken = layout('aaaa\u200baaaa', 30);
    expect(texts(broken)).toEqual(['aaaa\u200b', 'aaaa']);
    expect(broken.widths).toEqual([22.24, 22.24]);
    const whole = layout('aaaa\u200baaaa');
    expect(texts(whole)).toEqual(['aaaa\u200baaaa']);
    expect(whole.widths).toEqual([44.48]);
    expect(texts(layout('a\u200bb'))).toEqual(['a\u200bb']);
  });

  it('keeps a zero-width space inside a styled run (D646)', () => {
    const box = layoutLabel('**a\u200bb** c', arial, Infinity, tableMeasurer, {
      markup: 'emphasis',
    });
    expect(box.lines[0]?.map((r) => r.text)).toEqual(['a\u200bb', ' c']);
  });

  it('breaks at a soft hyphen, which shows as "-" only at the break', () => {
    // 'aaaa-' = 25.57 fits 30; the whole word does not
    expect(texts(layout('aaaa\u00adaaaa', 30))).toEqual(['aaaa-', 'aaaa']);
    expect(texts(layout('aaaa\u00adaaaa'))).toEqual(['aaaaaaaa']);
    expect(texts(layout('aa\u00ad', 30))).toEqual(['aa']);
  });

  it('does not break at a soft hyphen when the rest of the word fits', () => {
    // 'x aaaa' = 30.02 fits 31 but 'x aa-' = 22.23 would fit too: the word stays whole
    expect(texts(layout('x aa\u00adaa', 31))).toEqual(['x aaaa']);
  });

  // #394: a hyphen in the text is a break opportunity (UAX #14 HY), as in v12's HTML labels.
  it('breaks after a hyphen between letters before splitting a word (#394)', () => {
    // 'aaaa-' = 25.57 fits 35, 'aaaa-a' = 31.13 would too: the break is at the hyphen
    expect(texts(layout('aaaa-aaaa', 35))).toEqual(['aaaa-', 'aaaa']);
    // 'aa aaa-' = 33.91 fits 35
    expect(texts(layout('aa aaa-aaa', 35))).toEqual(['aa aaa-', 'aaa']);
    // Every hyphen is a break; no line starts with one.
    // 'one-to-zero-' = 54.46 and 'or-one-non-' = 52.24 fit 60.
    expect(texts(layout('one-to-zero-or-one-non-identifying', 60))).toEqual([
      'one-to-zero-',
      'or-one-non-',
      'identifying',
    ]);
    // A label that fits, and the slow path, are unchanged.
    expect(texts(layout('aaaa-aaaa'))).toEqual(['aaaa-aaaa']);
    expect(texts(layout('**aaaa-aaaa**', 35, true))).toEqual(['aaaa-', 'aaaa']);
  });

  it('splits the part before a hyphen only when that part alone is too wide (#394)', () => {
    // 'aaaaaaaa-' = 47.81 does not fit 40: it is split, then 'a' follows the hyphen
    expect(texts(layout('aaaaaaaa-a', 40))).toEqual(['aaaaaaa', 'a-a']);
    const keep = layoutLabel('aaaaaaaaaa-aaaaaaaaaa', arial, 40, tableMeasurer, {
      keepWords: true,
    });
    expect(texts(keep)).toEqual(['aaaaaaaaaa-', 'aaaaaaaaaa']);
  });

  it('does not break at a hyphen before a digit, after a leading hyphen or in a run (#394)', () => {
    const keep = (raw: string): string[] =>
      texts(layoutLabel(raw, arial, 20, tableMeasurer, { keepWords: true }));
    expect(keep('2020-01-15')).toEqual(['2020-01-15']);
    expect(keep('aaaa-1')).toEqual(['aaaa-1']);
    expect(keep('-aaaa')).toEqual(['-aaaa']);
    expect(keep('aa--aa')).toEqual(['aa--aa']);
    expect(keep('aa-)')).toEqual(['aa-)']);
    expect(keep('a1-2b-cd')).toEqual(['a1-2b-', 'cd']);
  });

  it('wraps a long hyphenated word with one measure per piece', () => {
    let calls = 0;
    const counting = {
      ...tableMeasurer,
      width: (...a: Parameters<typeof tableMeasurer.width>) => (calls++, tableMeasurer.width(...a)),
    };
    const box = layoutLabel('ab-'.repeat(2000) + 'ab', arial, 40, counting);
    expect(box.lines.length).toBeGreaterThan(100);
    // One measure per piece (2001), one per drawn line, the fast-path try and a few small widths.
    expect(calls).toBeLessThan(2001 + box.lines.length + 10);
  });

  // #1452: UAX #14 punctuation break opportunities matching Chromium/Blink.
  it('breaks at UAX #14 punctuation opportunities matching Chromium (#1452)', () => {
    const keep = (raw: string, max = 35): string[] =>
      texts(layoutLabel(raw, arial, max, tableMeasurer, { keepWords: true }));
    expect(keep('really?yes')).toEqual(['really?', 'yes']);
    expect(keep('aaaa??bbbb')).toEqual(['aaaa??', 'bbbb']);
    expect(keep('loading…done')).toEqual(['loading…', 'done']);
    expect(keep('aaaa……bbbb')).toEqual(['aaaa……', 'bbbb']);
    expect(keep('2020–2025')).toEqual(['2020–', '2025']);
    expect(keep('aaaa‐bbbb')).toEqual(['aaaa‐', 'bbbb']);
    expect(keep('aaaa‒bbbb')).toEqual(['aaaa‒', 'bbbb']);
    expect(keep('hello—world')).toEqual(['hello—', 'world']);
    expect(keep('hello—world', 25)).toEqual(['hello', '—', 'world']);
    expect(keep('aaaa——bbbb', 30)).toEqual(['aaaa', '——', 'bbbb']);
    expect(keep('foo(bar)(baz)', 45)).toEqual(['foo(bar)', '(baz)']);
    expect(keep('[Server].[SupportDb]', 60)).toEqual(['[Server].', '[SupportDb]']);
    expect(keep('foo€£bar', 25)).toEqual(['foo€', '£bar']);
    expect(keep('100%€50', 25)).toEqual(['100%', '€50']);
    expect(keep('foo.€100', 25)).toEqual(['foo.', '€100']);
    expect(keep('aaaa)-=bbbb', 40)).toEqual(['aaaa)-', '=bbbb']);
  });

  it('keeps non-breaking punctuation and delimiters intact (#1452)', () => {
    const keep = (raw: string, max = 20): string[] =>
      texts(layoutLabel(raw, arial, max, tableMeasurer, { keepWords: true }));
    expect(keep('JSON/HTTPS')).toEqual(['JSON/HTTPS']);
    expect(keep('alpha/beta/gamma')).toEqual(['alpha/beta/gamma']);
    expect(keep('foo.bar.baz')).toEqual(['foo.bar.baz']);
    expect(keep('foo,bar,baz')).toEqual(['foo,bar,baz']);
    expect(keep('foo:bar;baz')).toEqual(['foo:bar;baz']);
    expect(keep('foo!bar')).toEqual(['foo!bar']);
    expect(keep('foo(bar)')).toEqual(['foo(bar)']);
    expect(keep('items[0]')).toEqual(['items[0]']);
    expect(keep('Array<Item>')).toEqual(['Array<Item>']);
    expect(keep('$$x^2$$')).toEqual(['$$x^2$$']);
    expect(keep('€100')).toEqual(['€100']);
    expect(keep('aaaa?!bbbb')).toEqual(['aaaa?!bbbb']);
    expect(keep('aaaa?)bbbb')).toEqual(['aaaa?)bbbb']);
    expect(keep('–aaaa')).toEqual(['–aaaa']);
    expect(keep('(-aaaa)')).toEqual(['(-aaaa)']);
    expect(keep('(—aaaa)', 30)).toEqual(['(—', 'aaaa)']);
  });

  it('wraps the #1452 symbol-only ER entity name instead of keeping one line', () => {
    const raw =
      "a~`!@#$^&*()-=+[]{}|/;:'" +
      '.?¡⁄™€£‹¢›∞ﬁ§‡•°ª·º‚≠±œŒ∑„®†ˇ¥Á¨ˆˆØπ∏“«»åÅßÍ∂ÎƒÏ©˙Ó∆Ô˚¬Ò…ÚæÆΩ¸≈π˛çÇ√◊∫ı˜µÂ≤¯≥˘÷¿';
    // v12's default stack, which measures with the sans table (D895).
    const font: FontKey = {
      family: 'trebuchet ms, verdana, arial, sans-serif',
      size: 16,
      weight: 400,
    };
    const box = layoutLabel(raw, font, 120, tableMeasurer, { keepWords: true });
    expect(texts(box)).toEqual([
      'a~`!@#$^&*()-',
      "=+[]{}|/;:'.?¡⁄™€",
      '£‹¢›∞ﬁ§‡•°ª·º‚≠±œŒ∑„®†ˇ¥Á¨ˆˆØπ∏“«»åÅßÍ∂ÎƒÏ©˙Ó∆Ô˚¬Ò…',
      'ÚæÆΩ¸≈π˛çÇ√◊∫ı˜µÂ≤¯≥˘÷¿',
    ]);
    expect(box.width).toBeLessThan(430);
  });
});

describe('HTML subset (R-TEXT-3)', () => {
  const B = Style.Bold;
  const I = Style.Italic;

  it('turns <b>, <strong>, <i> and <em> into style bits', () => {
    expect(runs(layout('a <b>b</b> <strong>c</strong> <i>d</i> <EM>e</EM>'))).toEqual([
      [
        ['a ', 0],
        ['b', B],
        [' ', 0],
        ['c', B],
        [' ', 0],
        ['d', I],
        [' ', 0],
        ['e', I],
      ],
    ]);
  });

  it('marks bold and italic runs for the SVG writer', () => {
    const [line] = layout('<b><i>x</i></b>').lines;
    expect(line).toEqual([{ text: 'x', style: B | I, bold: true, italic: true, width: 5.56 }]);
  });

  it('marks underlined runs from the base style for the SVG writer (#208)', () => {
    const U = Style.Underline;
    const plain = layoutLabel('x', arial, Infinity, tableMeasurer, { style: U });
    expect(plain.lines).toEqual([[{ text: 'x', style: U, underline: true, width: 5 }]]);
    const marked = layoutLabel('<b>x</b>', arial, Infinity, tableMeasurer, { style: U });
    expect(marked.lines).toEqual([
      [{ text: 'x', style: U | B, bold: true, underline: true, width: 5.56 }],
    ]);
  });

  it('nests tags: closing an inner tag keeps the outer style', () => {
    expect(runs(layout('<b>a<strong>b</strong>c</b>d'))).toEqual([
      [
        ['abc', B],
        ['d', 0],
      ],
    ]);
  });

  it('keeps an open tag across line breaks', () => {
    expect(runs(layout('<b>a<br>b</b>c'))).toEqual([
      [['a', B]],
      [
        ['b', B],
        ['c', 0],
      ],
    ]);
  });

  it('draws every other tag as written, with its attributes (#1440)', () => {
    expect(runs(layout('<span class="x">a</span> <big>b</big> <a href="x">c</a>'))).toEqual([
      [['<span class="x">a</span> <big>b</big> <a href="x">c</a>', 0]],
    ]);
  });

  // D710: the drawn tags besides bold and italic, the same in every mode.
  const U = Style.Underline;
  const S = Style.Strike;
  it.each<LabelMarkup>(['plain', 'emphasis', 'markdown'])(
    'underlines <u> and <ins>, strikes <s>, <strike> and <del> (%s)',
    (markup) => {
      const box = layoutLabel(
        '<u>a</u><ins>b</ins> <s>c</s><strike>d</strike><DEL>e</DEL>',
        arial,
        Infinity,
        tableMeasurer,
        { markup }
      );
      expect(box.lines).toEqual([
        [
          { text: 'ab', style: U, underline: true, width: 11.12 },
          { text: ' ', style: 0, width: 2.78 },
          { text: 'cde', style: S, strike: true, width: 16.12 },
        ],
      ]);
    }
  );

  it('draws underline and strike-through together', () => {
    const w = streamWriter();
    w.label(layout('<u><s>x</s></u>'), 0, 0);
    expect(w.finish()).toBe(
      '<text text-anchor="middle" xml:space="preserve"><tspan x="0" y="3.3" text-decoration="underline line-through">x</tspan></text>'
    );
  });

  it.each<LabelMarkup>(['plain', 'emphasis', 'markdown'])(
    'draws <sub> and <sup> smaller and shifted, then shifts back (%s)',
    (markup) => {
      const box = layoutLabel('H<sub>2</sub>O x<sup>2</sup>', arial, Infinity, tableMeasurer, {
        markup,
      });
      // Measured at 10 / 1.2 px; moved 0.3 em down and 0.4 em up; the line keeps its height.
      expect(texts(box)).toEqual(['H2O x2']);
      expect(box.lines[0]?.map((r) => [r.text, r.style, r.attrs])).toEqual([
        ['H', 0, undefined],
        ['2', Style.Sub, { 'font-size': 10 / 1.2, dy: 3 }],
        ['O x', 0, { dy: -3 }],
        ['2', Style.Sup, { 'font-size': 10 / 1.2, dy: -4 }],
      ]);
      expect(box.lines[0]?.[1]?.width).toBeCloseTo(5.56 / 1.2, 9);
      expect(box.height).toBe(box.lineHeight);
    }
  );

  it('draws sub- and superscript runs through the writer', () => {
    const w = streamWriter();
    w.label(layout('x<sup>2</sup>'), 0, 0);
    expect(w.finish()).toBe(
      '<text text-anchor="middle" xml:space="preserve"><tspan x="0" y="3.3">x</tspan><tspan font-size="8.33" dy="-4">2</tspan></text>'
    );
  });

  // #1440, #1368: only the drawn tags are read as tags. Every other `<…>` is drawn as written,
  // in every mode, so a label never loses text to a tag; a markdown string reads the same text.
  const MODES: LabelMarkup[] = ['plain', 'emphasis', 'markdown'];
  const shown = (raw: string, markup: LabelMarkup): [string, number][][] =>
    runs(layoutLabel(raw, arial, Infinity, tableMeasurer, { markup }));

  it.each(MODES)('draws tags it does not draw as written text (%s)', (markup) => {
    for (const raw of [
      '<img src=x onerror="alert(1)">',
      '<IMG src="a.png"/> Logo',
      '<script>alert(1)</script>',
      'a <SCRIPT type="x">1</Script > b<style>.x{}</style>c',
      '<span>s</span>',
      '<a href=x>link</a>',
      '<div>d</div><font color=red>f</font>',
      'List<T>',
      '<T>',
      '<foo bar="1">',
      'a < b > c',
      '</span>',
    ])
      expect(shown(raw, markup), raw).toEqual([[[raw, 0]]]);
  });

  it.each(MODES)('reads a drawn tag inside a tag it does not draw (%s)', (markup) => {
    expect(shown('<span><b>x</b></span>', markup)).toEqual([
      [
        ['<span>', 0],
        ['x', B],
        ['</span>', 0],
      ],
    ]);
  });

  it.each(MODES)('breaks a <script> element at <br>, as any text (%s)', (markup) => {
    expect(shown('<script>a<br>b</script>', markup)).toEqual([
      [['<script>a', 0]],
      [['b</script>', 0]],
    ]);
  });

  it('draws nothing for a <br> that does not break, and keeps the text around it', () => {
    expect(texts(layout('a</br>b<br class="x">c'))).toEqual(['abc']);
  });

  it('shows a tag in a markdown code span as written, in monospace', () => {
    expect(shown('`<img src=x>` and `<b>`', 'markdown')).toEqual([
      [
        ['<img src=x>', Style.Mono],
        [' and ', 0],
        ['<b>', Style.Mono],
      ],
    ]);
  });

  it('escapes a tag drawn as text, so no element reaches the SVG (D471)', () => {
    const w = streamWriter();
    w.label(layout('<script>alert(1)</script><img src=x onerror=alert(1)>'), 0, 0);
    const svg = w.finish();
    expect(svg).toContain(
      '&lt;script&gt;alert(1)&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;'
    );
    expect(svg).not.toMatch(/<(script|img)/i);
  });

  it('shows unknown tags and stray brackets as literal text', () => {
    expect(texts(layout('List<T> a < b <foo>'))).toEqual(['List<T> a < b <foo>']);
  });

  it('decodes HTML entities and leaves unknown ones as text', () => {
    expect(texts(layout('&lt;b&gt; &amp; &quot;q&quot; &#35; &#x41; &nbsp;x &bogus;'))).toEqual([
      '<b> & "q" # A \u00a0x &bogus;',
    ]);
  });

  it('does not read an entity-decoded tag as a tag', () => {
    expect(runs(layout('&lt;b&gt;x'))).toEqual([[['<b>x', 0]]]);
  });
});

describe('markdown strings (R-TEXT-2)', () => {
  const B = Style.Bold;
  const I = Style.Italic;
  const M = Style.Mono;
  const md = (raw: string, maxWidth = Infinity): MeasuredLabel => layout(raw, maxWidth, true);

  it('reads ** and __ as bold, * and _ as italic', () => {
    expect(runs(md('**a** __b__ *c* _d_'))).toEqual([
      [
        ['a', B],
        [' ', 0],
        ['b', B],
        [' ', 0],
        ['c', I],
        [' ', 0],
        ['d', I],
      ],
    ]);
  });

  it('nests emphasis', () => {
    expect(runs(md('**a *b* c**'))).toEqual([
      [
        ['a ', B],
        ['b', B | I],
        [' c', B],
      ],
    ]);
  });

  it('leaves unmatched markers and intra-word underscores as text', () => {
    expect(texts(md('a * b snake_case_name 2*3'))).toEqual(['a * b snake_case_name 2*3']);
  });

  it('draws inline code in monospace without reading markers inside it', () => {
    const [line] = md('run `x **y**` now').lines;
    expect(line?.map((r) => [r.text, r.style])).toEqual([
      ['run ', 0],
      ['x **y**', M],
      [' now', 0],
    ]);
    expect(line?.[1]?.attrs).toEqual({ 'font-family': 'monospace' });
    expect(line?.[1]?.width).toBeCloseTo(7 * 6, 9); // 0.6 em per character
  });

  it('honours backslash escapes', () => {
    expect(texts(md('\\*a\\* \\_b\\_'))).toEqual(['*a* _b_']);
  });

  it('breaks at newlines and <br>, dropping blank lines and common indentation', () => {
    expect(texts(md('\n    one\n\n    **two**<br/>three\n  '))).toEqual(['one', 'two', 'three']);
  });

  it('keeps emphasis local to a line', () => {
    expect(runs(md('**a\nb**'))).toEqual([[['**a', 0]], [['b**', 0]]]);
  });

  it('wraps markdown runs across styles', () => {
    // 'aaa aaa' = 36.14 fits 40
    expect(runs(md('aaa **aaa aaa** aaa', 40))).toEqual([
      [
        ['aaa ', 0],
        ['aaa', B],
      ],
      [
        ['aaa', B],
        [' aaa', 0],
      ],
    ]);
  });
});

describe('markdown bullet lists (R-TEXT-11)', () => {
  const md = (raw: string, maxWidth = Infinity): MeasuredLabel => layout(raw, maxWidth, true);
  // '• ' = 7.67 and '◦ ' = 7.67 at Arial 10px.

  it('draws "- " and "* " lines as bullets', () => {
    const box = md('Title\n- one\n* two');
    expect(texts(box)).toEqual(['Title', '• one', '• two']);
    expect(box.indents).toEqual([0, 0, 0]);
    expect(box.left).toBe(true);
    expect(md('Title').left).toBeUndefined();
  });

  it('nests one level from leading indentation with a hollow bullet', () => {
    const box = md('- one\n  - two\n    - three\n- four');
    expect(texts(box)).toEqual(['• one', '◦ two', '◦ three', '• four']);
    expect(box.indents.map((x) => +x.toFixed(2))).toEqual([0, 7.67, 7.67, 0]);
  });

  it('aligns wrapped lines to the text, not the bullet (hanging indent)', () => {
    // 'aaa aaa' = 36.14 does not fit 40 - 7.67; 'aaa' does
    const box = md('- aaa aaa aaa', 40);
    expect(texts(box)).toEqual(['• aaa', 'aaa', 'aaa']);
    expect(box.indents.map((x) => +x.toFixed(2))).toEqual([0, 7.67, 7.67]);
    expect(box.widths.map((x) => +x.toFixed(2))).toEqual([24.35, 24.35, 24.35]);
    expect(box.width).toBeLessThanOrEqual(40);
  });

  it('applies emphasis inside bullet items', () => {
    expect(runs(md('- **a**'))).toEqual([
      [
        ['• ', 0],
        ['a', Style.Bold],
      ],
    ]);
  });

  it('reads a one-line markdown string as a bullet item', () => {
    expect(texts(md('- one'))).toEqual(['• one']);
  });

  it('measures nesting after removing the indentation all lines share', () => {
    expect(texts(md('\n    - one\n    - two\n      - three\n  '))).toEqual([
      '• one',
      '• two',
      '◦ three',
    ]);
  });

  it('needs a space after the marker', () => {
    expect(texts(md('-one\n*two*'))).toEqual(['-one', 'two']);
  });
});

describe('label modes (D562)', () => {
  const SOURCE = '- **b** _i_ `c` \\*';
  const mode = (markup?: LabelMarkup, raw = SOURCE): MeasuredLabel =>
    layoutLabel(raw, arial, Infinity, tableMeasurer, { markup });

  it('plain, the default, draws emphasis markers, backticks and a leading dash as written', () => {
    expect(runs(mode())).toEqual([[[SOURCE, 0]]]);
    expect(runs(mode('plain'))).toEqual([[[SOURCE, 0]]]);
    expect(mode('plain').left).toBeUndefined();
  });

  it('emphasis styles ** * __ _ and leaves bullets, inline code and escapes as written', () => {
    const box = mode('emphasis');
    expect(runs(box)).toEqual([
      [
        ['- ', 0],
        ['b', Style.Bold],
        [' ', 0],
        ['i', Style.Italic],
        [' `c` \\*', 0],
      ],
    ]);
    expect(box.left).toBeUndefined();
    expect(runs(mode('emphasis', '__b__ *i*'))).toEqual([
      [
        ['b', Style.Bold],
        [' ', 0],
        ['i', Style.Italic],
      ],
    ]);
  });

  it('emphasis breaks lines as a plain label does', () => {
    expect(texts(mode('emphasis', 'a\n*b*<br>c'))).toEqual(['a', 'b', 'c']);
  });

  it('markdown adds bullets, inline code and backslash escapes', () => {
    const box = mode('markdown');
    expect(runs(box)).toEqual([
      [
        ['• ', 0],
        ['b', Style.Bold],
        [' ', 0],
        ['i', Style.Italic],
        [' ', 0],
        ['c', Style.Mono],
        [' *', 0],
      ],
    ]);
    expect(box.left).toBe(true);
  });
});

describe('written line breaks (D797)', () => {
  const written = (raw: string, options: LabelOptions): string[] =>
    texts(layoutLabel(raw, arial, Infinity, tableMeasurer, options));

  it('keeps a written \\n as text in plain and emphasis labels: the handler reads it', () => {
    expect(written('a\\nb', {})).toEqual(['a\\nb']);
    expect(written('*a*\\nb', { markup: 'emphasis' })).toEqual(['a\\nb']);
  });

  it('breaks at <br> and at a newline', () => {
    expect(written('a\\nb<br/>c\nd\r\ne\rf', {})).toEqual(['a\\nb', 'c', 'd', 'e', 'f']);
  });
});

describe('plain-label wrapper', () => {
  // Wrapped plain labels take a one-pass wrapper; `<i></i>` draws nothing but sends the same
  // text down the general path, which is the reference. Labels that fit never reach either.
  const random = (seed: number) => (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const CHARS = [
    ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
    ...'aeiou etn', // common letters, more often
    ...'-+=/|~^%$#@\'"?!.,:;()[]{}', // ASCII punctuation, kinsoku opening and closing included
    ...'漢字中文日本語かなカナ', // CJK
    ...'「」『』（）［］【】《》〈〉', // CJK brackets: opening, closing
    ...'。、，．：；！？ー…‥・っャ', // closing punctuation, CJK and not
    ...'한국어éüßñ', // Hangul (no CJK breaks) and Latin-1
    '\u0301', // combining mark: zero width
    '\u200d', // ZWJ
    '\u0001', // control: zero width
    '😀',
    '👩\u200d💻',
    '🇸🇪', // emoji sequences (D895): a flag, half of one, a keycap, a skin tone
    '🇳',
    '1️⃣',
    '👋🏽',
    '\ufdd0', // the inline-box placeholder, plain text without boxes
  ];
  const word = (rnd: () => number): string => {
    const long = rnd() < 0.1;
    const n = long ? 10 + Math.floor(rnd() * 40) : 1 + Math.floor(rnd() * 8);
    let w = '';
    for (let i = 0; i < n; i++) w += CHARS[Math.floor(rnd() * CHARS.length)];
    return w;
  };
  const sentence = (rnd: () => number): string => {
    const words: string[] = [];
    const n = 1 + Math.floor(rnd() * 12);
    for (let i = 0; i < n; i++) words.push(word(rnd));
    return words.join(' ').trim();
  };
  // Hyphenated words (#394): letters, digits and hyphens, hyphens leading, trailing, in runs and
  // before digits, CJK and closing punctuation, and words longer than the line.
  const HYPHENATED = [...'aeioustnrlAZ', ...'019', ...'---', ...'漢かー)。.é😀', '́'];
  const hyphenated = (rnd: () => number): string => {
    const words: string[] = [];
    const n = 1 + Math.floor(rnd() * 8);
    for (let i = 0; i < n; i++) {
      const m = rnd() < 0.15 ? 15 + Math.floor(rnd() * 40) : 1 + Math.floor(rnd() * 12);
      let w = '';
      for (let j = 0; j < m; j++) w += HYPHENATED[Math.floor(rnd() * HYPHENATED.length)];
      words.push(w);
    }
    return words.join(' ').trim();
  };
  // Punctuated words (#1452): UAX #14 break opportunities and non-starters across plain and
  // general paths.
  const PUNCTUATED = [...'aeiostnr01', ...'--??……––——‐‒', ...'()[]{}.!/,:;=$%€£¥¡¿', ...'漢ー)。'];
  const punctuated = (rnd: () => number): string => {
    const words: string[] = [];
    const n = 1 + Math.floor(rnd() * 6);
    for (let i = 0; i < n; i++) {
      const m = rnd() < 0.2 ? 12 + Math.floor(rnd() * 30) : 1 + Math.floor(rnd() * 10);
      let w = '';
      for (let j = 0; j < m; j++) w += PUNCTUATED[Math.floor(rnd() * PUNCTUATED.length)];
      words.push(w);
    }
    return words.join(' ').trim();
  };
  // The v12 theme stacks: Trebuchet MS and Verdana measure with the sans table (D895).
  const FONTS: FontKey[] = [
    arial,
    { family: '"trebuchet ms", verdana, arial, sans-serif', size: 14, weight: 400 },
    { family: 'verdana', size: 18.666666666666664, weight: 700 },
    { family: 'Unknown Sans', size: 13, weight: 400 },
    { family: 'arial', size: 0, weight: 400 },
  ];
  const STYLES = [
    0,
    Style.Bold,
    Style.Mono,
    Style.Sub,
    Style.Bold | Style.Italic | Style.Underline,
  ];
  const PLAIN = /^[^<&*_`\\\n\r\t\u00ad\u200b]*$/;
  const MODES: readonly LabelMarkup[] = ['plain', 'emphasis', 'markdown'];
  const BULLET = /^[-*] +(?=\S)/;

  // Deep equality with Object.is on numbers (-0, NaN), cheaper than `expect` per case.
  const same = (a: unknown, b: unknown): boolean => {
    if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) {
      return Object.is(a, b);
    }
    const ka = Object.keys(a);
    if (ka.length !== Object.keys(b).length) return false;
    return ka.every(
      (k) =>
        Object.hasOwn(b, k) &&
        same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])
    );
  };

  const differential = (
    measurer: Measurer,
    seed: number,
    count: number,
    generate = sentence
  ): number => {
    const rnd = random(seed);
    let compared = 0;
    for (let k = 0; k < count; k++) {
      const text = generate(rnd);
      if (text === '' || !PLAIN.test(text) || text.includes('  ')) continue;
      const font = FONTS[Math.floor(rnd() * FONTS.length)] as FontKey;
      const style = STYLES[Math.floor(rnd() * STYLES.length)] as number;
      const maxes = [-1, 0, rnd() * 20, 5 + rnd() * 60, 20 + rnd() * 200, NaN];
      for (const max of maxes) {
        if (measurer.width(text, font, style) <= max) continue;
        for (const keepWords of [false, true]) {
          for (const markup of MODES) {
            // A markdown bullet item is not plain (and `<i></i>` would hide its marker).
            if (markup === 'markdown' && BULLET.test(text)) continue;
            const options: LabelOptions = { style, keepWords, markup };
            const plain = layoutLabel(text, font, max, measurer, options);
            const general = layoutLabel(`<i></i>${text}`, font, max, measurer, options);
            if (!same(plain, general)) {
              const at = JSON.stringify({ text, font, style, max, keepWords, markup });
              expect(plain, at).toStrictEqual(general);
            }
            compared++;
          }
        }
      }
    }
    return compared;
  };

  it('lays out generated plain labels exactly as the general path, with the table measurer', () => {
    expect(differential(tableMeasurer, 1, 3000)).toBeGreaterThan(40000);
  }, 60_000);

  it('lays out generated plain labels exactly as the general path, with any other measurer', () => {
    // Not additive, so a line's width is not the sum of its words': it must be measured.
    const lumpy: Measurer = {
      id: 'lumpy',
      width: (text, font, style) => {
        let h = style * 7;
        for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 1009;
        return text.length ** 1.1 * font.size * 0.47 + h / 997;
      },
      metrics: (font) => tableMeasurer.metrics(font),
    };
    expect(differential(lumpy, 2, 1500)).toBeGreaterThan(20000);
  }, 60_000);

  it('breaks generated hyphenated labels exactly as the general path (#394)', () => {
    const lumpy: Measurer = {
      id: 'lumpy',
      width: (text, font, style) => text.length ** 1.1 * font.size * 0.47 + (style % 3) / 7,
      metrics: (font) => tableMeasurer.metrics(font),
    };
    expect(differential(tableMeasurer, 3, 3000, hyphenated)).toBeGreaterThan(40000);
    expect(differential(lumpy, 4, 1500, hyphenated)).toBeGreaterThan(20000);
  }, 60_000);

  it('breaks generated punctuated labels exactly as the general path (#1452)', () => {
    const lumpy: Measurer = {
      id: 'lumpy',
      width: (text, font, style) => text.length ** 1.1 * font.size * 0.47 + (style % 3) / 7,
      metrics: (font) => tableMeasurer.metrics(font),
    };
    expect(differential(tableMeasurer, 9, 2000, punctuated)).toBeGreaterThan(25000);
    expect(differential(lumpy, 10, 1000, punctuated)).toBeGreaterThan(12000);
  }, 60_000);

  it('breaks hyphenated plain labels at several widths as the general path (#394)', () => {
    const labels = [
      'subcontainer-sibling',
      'one-to-zero-or-one-non-identifying relationship',
      'aaaa-aaaa aa aaa-aaa aaaaaaaa-a',
      '2020-01-15 a1-2b-cd -aaaa aa--aa aa-) aaaa-1',
      'state-of-the-art e-mail re-enter co-op x-ray',
      'ab-'.repeat(60) + 'ab',
      'Pneumonoultramicroscopicsilicovolcanoconiosis-is-a-very-long-word ok',
      'well-known 漢字-かな ab-ー cd-。ef',
    ];
    for (const text of labels) {
      for (let max = 0; max <= 160; max += 4) {
        for (const keepWords of [false, true]) {
          const options = { keepWords };
          expect(
            layoutLabel(text, arial, max, tableMeasurer, options),
            JSON.stringify({ text, max, keepWords })
          ).toStrictEqual(layoutLabel(`<i></i>${text}`, arial, max, tableMeasurer, options));
        }
      }
    }
  });

  it('measures a wrapped hyphenated plain label once through the table measurer', () => {
    const width = vi.spyOn(tableMeasurer, 'width');
    try {
      const box = layoutLabel('one-to-zero-or-one-non-identifying', arial, 60, tableMeasurer);
      expect(box.lines.map((l) => l.map((r) => r.text).join(''))).toEqual([
        'one-to-zero-',
        'or-one-non-',
        'identifying',
      ]);
      expect(width).toHaveBeenCalledTimes(1);
    } finally {
      width.mockRestore();
    }
  });

  it('measures a wrapped plain label once through the table measurer', () => {
    const width = vi.spyOn(tableMeasurer, 'width');
    try {
      const long = 'abcdefghij'.repeat(30);
      const box = layoutLabel(`one two three ${long} four 漢字。漢字`, arial, 40, tableMeasurer);
      expect(box.lines.length).toBeGreaterThan(5);
      expect(width).toHaveBeenCalledTimes(1);
    } finally {
      width.mockRestore();
    }
  });

  it('leaves labels with other white space to the general path', () => {
    const box = layout('aaa\u00a0aaa aaa\u3000aaa aaa', 40);
    expect(box).toStrictEqual(layout('<i></i>aaa\u00a0aaa aaa\u3000aaa aaa', 40));
  });

  // Labels whose only markup is explicit breaks: each source line is plain once trimmed, and is
  // laid out as a plain label. Breaks as `plainLines` splits at with white space around them,
  // runs of spaces and tabs in them, and some for the general path: spellings it does not split
  // at (a tag dropped as markup, or text) and other white space. A written `\n` (or `\N`) is
  // text: the label handler, not the layout, makes it a break (D797).
  const BREAKS = [
    ...['<br>', '<br/>', '<br />', '<BR>', '<Br  />', '<bR\t/>', '<br\n>', '<br\r\n/>'],
    ...['\\n', '\\N', '\n', '\r\n', '\r', '\n\r', '\\n\\n', '<br><br>', '\\\\n'],
  ];
  const NOT_BREAKS = [
    '<br/ >',
    '<br class="x">',
    '<br>>',
    '<<br>',
    '<\\n>',
    '\\ n',
    '</br>',
    '<hr>',
  ];
  const AROUND = ['', '', '', ' ', ' ', '  ', '\t', ' \t '];
  const NOT_AROUND = ['\u00a0', '\u3000 ', '&#32;', '\u00ad'];
  const spaced = (rnd: () => number): string =>
    sentence(rnd).replace(/ /g, () => (rnd() < 0.5 ? ' ' : ' \t  '));
  // `*`, `_`, backticks and backslashes: text in a plain label; `*` and `_` are emphasis in an
  // emphasis label, which then takes the general path.
  const MARKS = ['*', '_', '`', '\\', '**', '__', '\\*', '\\\\', '`a`', '*a*', '_a_', 'a_b'];
  const marked = (rnd: () => number): string =>
    sentence(rnd).replace(/ |$/g, (s) =>
      rnd() < 0.3 ? MARKS[Math.floor(rnd() * MARKS.length)] + s : s
    );
  const LINES = [sentence, sentence, hyphenated, spaced, marked, () => '', () => ' '];
  const broken = (rnd: () => number): string => {
    const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)] as T;
    const around = (): string => pick(rnd() < 0.03 ? NOT_AROUND : AROUND);
    const br = (): string => around() + pick(rnd() < 0.03 ? NOT_BREAKS : BREAKS) + around();
    const n = 2 + Math.floor(rnd() * 4);
    let text = rnd() < 0.2 ? br() : '';
    for (let i = 0; i < n; i++) text += (i > 0 ? br() : '') + pick(LINES)(rnd);
    return rnd() < 0.2 ? text + br() : text;
  };
  // The modes a label with breaks can take the plain path in.
  const BREAK_MODES: readonly LabelMarkup[] = ['plain', 'emphasis'];
  const differentialBreaks = (
    measurer: Measurer,
    seed: number,
    count: number,
    generate = broken
  ): number => {
    const rnd = random(seed);
    let compared = 0;
    for (let k = 0; k < count; k++) {
      const text = generate(rnd);
      // Trimmed, a label may be empty (an empty box, where `<i></i>` is an empty line) or
      // plain (measured once where it fits).
      const trimmed = text.trim();
      if (trimmed === '' || (PLAIN.test(trimmed) && !trimmed.includes('  '))) continue;
      const font = FONTS[Math.floor(rnd() * FONTS.length)] as FontKey;
      const style = STYLES[Math.floor(rnd() * STYLES.length)] as number;
      const maxes = [-1, 0, rnd() * 20, 5 + rnd() * 60, 20 + rnd() * 200, NaN, Infinity];
      for (const max of maxes) {
        // Not markdown: a markdown string with breaks takes the general path, where `<i></i>`
        // would keep a line that markdown drops as blank. `<i></i>` goes before the trimmed text,
        // since the label is trimmed before it is split into lines.
        for (const keepWords of [false, true]) {
          for (const markup of BREAK_MODES) {
            const options: LabelOptions = { style, keepWords, markup };
            const fast = layoutLabel(text, font, max, measurer, options);
            const general = layoutLabel(`<i></i>${text.trim()}`, font, max, measurer, options);
            if (!same(fast, general)) {
              const at = JSON.stringify({
                text,
                font,
                style,
                max,
                keepWords,
                markup,
              });
              expect(fast, at).toStrictEqual(general);
            }
            compared++;
          }
        }
      }
    }
    return compared;
  };

  it('lays out generated labels with breaks exactly as the general path', () => {
    const lumpy: Measurer = {
      id: 'lumpy',
      width: (text, font, style) => {
        let h = style * 7;
        for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 1009;
        return text.length ** 1.1 * font.size * 0.47 + h / 997;
      },
      metrics: (font) => tableMeasurer.metrics(font),
    };
    expect(differentialBreaks(tableMeasurer, 5, 1500)).toBeGreaterThan(35000);
    expect(differentialBreaks(lumpy, 6, 750)).toBeGreaterThan(17500);
    // Without breaks: labels with `*`, `_`, backticks and backslashes.
    expect(differentialBreaks(tableMeasurer, 7, 750, marked)).toBeGreaterThan(15000);
    expect(differentialBreaks(lumpy, 8, 500, marked)).toBeGreaterThan(8000);
  }, 60_000);

  it('lays out labels with breaks at several widths as the general path', () => {
    const labels = [
      'a<br>b',
      '<br>',
      '<br><br>',
      '\\n',
      '<br>aaa aaa aaa<br>',
      'aaa  <BR/>   aaa aaa aaa\\n\\n aaa-aaa aaa\t<br />\taaa',
      'aaa aaa\r\n\r\naaa aaa\raaa\n\naaa',
      'well-known<br>one-to-zero-or-one-non-identifying relationship',
      'ab-'.repeat(30) + '<br/>' + 'abcdefghij'.repeat(10) + ' x',
      '\u6f22\u5b57\u3002\u6f22\u5b57<br>\u300c\u6f22\u5b57\u300d aaa',
      'aaa\u00a0<br>aaa',
      'aaa<br>a&amp;b',
      'aaa<br class="x">aaa aaa',
      'aaa  aaa\taaa aaa \t aaa',
      'a*b* __c__ `d` e\\f snake_case<br>**x** \\* _',
      'a `b` c\\d\\ne<br>f\\Ng',
      'aaa<script>x<br>y</script>bbb<br>ccc',
      'aaa<style>x</style><br>bbb',
    ];
    for (const text of labels) {
      for (let max = 0; max <= 120; max += 4) {
        for (const keepWords of [false, true]) {
          for (const markup of BREAK_MODES) {
            const options: LabelOptions = { keepWords, markup };
            expect(
              layoutLabel(text, arial, max, tableMeasurer, options),
              JSON.stringify({ text, max, keepWords, markup })
            ).toStrictEqual(
              layoutLabel(`<i></i>${text.trim()}`, arial, max, tableMeasurer, options)
            );
          }
        }
      }
    }
  });

  it('lays out a label with breaks without calling the table measurer', () => {
    const width = vi.spyOn(tableMeasurer, 'width');
    try {
      const text = '  one two <br/>  \nthree-four-five six\nseven  ';
      const box = layoutLabel(text, arial, 40, tableMeasurer);
      expect(texts(box)).toEqual(['one two', '', 'three-', 'four-five', 'six', 'seven']);
      expect(box.widths[1]).toBe(0);
      // In an emphasis label a backtick and a backslash are text, and so is a written `\n`.
      const options: LabelOptions = { markup: 'emphasis' };
      const kept = layoutLabel('a `b` c\\nd <br> e', arial, Infinity, tableMeasurer, options);
      expect(texts(kept)).toEqual(['a `b` c\\nd', 'e']);
      // The lines are measured by the table directly.
      expect(width).not.toHaveBeenCalled();
    } finally {
      width.mockRestore();
    }
  });
});

describe('drawing with SvgWriter.label()', () => {
  it('draws a laid-out label as styled tspans', () => {
    const w = streamWriter();
    w.label(layout('a <b>b</b>'), 0, 0);
    expect(w.finish()).toBe(
      '<text text-anchor="middle" xml:space="preserve"><tspan x="0" y="3.3">a </tspan><tspan font-weight="bold">b</tspan></text>'
    );
  });

  it('draws bullet items left-aligned with a hanging indent', () => {
    const w = streamWriter();
    w.label(layout('- aaa aaa', 30, true), 0, 0);
    // width 24.35, lines 11.5 apart, baseline 9.05 below the top (-11.5)
    expect(w.finish()).toBe(
      '<text text-anchor="start" xml:space="preserve"><tspan x="-12.17" y="-2.45">• aaa</tspan><tspan x="-4.51" y="9.05">aaa</tspan></text>'
    );
  });
});

describe('review regressions (B6, C1, C2)', () => {
  it('B6: falls back to plain mode for an unknown markup value without throwing', () => {
    for (const unknown of ['bogus', 'toString'] as unknown as LabelMarkup[]) {
      const broken = layoutLabel('a<br>b', arial, 100, tableMeasurer, { markup: unknown });
      expect(texts(broken)).toEqual(['a', 'b']);
      const tagged = layoutLabel('a <b>b</b> *c*', arial, 100, tableMeasurer, { markup: unknown });
      expect(runs(tagged)).toEqual([
        [
          ['a ', 0],
          ['b', Style.Bold],
          [' *c*', 0],
        ],
      ]);
    }
  });

  it('B6: consults spans.label independently of spans.boxer', () => {
    const labelFn = vi.fn(() => ({
      source: '\ufdd0',
      boxes: [
        {
          kind: 'box' as const,
          text: 'hello',
          width: 42,
          height: 18,
          baseline: 14,
          node: { tag: 'rect' as const, attrs: { width: 42, height: 18 } },
        },
      ],
    }));
    const customSpans: InlineSpans = {
      label: labelFn,
      extract: () => undefined,
      notRendered: () => false,
      warn: () => undefined,
      scratch: {},
    };
    const box = layoutLabel('hello', arial, 100, tableMeasurer, { inline: customSpans });
    expect(labelFn).toHaveBeenCalledOnce();
    expect(box.width).toBe(42);
    expect(box.lines[0]?.[0]?.kind).toBe('box');
  });

  it('B6: keeps MeasuredLabel own-property key order (left before baselines)', () => {
    const spans = inlineSpans(
      [
        {
          open: '$$',
          close: '$$',
          box: () => ({
            width: 20,
            height: 30,
            baseline: 22,
            node: { tag: 'rect', attrs: { width: 20, height: 30 } },
          }),
        },
      ],
      () => undefined
    );
    const box = layoutLabel('- $$x$$', arial, 200, tableMeasurer, {
      markup: 'markdown',
      inline: spans,
    });
    expect(box.left).toBe(true);
    expect(box.baselines).toBeDefined();
    expect(Object.keys(box)).toEqual([
      'lines',
      'indents',
      'widths',
      'width',
      'height',
      'lineHeight',
      'baseline',
      'left',
      'baselines',
      'onNestedLink',
    ]);
  });

  it('C1: matches wrapPlain accumulated fit test within an ulp for plain labels with _', () => {
    const font16: FontKey = { family: 'Arial', size: 16, weight: 400 };
    const whole = tableMeasurer.width('a_ a', font16, 0);
    const sum =
      tableMeasurer.width('a_', font16, 0) +
      tableMeasurer.width(' ', font16, 0) +
      tableMeasurer.width('a', font16, 0);
    expect(sum).toBeGreaterThan(whole);
    const box = layoutLabel('a_ a', font16, whole, tableMeasurer, { markup: 'plain' });
    expect(texts(box)).toEqual(['a_', 'a']);
  });

  it('C2: browser-like (non-table, no [UNITS]) measurer lays out single/multi/CJK/spaces/markdown-like labels equivalently', () => {
    // Non-table, non-additive (kerning-like) measurer with no [UNITS] or [SLICE].
    const browserMeasurer: Measurer = {
      id: 'browser-like',
      width: (text, font, style) => {
        let w = 0;
        const factor = (style & Style.Bold ? 1.07 : 1) * (font.size / 10);
        for (let i = 0; i < text.length; i++) {
          const c = text.charCodeAt(i);
          w += c >= 0x2e80 ? 10 : c === 32 ? 3 : 5.3 + (c % 7) * 0.25;
          if (i > 0 && text[i - 1] === 'A' && text[i] === 'V') w -= 0.8;
        }
        return w * factor;
      },
      metrics: (font) => tableMeasurer.metrics(font),
    };
    const cases: readonly {
      text: string;
      max: number;
      keepWords?: boolean;
      markup?: LabelMarkup;
    }[] = [
      { text: 'AV short', max: 200 },
      { text: 'AV one two three four', max: 50 },
      { text: 'AV_one *two* `three` \\four', max: 60 },
      { text: 'one  two\tthree<br>four five six', max: 50 },
      { text: '漢字。漢字「漢字」 AV word', max: 45 },
      { text: 'superlongwordhere ok', max: 40, keepWords: false },
      { text: 'superlongwordhere ok', max: 40, keepWords: true },
      { text: 'well-known-phrase AV-test', max: 45 },
      { text: '漢字-test 漢字—word AV-123', max: 45 },
    ];
    for (const c of cases) {
      const opts: LabelOptions = { keepWords: c.keepWords, markup: c.markup ?? 'plain' };
      const box = layoutLabel(c.text, arial, c.max, browserMeasurer, opts);
      const general = layoutLabel(`<i></i>${c.text.trim()}`, arial, c.max, browserMeasurer, opts);
      expect(box, c.text).toStrictEqual(general);
    }
  });
});
