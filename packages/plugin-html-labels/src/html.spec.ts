import { describe, expect, it } from 'vitest';
import { ALLOWED_TAGS, imageUrls, labelHtml } from './html.ts';

describe('labelHtml: plain labels', () => {
  it('keeps the tags the plugin allows, as written', () => {
    expect(labelHtml('A <b>bold</b> <span style="color:red">word</span>', 'plain')).toBe(
      'A <b>bold</b> <span style="color:red">word</span>'
    );
  });

  it('escapes text shaped like a tag that is not HTML, so it is shown', () => {
    expect(labelHtml('List<T> and a < b > c', 'plain')).toBe('List&lt;T&gt; and a &lt; b &gt; c');
  });

  it('escapes an HTML tag the plugin does not allow', () => {
    expect(labelHtml('<iframe src="x"></iframe>', 'plain')).toBe(
      '&lt;iframe src="x"&gt;&lt;/iframe&gt;'
    );
  });

  it('leaves script and style to the sanitizer, which drops them with what they hold', () => {
    expect(labelHtml('a<script>x()</script>b', 'plain')).toBe('a<script>x()</script>b');
    expect(labelHtml('<STYLE>p{}</STYLE>', 'plain')).toBe('<STYLE>p{}</STYLE>');
  });

  it('breaks at a line end, a <br> and a written backslash-n', () => {
    expect(labelHtml('one\ntwo<br/>three\\nfour\r\nfive', 'plain')).toBe(
      'one<br>two<br>three<br>four<br>five'
    );
  });

  it('keeps character references and does not read emphasis', () => {
    expect(labelHtml('Tom &amp; **Jerry** &#35;1', 'plain')).toBe('Tom &amp; **Jerry** &#35;1');
  });

  it('trims the label', () => {
    expect(labelHtml('  text  ', 'plain')).toBe('text');
  });
});

describe('labelHtml: emphasis', () => {
  it('reads **bold**, *italic*, __bold__ and _italic_', () => {
    expect(labelHtml('**a** *b* __c__ _d_', 'emphasis')).toBe(
      '<strong>a</strong> <em>b</em> <strong>c</strong> <em>d</em>'
    );
  });

  it('leaves an underscore inside a word and an unmatched mark as text', () => {
    expect(labelHtml('snake_case_name and 2 * 3', 'emphasis')).toBe('snake_case_name and 2 * 3');
  });

  it('does not read marks inside a tag', () => {
    expect(labelHtml('<a href="a_b_c" title="*x*">t</a>', 'emphasis')).toBe(
      '<a href="a_b_c" title="*x*">t</a>'
    );
  });

  it('closes a mark its line leaves open', () => {
    expect(labelHtml('**a\nb**', 'emphasis')).toBe('**a<br>b**');
    expect(labelHtml('**a *b**', 'emphasis')).toBe('<strong>a <em>b</em></strong>');
    expect(labelHtml('**a', 'emphasis')).toBe('**a');
  });

  it('still breaks at a written backslash-n, and has no inline code', () => {
    expect(labelHtml('a\\n`b`', 'emphasis')).toBe('a<br>`b`');
  });
});

describe('labelHtml: markdown', () => {
  it('reads emphasis, inline code and backslash escapes', () => {
    expect(labelHtml('**a** `x < y` \\*not\\*', 'markdown')).toBe(
      '<strong>a</strong> <code>x &lt; y</code> *not*'
    );
  });

  it('breaks at line ends, drops blank lines, and keeps a written backslash-n', () => {
    expect(labelHtml('one\n\n  two<br>three\\n', 'markdown')).toBe('one<br>two<br>three\\n');
  });

  it('makes bullet items a list, nested one level', () => {
    expect(labelHtml('Intro\n- a\n  - b\n- c\nOutro', 'markdown')).toBe(
      'Intro<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>Outro'
    );
  });

  it('keeps raw HTML, as v12 did in a markdown string', () => {
    expect(labelHtml('**a** <u>b</u>', 'markdown')).toBe('<strong>a</strong> <u>b</u>');
  });
});

describe('the allowed tags', () => {
  it('hold nothing that runs or embeds', () => {
    for (const tag of ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'svg'])
      expect(ALLOWED_TAGS).not.toContain(tag);
  });

  it('hold the ruby elements', () => {
    for (const tag of ['ruby', 'rt', 'rp']) expect(ALLOWED_TAGS).toContain(tag);
    const ruby =
      '<ruby>漢<rp>(</rp><rt>かん</rt><rp>)</rp>字<rp>(</rp><rt>じ</rt><rp>)</rp></ruby>';
    expect(labelHtml(ruby, 'plain')).toBe(ruby);
    expect(labelHtml(ruby, 'markdown')).toBe(ruby);
    // The deprecated ruby elements are not allowed, so they are shown as written.
    expect(labelHtml('<ruby><rb>東京</rb><rtc><rt>とうきょう</rt></rtc></ruby>', 'plain')).toBe(
      '<ruby>&lt;rb&gt;東京&lt;/rb&gt;&lt;rtc&gt;<rt>とうきょう</rt>&lt;/rtc&gt;</ruby>'
    );
  });
});

describe('imageUrls (D858)', () => {
  it('extracts double-quoted, single-quoted, unquoted and entity-encoded src values', () => {
    const label = [
      '<img src="https://example.test/a.png?x=1&amp;y=2">',
      "<IMG alt='logo' SRC='./b.svg'>",
      '<img title="src=\'https://wrong.test/nope.png\'" data-src="https://wrong.test/data.png" src=rel.png>',
    ].join(' ');
    expect(imageUrls(label, 'strict')).toEqual([
      'https://example.test/a.png?x=1&y=2',
      './b.svg',
      'rel.png',
    ]);
  });

  it('ignores <img> inside script or style blocks', () => {
    const label =
      '<script><img src="https://evil.test/s.png"></script><style><img src="https://evil.test/c.png"></style><img src="./ok.png">';
    expect(imageUrls(label, 'strict')).toEqual(['./ok.png']);
  });

  it('enforces checkImageUrl under strict and stricter security levels', () => {
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    const svg = 'data:image/svg+xml;base64,PHN2Zy8+';
    const label = `<img src="https://example.test/a.png"> <img src="./local.png"> <img src="${png}"> <img src="${svg}"> <img src="javascript:alert(1)">`;
    expect(imageUrls(label, 'strict')).toEqual(['https://example.test/a.png', './local.png', png]);
    expect(imageUrls(label, 'stricter')).toEqual(['./local.png', png]);
  });

  it('preserves query parameters whose names start with legacy HTML entities', () => {
    const label =
      '<img src="https://example.test/pic.png?a=1&region=us&copy=2&para=3&times=4&lt=5&lt2=5&amp;ok=1&amp;copy=2&#38;n=2&#x26;h=3">';
    expect(imageUrls(label, 'strict')).toEqual([
      'https://example.test/pic.png?a=1&region=us&copy=2&para=3&times=4&lt=5&lt2=5&ok=1&copy=2&n=2&h=3',
    ]);
  });

  it('decodes semicolon-less numeric and legacy references using HTML attribute rules', () => {
    expect(
      imageUrls('<img src="https://example.test/pic.png?a=1&#38b=2&amp/b&copy">', 'strict')
    ).toEqual(['https://example.test/pic.png?a=1&b=2&/b©']);
    // `&lt_min` decodes to `<_min` in attribute mode (underscore is not alphanumeric), which
    // checkImageUrl rejects because URLs must not contain `<`.
    expect(imageUrls('<img src="https://example.test/pic.png?a=1&lt_min=5">', 'strict')).toEqual(
      []
    );
  });
});
