import { describe, expect, it } from 'vitest';
import { CORE_DEFAULTS } from '../config/index.ts';
import { resolveConfig } from '../config/resolve.ts';
import type { Warning } from '../pipeline/types.ts';
import { inlineSpans, labelSource } from './index.ts';
import type { LabelConfig } from './label-source.ts';
import {
  HTML_NOT_RENDERED,
  layoutReadLabel,
  MARKDOWN_NOT_READ,
  markdownOutside,
  readLabel,
  warnMarkdownOutside,
  type MarkdownWarningContext,
  type ReadLayoutBase,
  type ReadLayoutContext,
} from './markdown-warning.ts';
import { tableMeasurer } from './table.ts';

const ON: LabelConfig = { markdownAlwaysOn: true };
const IMG_ON: LabelConfig = { imageLabels: true };

const COUNTED = [
  '**b**',
  '__b__',
  '*i*',
  '_i_',
  'a **bold** b',
  'x _i_ y',
  '**a** and _b_',
  '**Note**.',
  '(*i*)',
  'line one\\n**two**',
  'a<br>*b*',
  '`a span\nover two lines` and **b**',
  '**b** then `a span\nover two lines`',
  '[Mermaid](https://mermaid.js.org)',
  '[text](https://example.com "title")',
  "See [docs](/docs/intro 'Guide') here",
  '[guide](./guide)',
  '[readme](a.md)',
  '[section](#sec)',
  '[email](mailto:a@b)',
  '([text](/docs))',
  'line one\\n[text](/docs)',
  'a<br>[text](/docs)',
  'a<br/>[text](/docs)',
  '[Docs]( https://example.com )',
  '[Docs]( https://example.com "tip" )',
  '[Docs](<https://example.com/a b>)',
  '`code` and [text](/docs)',
  '[`code`](https://example.com)',
  '$$x$$ and [text](/docs)',
  '[Wiki](https://en.wikipedia.org/wiki/Foo_(bar))',
  '[foo [bar]](https://example.com)',
  '[![alt](https://example.com/img.png)](https://example.com)',
  '[a](/one "a`b") [b](/two \'c`d\')',
  '[](/one "a`b") [b](/two \'c`d\')',
  'prefix[a](/one "a`b") [b](/two \'c`d\')',
  '[a](/one`x) [b](/two`y)',
  '`$$` [x](/y) $$',
  '\\`[x](/y)`',
  '\\$$[x](/y)$$',
];
const COUNTED_IMAGES = [
  '![logo](https://example.com/logo.png)',
  '![](img.png)',
  '![](/logo.png)',
  '![alt](img.png "title")',
  'Icon ![logo](./img.png) here',
  'line one\\n![alt](img.png)',
  '\\\\![](img.png)',
];
const NOT_COUNTED = [
  'snake_case',
  'a_b_c',
  'my_file_name.ts',
  '__init__.py',
  'run __main__.py now',
  '*',
  '"*"',
  '[*]',
  '**',
  '***',
  'a * b * c',
  '2*3*4',
  '** b **',
  '**b',
  '_a snake_case',
  'x_1 + y_2',
  'a `**b**` c',
  'a `_i_` c',
  'a lone ` backtick',
  '`**Start** with\n  a second line`',
  'a `code over\ntwo **lines**` b',
  '$$a_b + c_d$$',
  '$$x*y*z$$',
  '- a note that starts like a list',
  '<b>b</b> <i>i</i>',
  'plain text',
  '[x]',
  'fn(a)',
  'arr[0](x)',
  'arr[0](/x)',
  'arr![0](/x)',
  '[INFO] arr[0](/x)',
  'see [1](2)',
  '[TODO](later)',
  '[text](url)',
  '[]()',
  '[](/docs)',
  '[text]()',
  '[ ](/docs)',
  '[text](   )',
  '![]()',
  '![alt]()',
  '[text] (/docs)',
  '[text\nmore](/docs)',
  '[text](/docs\nmore)',
  '[text<br>more](/docs)',
  '[text<br/>more](/docs)',
  '[text](/docs<br>more)',
  'Step [1](see section 2)',
  '[1](foo bar baz)',
  '[Docs](https://example.com "tip" extra)',
  '[Docs](<>)',
  '[text](/docs',
  'text](/docs)',
  '`[text](/docs)`',
  '`![alt](img.png)`',
  'a `[text](/docs)` b',
  '`code [with` and `more](/docs)`',
  '[a `b\nc`](/docs)',
  '$$[a](/b)$$',
  '$$![a](b.png)$$',
  '$$a\n[b](/c)\nd$$',
  '\\`a` [x](/y) `c`',
  '\\\\`[x](/y)`',
  '\\![](img.png)',
  '\\[x](/y)',
];

