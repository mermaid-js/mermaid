import { describe, expect, it } from 'vitest';
import { CORE_DEFAULTS } from '../config/index.ts';
import { resolveConfig } from '../config/resolve.ts';
import type { Warning } from '../pipeline/types.ts';
import { inlineSpans, labelSource } from './index.ts';
import type { LabelConfig } from './label-source.ts';
import {
  MARKDOWN_NOT_READ,
  markdownOutside,
  readLabel,
  warnMarkdownOutside,
  type MarkdownWarningContext,
} from './markdown-warning.ts';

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