describe('markdownOutside (D800)', () => {
  it.each(COUNTED)('counts a pair of marks around text, with no options: %s', (label) => {
    expect(markdownOutside(label)).toBe(true);
  });

  it.each(NOT_COUNTED)('does not count %s', (label) => {
    expect(markdownOutside(label)).toBe(false);
    expect(markdownOutside(label, {}, IMG_ON)).toBe(false);
  });

  it.each(COUNTED_IMAGES)('counts image %s only when imageLabels is true', (label) => {
    expect(markdownOutside(label)).toBe(false);
    expect(markdownOutside(label, {}, { imageLabels: false })).toBe(false);
    expect(markdownOutside(label, {}, IMG_ON)).toBe(true);
  });

  it('does not count a markdown string, quoted or marked by a parser', () => {
    expect(markdownOutside('"`**b**`"')).toBe(false);
    expect(markdownOutside('**b**', { markdown: true })).toBe(false);
    expect(markdownOutside('"`[text](https://example.com)`"')).toBe(false);
    expect(markdownOutside('[text](https://example.com)', { markdown: true })).toBe(false);
    expect(markdownOutside('"`![alt](img.png)`"')).toBe(false);
    expect(markdownOutside('![alt](img.png)', { markdown: true })).toBe(false);
  });

  it('does not count with markdownAlwaysOn: every label is read as markdown', () => {
    expect(markdownOutside('**b**', {}, ON)).toBe(false);
    expect(markdownOutside('**b**', {}, { markdownAlwaysOn: false })).toBe(true);
    expect(markdownOutside('[text](https://example.com)', {}, ON)).toBe(false);
    expect(markdownOutside('![alt](img.png)', {}, ON)).toBe(false);
  });

  it('does not count when a diagram section sets markdownAlwaysOn', () => {
    const folded = resolveConfig(
      CORE_DEFAULTS,
      undefined,
      { class: { markdownAlwaysOn: true } },
      [],
      undefined,
      {
        section: 'class',
      }
    );
    expect(folded.markdownAlwaysOn).toBe(true);
    expect(markdownOutside('**b**', {}, folded)).toBe(false);
  });
});

describe('readLabel and warnMarkdownOutside (D800)', () => {
  /** A context as the API builds it: `inline.warn` gives each warning once per render. */
  const render = (
    config: LabelConfig = {},
    withInline = true
  ): { ctx: MarkdownWarningContext; warnings: Warning[] } => {
    const warnings: Warning[] = [];
    const warn = (w: Warning): void => void warnings.push(w);
    const ctx = { config, warn, inline: withInline ? inlineSpans([], warn) : undefined };
    return { ctx: ctx as unknown as MarkdownWarningContext, warnings };
  };

  it('returns what labelSource returns', () => {
    const { ctx } = render();
    for (const label of ['**a**', '"`**a**`"', 'a\\nb'])
      expect(readLabel(label, {}, ctx)).toEqual(labelSource(label));
    expect(readLabel('**a**', {}, render(ON).ctx)).toEqual(labelSource('**a**', {}, ON));
  });

  it('gives one warning per render, however many labels hold markdown', () => {
    const { ctx, warnings } = render();
    for (const label of [
      '**a**',
      '_b_',
      'plain',
      '*c*',
      '__d__',
      '[link](https://example.com)',
      '![alt](img.png)',
    ])
      readLabel(label, {}, ctx);
    warnMarkdownOutside('**e**', { markdown: false }, ctx);
    expect(warnings).toEqual([MARKDOWN_NOT_READ]);
  });

  it('warns once for a plain link, and for a plain image only when imageLabels is true', () => {
    const linkRun = render();
    readLabel('[docs](https://example.com)', {}, linkRun.ctx);
    expect(linkRun.warnings).toEqual([MARKDOWN_NOT_READ]);

    const imgOff = render();
    readLabel('![logo](img.png)', {}, imgOff.ctx);
    expect(imgOff.warnings).toEqual([]);

    const imgOn = render(IMG_ON);
    readLabel('![logo](img.png)', {}, imgOn.ctx);
    expect(imgOn.warnings).toEqual([MARKDOWN_NOT_READ]);
  });

  it('gives it again in the next render', () => {
    for (let i = 0; i < 2; i++) {
      const { ctx, warnings } = render();
      warnMarkdownOutside('**a**', undefined, ctx);
      warnMarkdownOutside('**b**', undefined, ctx);
      expect(warnings).toHaveLength(1);
    }
  });

  it('names both ways back', () => {
    expect(MARKDOWN_NOT_READ.code).toBe('MARKDOWN_NOT_READ');
    expect(MARKDOWN_NOT_READ.message).toContain('"`…`"');
    expect(MARKDOWN_NOT_READ.message).toContain('markdownAlwaysOn: true');
  });

  it('gives none for ordinary text or a markdown string', () => {
    const { ctx, warnings } = render();
    for (const label of NOT_COUNTED) readLabel(label, {}, ctx);
    readLabel('"`**b**`"', {}, ctx);
    readLabel('**b**', { markdown: true }, ctx);
    expect(warnings).toEqual([]);
  });

  it('gives none with markdownAlwaysOn', () => {
    const { ctx, warnings } = render(ON);
    readLabel('**b**', {}, ctx);
    warnMarkdownOutside('_i_', {}, ctx);
    expect(warnings).toEqual([]);
  });

  it('warns through ctx.warn when the context has no inline spans', () => {
    const { ctx, warnings } = render({}, false);
    warnMarkdownOutside('**b**', {}, ctx);
    expect(warnings).toEqual([MARKDOWN_NOT_READ]);
  });
});

describe('readLabel HTML_NOT_RENDERED warning (#1719)', () => {
  const makeCtx = (
    config: LabelConfig = {},
    opts: { boxer?: boolean; format?: 'svg' | 'ascii' } = {}
  ) => {
    const warnings: Warning[] = [];
    const warn = (w: Warning): void => void warnings.push(w);
    const inline = inlineSpans([], warn, opts.format ?? 'svg', undefined, [], {
      image: config.imageLabels ? 'strict' : undefined,
    });
    if (opts.boxer) inline.boxer = () => undefined;
    const ctx: MarkdownWarningContext = {
      config: { ...resolveConfig(CORE_DEFAULTS), ...config },
      warn,
      inline,
    };
    return { ctx, warnings };
  };

  it.each([
    '<span style="color:red">hi</span>',
    '<div>block</div>',
    '<p>para</p>',
    '<h1>Title</h1>',
    '<hr/>',
    '<table><tr><td>cell</td></tr></table>',
    '<ul><li>item</li></ul>',
    '<font color="red">red</font>',
    '<script>alert(1)</script>',
    '<style>.a{}</style>',
    "<SCRIPT type='text/javascript'>x</SCRIPT>",
    '<DIV>upper</DIV>',
    '<img src="https://example.com/a.png" />',
    '<IMG src="a.png">',
    '"`<span>in markdown</span>`"',
    '"`<img src="a.png" />`"',
  ])('warns HTML_NOT_RENDERED once per render for %s', (label) => {
    const { ctx, warnings } = makeCtx();
    readLabel(label, {}, ctx);
    readLabel(label, {}, ctx);
    expect(warnings).toEqual([HTML_NOT_RENDERED]);
    expect(HTML_NOT_RENDERED.code).toBe('HTML_NOT_RENDERED');
    expect(HTML_NOT_RENDERED.message).toContain('imageLabels: true');
    expect(HTML_NOT_RENDERED.message).not.toMatch(/@mermaid-js|plugin/);
  });

  it('silences <img> when imageLabels: true, while still warning on other HTML tags', () => {
    const imgOnly = makeCtx(IMG_ON);
    readLabel('<img src="https://example.com/a.png" width="20" />', {}, imgOnly.ctx);
    expect(imgOnly.warnings).toEqual([]);

    const mixed = makeCtx(IMG_ON);
    readLabel('<img src="a.png" /><span>caption</span>', {}, mixed.ctx);
    expect(mixed.warnings).toEqual([HTML_NOT_RENDERED]);
  });

  it('gives no warning when a whole-label HTML provider is registered or in ASCII mode', () => {
    const withBoxer = makeCtx({}, { boxer: true });
    readLabel('<div>hi</div><img src="a.png"/>', {}, withBoxer.ctx);
    expect(withBoxer.warnings).toEqual([]);

    const ascii = makeCtx({}, { format: 'ascii' });
    readLabel('<div>hi</div><img src="a.png"/>', {}, ascii.ctx);
    expect(ascii.warnings).toEqual([]);
  });

  it.each([
    '<b>bold</b> <i>italic</i> <u>u</u> <s>s</s> <sub>2</sub> <sup>3</sup>',
    '<strong>s</strong> <em>e</em> <ins>i</ins> <del>d</del> <strike>k</strike>',
    'line 1<br>line 2<br/>line 3<br />',
    '<a href="https://mermaid.js.org">docs</a>',
    'List<String>',
    'Map<K, V>',
    '+List<Style> items',
    '+run(Map<Script> m) : void',
    'Set<Object> and Array<Table> and Option<Main>',
    'List<T> and <foo> stay',
    'a < b > c',
    'x < div > y',
    '<<Main>>',
    '<<interface>>',
    'edit <style.css> then reload',
    'open <script-x> now',
    'a <scripty> tag </scripty> stays',
    'Use `<div>` and `<img src="a.png">` here',
    '$$a<div>b$$',
  ])('does not false-positive on %s', (label) => {
    const { ctx, warnings } = makeCtx();
    readLabel(label, {}, ctx);
    expect(warnings).toEqual([]);
  });

  it('does not false-positive on backtick code spans in markdown mode', () => {
    const { ctx, warnings } = makeCtx();
    readLabel('Use `<div>` and `<img src="a.png">` here', { markdown: true }, ctx);
    expect(warnings).toEqual([]);
  });

  it('ignores HTML tags inside Markdown link titles/destinations while scanning displayed link text', () => {
    const titleOnly = makeCtx(ON);
    readLabel("[docs](https://example.com 'the <div> docs')", {}, titleOnly.ctx);
    expect(titleOnly.warnings).toEqual([]);

    const displayed = makeCtx(ON);
    readLabel('[<div>docs</div>](https://example.com)', {}, displayed.ctx);
    expect(displayed.warnings).toEqual([HTML_NOT_RENDERED]);
  });

  it('warns through ctx.warn when the context has no inline spans', () => {
    const warnings: Warning[] = [];
    const ctx: MarkdownWarningContext = {
      config: resolveConfig(CORE_DEFAULTS),
      warn: (w) => void warnings.push(w),
    };
    readLabel('<span>one</span>', {}, ctx);
    expect(warnings).toEqual([HTML_NOT_RENDERED]);
  });
});

describe('markdownOutside linear time', () => {
  const repsFor = (run: () => unknown): number => {
    let reps = 1;
    for (;;) {
      const t0 = Date.now();
      for (let r = 0; r < reps; r++) run();
      if (Date.now() - t0 >= 8 || reps >= 1024) return reps;
      reps *= 2;
    }
  };

  const SHAPES: [string, (n: number) => string][] = [
    ['unclosed link destinations', (n) => ')' + '[a](b'.repeat(n)],
    ['unclosed link destinations across lines', (n) => '[a](b\n'.repeat(n) + ')'],
    ['nested brackets before unclosed destinations', (n) => '['.repeat(n) + ']('.repeat(n)],
    ['unquoted spaces in destinations', (n) => '[a](b c '.repeat(n) + ')'],
    ['unclosed angle destinations', (n) => '['.repeat(n) + 'a' + '](<x'.repeat(n) + '> bad)'],
    ['escaped backticks before link text', (n) => '\\`a'.repeat(n) + '` [x](y) `'],
    ['repeated empty backticks before brackets', (n) => '``'.repeat(n) + '[x](y'],
  ];

  it.each(SHAPES)('runs in linear time on %s', (_name, build) => {
    const small = build(2_000);
    const large = build(8_000);
    expect(markdownOutside(small)).toBe(false);
    expect(markdownOutside(large)).toBe(false);
    const reps = repsFor(() => markdownOutside(small));
    let minRatio = Infinity;
    for (let t = 0; t < 5; t++) {
      const t0 = Date.now();
      for (let r = 0; r < reps; r++) markdownOutside(small);
      const smallMs = Math.max(1, Date.now() - t0);
      const t1 = Date.now();
      for (let r = 0; r < reps; r++) markdownOutside(large);
      const largeMs = Date.now() - t1;
      minRatio = Math.min(minRatio, largeMs / smallMs);
    }
    expect(minRatio).toBeLessThan(8);
  });
});

describe('layoutReadLabel (D797 / D799)', () => {
  const font = { family: 'sans-serif', size: 16, weight: 400 };
  const base = { role: 'node' as const, keepWords: true };
  const makeCtx = (
    config: LabelConfig & { readonly markdownAutoWrap?: boolean } = {}
  ): { ctx: ReadLayoutContext; warnings: Warning[] } => {
    const warnings: Warning[] = [];
    const warn = (w: Warning): void => void warnings.push(w);
    const ctx = { config, warn, inline: inlineSpans([], warn), measurer: tableMeasurer };
    return { ctx: ctx as unknown as ReadLayoutContext, warnings };
  };

  it('uses the plain fast path and respects markdownAlwaysOn, markdownAutoWrap, and style bits', () => {
    const plain = makeCtx();
    const mPlain = layoutReadLabel('Hello', font, 200, plain.ctx, base);
    expect(mPlain.lines[0]?.[0]?.text).toBe('Hello');
    expect(plain.warnings).toEqual([]);

    const mdOn = makeCtx({ markdownAlwaysOn: true, markdownAutoWrap: false });
    const mMd = layoutReadLabel('**bold** text that would wrap', font, 10, mdOn.ctx, base);
    expect(mMd.lines).toHaveLength(1);
    expect(mMd.lines[0]?.[0]?.style).toBeGreaterThan(0);

    const styled = layoutReadLabel('Styled', font, 200, plain.ctx, base, { style: 1 });
    expect(styled.lines[0]?.[0]?.style).toBe(1);

    const warned = makeCtx();
    layoutReadLabel('plain **md**', font, 200, warned.ctx, base);
    expect(warned.warnings).toEqual([MARKDOWN_NOT_READ]);

    // Conflicting runtime `markup` / `style` properties on `base` must not override the reader.
    const dirtyBase = { ...base, markup: 'markdown', style: 2 } as unknown as ReadLayoutBase;
    const conflict = makeCtx();
    const mConflict = layoutReadLabel('**bold**', font, 200, conflict.ctx, dirtyBase);
    expect(conflict.warnings).toEqual([MARKDOWN_NOT_READ]);
    expect(mConflict.lines[0]?.[0]?.text).toBe('**bold**');
    expect(mConflict.lines[0]?.[0]?.style).toBe(0);

    const conflictPlain = makeCtx();
    const mConflictPlain = layoutReadLabel('Hello', font, 200, conflictPlain.ctx, dirtyBase);
    expect(conflictPlain.warnings).toEqual([]);
    expect(mConflictPlain.lines[0]?.[0]?.text).toBe('Hello');
    expect(mConflictPlain.lines[0]?.[0]?.style).toBe(0);
  });
});
