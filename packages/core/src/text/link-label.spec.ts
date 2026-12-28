import { describe, expect, it } from 'vitest';
import { assertInert, streamWriter, treeWriter } from '../svg/index.ts';
import type { SecurityLevel } from '../svg/index.ts';
import { inlineSpans } from './inline.ts';
import { layoutLabel, type LabelOptions } from './label.ts';
import { tableMeasurer, type FontKey } from './index.ts';
import { tagsOnly } from './tags-only.ts';

const font: FontKey = { family: 'arial', size: 16, weight: 400 };

interface WarnMsg {
  readonly code: string;
  readonly message: string;
  readonly feature?: string;
}

function renderLabel(
  raw: string,
  options: {
    securityLevel?: SecurityLevel;
    linkSchemes?: readonly string[];
    image?: SecurityLevel;
    format?: 'svg' | 'ascii';
    markup?: LabelOptions['markup'];
    maxWidth?: number;
    tagsOnly?: boolean;
    enclosingHref?: string;
    tree?: boolean;
  } = {}
) {
  const warnings: WarnMsg[] = [];
  const base = inlineSpans(
    [],
    (w) => void warnings.push(w),
    options.format ?? 'svg',
    undefined,
    [],
    {
      image: options.image,
      securityLevel: options.securityLevel,
      linkSchemes: options.linkSchemes,
    }
  );
  const inline = options.tagsOnly ? tagsOnly(base) : base;
  const label = layoutLabel(raw, font, options.maxWidth ?? Infinity, tableMeasurer, {
    markup: options.markup,
    inline,
  });
  const w = options.tree ? treeWriter() : streamWriter();
  w.open('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [0, 0, 200, 200] });
  if (options.enclosingHref) w.open('a', { href: options.enclosingHref as never });
  w.label(label, 100, 100);
  if (options.enclosingHref) w.close();
  w.close();
  const svg = w.finish();
  assertInert(svg, {
    securityLevel: options.securityLevel ?? 'strict',
    linkSchemes: options.linkSchemes,
  });
  return { label, svg, warnings, inline: base };
}

describe('inline HTML <a> links in layoutLabel', () => {
  it('renders <a href> as an inert SVG <a> with default target="_blank" and rel', () => {
    const { svg, warnings } = renderLabel('See <a href="https://example.com">Docs</a> now');
    expect(warnings).toEqual([]);
    expect(svg).toContain(
      '<a href="https://example.com" target="_blank" text-decoration="underline" cursor="pointer" rel="noopener noreferrer"><tspan>Docs</tspan></a>'
    );
    expect(svg).toContain('>See </tspan>');
    expect(svg).toContain('> now</tspan>');
  });

  it('renders a single-link label without taking the plain-single fast path', () => {
    const { svg, warnings } = renderLabel('<a href="https://example.com">Only</a>');
    expect(warnings).toEqual([]);
    expect(svg).toContain(
      '<a href="https://example.com" target="_blank" text-decoration="underline" cursor="pointer" rel="noopener noreferrer">'
    );
    expect(svg).toContain('>Only</tspan></a>');
  });

  it('fails closed when layoutLabel() is called without options.inline', () => {
    const html = layoutLabel('<a href="https://x.io">link</a>', font, Infinity, tableMeasurer);
    expect(html.lines[0]?.map((r) => r.text).join('')).toBe('<a href="https://x.io">link</a>');
    expect(html.lines[0]?.every((r) => r.link === undefined)).toBe(true);

    const md = layoutLabel('[link](https://x.io)', font, Infinity, tableMeasurer, {
      markup: 'markdown',
    });
    expect(md.lines[0]?.map((r) => r.text).join('')).toBe('[link](https://x.io)');
    expect(md.lines[0]?.every((r) => r.link === undefined)).toBe(true);
  });

  it('keeps backwards-compatible SecurityLevel 6th argument on inlineSpans()', () => {
    const warnings: WarnMsg[] = [];
    const strictInline = inlineSpans(
      [],
      (w) => void warnings.push(w),
      'svg',
      undefined,
      [],
      'strict'
    );
    const imgLabel = layoutLabel(
      '<a href="https://example.com"><img src="https://example.com/a.png" width="16" height="16" /></a>',
      font,
      Infinity,
      tableMeasurer,
      { inline: strictInline }
    );
    expect(warnings).toEqual([]);
    expect(imgLabel.lines[0]?.[0]?.kind).toBe('box');
    expect(imgLabel.lines[0]?.[0]?.link?.href).toBe('https://example.com');

    const stricterWarnings: WarnMsg[] = [];
    const stricterInline = inlineSpans(
      [],
      (w) => void stricterWarnings.push(w),
      'svg',
      undefined,
      [],
      'stricter'
    );
    const blocked = layoutLabel(
      '<a href="https://example.com">Ext</a>',
      font,
      Infinity,
      tableMeasurer,
      { inline: stricterInline }
    );
    expect(stricterWarnings.map((w) => w.code)).toEqual(['URL_REFUSED']);
    expect(blocked.lines[0]?.[0]?.link).toBeUndefined();
  });

  it('handles unquoted href, case-insensitive tags/attrs, target, title, entities, and strips disallowed attrs', () => {
    const { svg, warnings } = renderLabel(
      `<A HREF=https://example.com/a?x=1&amp;y=2 TARGET="_self" TITLE="Go &amp; see" onclick="alert(1)" style="color:red" class="x" download="f" xlink:href="javascript:alert(1)">Click &amp; Go</A>`
    );
    expect(warnings).toEqual([]);
    expect(svg).toContain(
      '<a href="https://example.com/a?x=1&amp;y=2" target="_self" text-decoration="underline" cursor="pointer"><title>Go &amp; see</title><tspan x="100" y="105.28">Click &amp; Go</tspan></a>'
    );
    expect(svg).not.toContain('onclick');
    expect(svg).not.toContain('download');
    expect(svg).not.toContain('xlink');
    expect(svg).not.toContain('color:red');
  });

  it('preserves trailing slash in unquoted href', () => {
    const { svg, warnings } = renderLabel('<a href=https://example.com/>Home</a>');
    expect(warnings).toEqual([]);
    expect(svg).toContain('href="https://example.com/"');
  });

  it('preserves query-param URLs with legacy entity prefixes in <a href> and Markdown links', () => {
    const url = 'https://example.com/api?a=1&region=us&timestamp=1&copy=2&lt_min=5';
    const escaped =
      'https://example.com/api?a=1&amp;region=us&amp;timestamp=1&amp;copy=2&amp;lt_min=5';

    const html = renderLabel(`<a href="${url}">API</a>`);
    expect(html.warnings).toEqual([]);
    expect(html.svg).toContain(`href="${escaped}"`);

    const md = renderLabel(`[API](${url})`, { markup: 'markdown' });
    expect(md.warnings).toEqual([]);
    expect(md.svg).toContain(`href="${escaped}"`);

    const mdImg = renderLabel(`![Badge](${url})`, { markup: 'markdown', image: 'strict' });
    expect(mdImg.warnings).toEqual([]);
    expect(mdImg.svg).toContain(`href="${escaped}"`);
  });

  it('drops invalid target with LINK_TARGET_DROPPED and defaults to _blank', () => {
    const { svg, warnings } = renderLabel('<a href="https://example.com" target="evil">Go</a>');
    expect(warnings.map((w) => w.code)).toEqual(['LINK_TARGET_DROPPED']);
    expect(svg).toContain('target="_blank"');
    expect(svg).toContain('rel="noopener noreferrer"');
  });

  it('refuses unsafe href with URL_REFUSED and draws inner text plainly, consuming tags', () => {
    const js = renderLabel('Before <a href="javascript:alert(1)">click</a> after');
    expect(js.warnings.map((w) => w.code)).toEqual(['URL_REFUSED']);
    expect(js.svg).not.toContain('<a ');
    expect(js.svg).not.toContain('&lt;a');
    expect(js.svg).not.toContain('&lt;/a');
    expect(js.svg).toContain('Before click after');

    const entityJs = renderLabel('<a href="&#106;avascript:alert(1)">sneaky</a>');
    expect(entityJs.warnings.map((w) => w.code)).toEqual(['URL_REFUSED']);
    expect(entityJs.svg).not.toContain('<a ');
    expect(entityJs.svg).toContain('sneaky');
  });

  it('draws inner text plainly when href is missing without emitting URL_REFUSED', () => {
    const { svg, warnings } = renderLabel('Hi <a title="t">plain</a> end');
    expect(warnings).toEqual([]);
    expect(svg).not.toContain('<a ');
    expect(svg).not.toContain('&lt;');
    expect(svg).toContain('Hi plain end');

    const dup = renderLabel('Hi <a href href="https://example.com">plain</a> end');
    expect(dup.warnings).toEqual([]);
    expect(dup.svg).not.toContain('<a ');
    expect(dup.svg).toContain('Hi plain end');

    const prefix = renderLabel('Hi <a 1href href="https://example.com">link</a> end');
    expect(prefix.warnings).toEqual([]);
    expect(prefix.svg).toContain('href="https://example.com"');
    expect(prefix.svg).toContain('>link</tspan></a>');
  });

  it('handles unquoted apostrophes inside <a> and HTML tags within Markdown link labels', () => {
    const anchor = renderLabel('Hi <a title=it\'s href="https://example.com">x</a> end');
    expect(anchor.warnings).toEqual([]);
    expect(anchor.svg).toContain('href="https://example.com"');
    expect(anchor.svg).toContain('>x</tspan></a>');

    const mdBracket = renderLabel("[<span title=it's>x</span>](https://example.com)", {
      markup: 'markdown',
    });
    expect(mdBracket.warnings).toEqual([]);
    expect(mdBracket.svg).toContain('href="https://example.com"');
  });

  it('supports formatting tags and <img> inside <a> and preserves open <a> across <br>', () => {
    const { svg, warnings } = renderLabel(
      '<a href="https://example.com"><b>Bold</b> and <i>it</i><br>line2</a>'
    );
    expect(warnings).toEqual([]);
    expect(svg).toContain('font-weight="bold">Bold</tspan>');
    expect(svg).toContain('font-style="italic">it</tspan>');
    expect(svg).toContain('>line2</tspan></a>');

    const imgInLink = renderLabel(
      '<a href="https://example.com"><img src="https://example.com/a.png" width="24" height="24" /></a>',
      { image: 'strict' }
    );
    expect(imgInLink.warnings).toEqual([]);
    expect(imgInLink.svg).toContain(
      '<a href="https://example.com" target="_blank" cursor="pointer" rel="noopener noreferrer"><image href="https://example.com/a.png" width="24" height="24" preserveAspectRatio="xMidYMid meet"/></a>'
    );
  });

  it('keeps unmatched </a> literal and does not nest <a> inside an already-open link', () => {
    const stray = renderLabel('Hello </a> world');
    expect(stray.svg).not.toContain('<a ');
    expect(stray.svg).toContain('Hello &lt;/a&gt; world');

    const nested = renderLabel(
      '<a href="https://a.com">outer <a href="https://b.com">inner</a></a>'
    );
    expect(nested.svg).toContain('href="https://a.com"');
    expect(nested.svg).not.toContain('href="https://b.com"');
  });

  it('does not parse <a> inside markdown backtick code spans', () => {
    const { svg, warnings } = renderLabel('Use `<a href="https://example.com">x</a>` here', {
      markup: 'markdown',
    });
    expect(warnings).toEqual([]);
    expect(svg).not.toContain('<a ');
    expect(svg).toContain('&lt;a href=&quot;https://example.com&quot;&gt;x&lt;/a&gt;');
  });

  it('emits ASCII_DROPPED once in ascii mode and renders inner text plainly', () => {
    const { label, warnings, inline } = renderLabel(
      '<a href="https://a.com">One</a> and <a href="https://b.com">Two</a>',
      { format: 'ascii' }
    );
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ code: 'ASCII_DROPPED', feature: 'link' });
    expect(inline.notRendered('link')).toBe(true);
    expect(label.lines[0]?.map((r) => r.text).join('')).toBe('One and Two');
    expect(label.lines[0]?.every((r) => r.link === undefined)).toBe(true);

    const noHref = renderLabel('Hi <a title="t">plain</a> end', { format: 'ascii' });
    expect(noHref.warnings).toEqual([]);
    expect(noHref.inline.notRendered('link')).toBe(false);
    expect(noHref.label.lines[0]?.map((r) => r.text).join('')).toBe('Hi plain end');
  });

  it('disables inline links when wrapped with tagsOnly', () => {
    const { svg, warnings } = renderLabel('<a href="https://example.com">Title</a>', {
      tagsOnly: true,
    });
    expect(warnings).toEqual([]);
    expect(svg).not.toContain('<a ');
    expect(svg).toContain('&lt;a href=&quot;https://example.com&quot;&gt;Title&lt;/a&gt;');
  });

  it('flattens inline links inside an enclosing <a> and warns NESTED_LINK once', () => {
    const { svg, warnings } = renderLabel('See <a href="https://inner.com">Docs</a>', {
      enclosingHref: 'https://outer.com',
    });
    expect(warnings).toEqual([
      {
        code: 'NESTED_LINK',
        message: 'Inline label link was flattened inside an enclosing node link.',
      },
    ]);
    expect(svg.match(/<a\b/g)).toHaveLength(1);
    expect(svg).toContain('href="https://outer.com"');
    expect(svg).not.toContain('https://inner.com');
  });

  it('flattens clickable images inside an enclosing <a> with NESTED_LINK and zero nested <a>', () => {
    const mdClick = renderLabel('[![Logo](https://example.com/a.png)](https://inner.com/docs)', {
      markup: 'markdown',
      image: 'strict',
      enclosingHref: 'https://outer.com',
    });
    expect(mdClick.warnings.map((w) => w.code)).toEqual(['NESTED_LINK']);
    expect(mdClick.svg.match(/<a\b/g)).toHaveLength(1);
    expect(mdClick.svg).toContain('href="https://outer.com"');
    expect(mdClick.svg).toContain('<image href="https://example.com/a.png"');
    expect(mdClick.svg).not.toContain('https://inner.com');

    const htmlClick = renderLabel(
      '<a href="https://inner.com/docs"><img src="https://example.com/a.png" width="24" height="24" /></a>',
      { image: 'strict', enclosingHref: 'https://outer.com' }
    );
    expect(htmlClick.warnings.map((w) => w.code)).toEqual(['NESTED_LINK']);
    expect(htmlClick.svg.match(/<a\b/g)).toHaveLength(1);
    expect(htmlClick.svg).toContain('href="https://outer.com"');
    expect(htmlClick.svg).toContain('<image href="https://example.com/a.png"');
    expect(htmlClick.svg).not.toContain('https://inner.com');
  });

  it('produces byte-identical output on Stream and Tree writers', () => {
    const src = 'Go to <a href="https://example.com" title="Tip"><b>Docs</b></a> now';
    expect(renderLabel(src, { tree: true }).svg).toBe(renderLabel(src, { tree: false }).svg);
  });

  it('enforces securityLevel: stricter and custom linkSchemes', () => {
    const stricter = renderLabel('<a href="https://example.com">Ext</a> <a href="/local">Rel</a>', {
      securityLevel: 'stricter',
    });
    expect(stricter.warnings.map((w) => w.code)).toEqual(['URL_REFUSED']);
    expect(stricter.svg).not.toContain('https://example.com');
    expect(stricter.svg).toContain('href="/local"');

    const custom = renderLabel(
      '<a href="vscode://file/a">VS</a> <a href="http://old.com">Old</a>',
      { linkSchemes: ['https', 'vscode'] }
    );
    expect(custom.warnings.map((w) => w.code)).toEqual(['URL_REFUSED']);
    expect(custom.svg).toContain('href="vscode://file/a"');
    expect(custom.svg).not.toContain('http://old.com');
  });
});

describe('Markdown [text](url) links and ![alt](url) images in layoutLabel', () => {
  it('keeps [text](url) and ![alt](url) literal outside markdown mode', () => {
    const plain = renderLabel('[Docs](https://example.com) ![Alt](https://example.com/a.png)', {
      markup: 'plain',
      image: 'strict',
    });
    expect(plain.svg).not.toContain('<a ');
    expect(plain.svg).not.toContain('<image');
    expect(plain.svg).toContain('[Docs](https://example.com)');

    const emph = renderLabel('[Docs](https://example.com)', { markup: 'emphasis' });
    expect(emph.svg).not.toContain('<a ');
  });

  it('renders Markdown [text](url) with optional title, balanced parens, and angle-bracket dest', () => {
    const titled = renderLabel('[Docs](https://example.com "Read docs")', { markup: 'markdown' });
    expect(titled.warnings).toEqual([]);
    expect(titled.svg).toContain(
      '<a href="https://example.com" target="_blank" text-decoration="underline" cursor="pointer" rel="noopener noreferrer"><title>Read docs</title>'
    );

    const wiki = renderLabel(
      '[Graph](https://en.wikipedia.org/wiki/Graph_(discrete_mathematics))',
      { markup: 'markdown' }
    );
    expect(wiki.warnings).toEqual([]);
    expect(wiki.svg).toContain('href="https://en.wikipedia.org/wiki/Graph_(discrete_mathematics)"');

    const angled = renderLabel("[Spaced](<https://example.com/a (b)> 'Tip')", {
      markup: 'markdown',
    });
    expect(angled.warnings).toEqual([]);
    expect(angled.svg).toContain('href="https://example.com/a (b)"');
    expect(angled.svg).toContain('<title>Tip</title>');
  });

  it('supports formatted text, inline code, and wrapping inside Markdown links', () => {
    const styled = renderLabel('[**bold** and `code`](https://example.com)', {
      markup: 'markdown',
    });
    expect(styled.warnings).toEqual([]);
    expect(styled.svg).toContain('font-weight="bold">bold</tspan>');
    expect(styled.svg).toContain('font-family="monospace">code</tspan>');
    expect(styled.svg.match(/<a\b/g)).toHaveLength(1);

    const wrapped = renderLabel('[one two three four five](https://example.com)', {
      markup: 'markdown',
      maxWidth: 60,
    });
    expect(wrapped.label.lines.length).toBeGreaterThan(1);
    for (const line of wrapped.label.lines) {
      for (const run of line) expect(run.link?.href).toBe('https://example.com');
    }
  });

  it('keeps ![alt](url) literal when imageLabels is off, and renders SVG <image> when on', () => {
    const off = renderLabel('![Logo](https://example.com/a.png)', { markup: 'markdown' });
    expect(off.svg).not.toContain('<image');
    expect(off.svg).not.toContain('<a ');
    expect(off.svg).toContain('![Logo](https://example.com/a.png)');

    const offFormatted = renderLabel('![<b>A</b> &amp; B](x)', { markup: 'markdown' });
    expect(offFormatted.svg).not.toContain('<image');
    expect(offFormatted.svg).not.toContain('<a ');
    expect(offFormatted.svg).toContain('>![</tspan>');
    expect(offFormatted.svg).toContain('font-weight="bold">A</tspan>');
    expect(offFormatted.svg).toContain('> &amp; B](x)</tspan>');

    const offNested = renderLabel('[![<b>alt</b>](img.png)](/docs)', { markup: 'markdown' });
    expect(offNested.svg).not.toContain('<image');
    expect(offNested.svg).toContain('href="/docs"');
    expect(offNested.svg).toContain('font-weight="bold">alt</tspan>');
    expect(offNested.svg).toContain('](img.png)</tspan>');

    const on = renderLabel('![Logo](https://example.com/a.png)', {
      markup: 'markdown',
      image: 'strict',
    });
    expect(on.warnings).toEqual([]);
    expect(on.label.width).toBe(80);
    expect(on.label.height).toBe(80);
    expect(on.svg).toContain(
      '<image href="https://example.com/a.png" width="80" height="80" preserveAspectRatio="xMidYMid meet" aria-label="Logo"/>'
    );
  });

  it('renders clickable images for [![alt](img)](url) and [<img .../>](url)', () => {
    const mdClickable = renderLabel(
      '[![Logo](https://example.com/a.png)](https://example.com/docs)',
      { markup: 'markdown', image: 'strict' }
    );
    expect(mdClickable.warnings).toEqual([]);
    expect(mdClickable.svg).toContain(
      '<a href="https://example.com/docs" target="_blank" cursor="pointer" rel="noopener noreferrer"><image href="https://example.com/a.png" width="80" height="80" preserveAspectRatio="xMidYMid meet" aria-label="Logo"/></a>'
    );

    const htmlInMdLink = renderLabel(
      '[<img src="https://example.com/a.png" width="24" height="24" />](https://example.com/docs)',
      { markup: 'markdown', image: 'strict' }
    );
    expect(htmlInMdLink.warnings).toEqual([]);
    expect(htmlInMdLink.svg).toContain(
      '<a href="https://example.com/docs" target="_blank" cursor="pointer" rel="noopener noreferrer"><image href="https://example.com/a.png" width="24" height="24" preserveAspectRatio="xMidYMid meet"/></a>'
    );

    const htmlBracketAlt = renderLabel('[<img src="a.png" alt="]"/>](/docs)', {
      markup: 'markdown',
      image: 'strict',
    });
    expect(htmlBracketAlt.warnings).toEqual([]);
    expect(htmlBracketAlt.svg).toContain(
      '<a href="/docs" target="_blank" cursor="pointer" rel="noopener noreferrer"><image href="a.png" width="80" height="80" preserveAspectRatio="xMidYMid meet" aria-label="]"/></a>'
    );

    const htmlPlainAlt = renderLabel('[<img src="a.png" alt="x"/>](/docs)', {
      markup: 'markdown',
      image: 'strict',
    });
    expect(htmlPlainAlt.warnings).toEqual([]);
    expect(htmlPlainAlt.svg).toContain(
      '<a href="/docs" target="_blank" cursor="pointer" rel="noopener noreferrer"><image href="a.png" width="80" height="80" preserveAspectRatio="xMidYMid meet" aria-label="x"/></a>'
    );
  });

  it('does not treat backticks in Markdown destinations or titles as code spans', () => {
    const destTicks = renderLabel('[one](/a`b) [two](/c`d)', { markup: 'markdown' });
    expect(destTicks.warnings).toEqual([]);
    expect(destTicks.svg).toContain('href="/a`b"');
    expect(destTicks.svg).toContain('href="/c`d"');
    expect(destTicks.svg.match(/<a\b/g)).toHaveLength(2);

    const titleTicks = renderLabel('[one](/a "x`y") [two](/b "z`w")', { markup: 'markdown' });
    expect(titleTicks.warnings).toEqual([]);
    expect(titleTicks.svg).toContain('href="/a"');
    expect(titleTicks.svg).toContain('href="/b"');
    expect(titleTicks.svg.match(/<a\b/g)).toHaveLength(2);

    const comparisons = renderLabel('[a < b](/one) and [c > d](/two)', { markup: 'markdown' });
    expect(comparisons.warnings).toEqual([]);
    expect(comparisons.svg).toContain('href="/one"');
    expect(comparisons.svg).toContain('href="/two"');
    expect(comparisons.svg.match(/<a\b/g)).toHaveLength(2);

    const openAngle = renderLabel('[compare <limit ](/docs)>', { markup: 'markdown' });
    expect(openAngle.warnings).toEqual([]);
    expect(openAngle.svg).toContain('href="/docs"');
    expect(openAngle.svg).toContain('compare &lt;limit');
    expect(openAngle.svg).toContain('&gt;</tspan>');
  });

  it('handles Markdown image ASCII_DROPPED, URL_REFUSED alt fallback, and empty alt', () => {
    const ascii = renderLabel('![Logo](https://example.com/a.png)', {
      markup: 'markdown',
      image: 'strict',
      format: 'ascii',
    });
    expect(ascii.warnings).toHaveLength(1);
    expect(ascii.warnings[0]).toMatchObject({ code: 'ASCII_DROPPED', feature: 'image' });
    expect(ascii.label.lines[0]?.map((r) => r.text).join('')).toBe('Logo');

    const refused = renderLabel('![Blocked](javascript:alert(1))', {
      markup: 'markdown',
      image: 'strict',
    });
    expect(refused.warnings.map((w) => w.code)).toEqual(['URL_REFUSED']);
    expect(refused.svg).not.toContain('<image');
    expect(refused.svg).toContain('Blocked');

    const emptyAlt = renderLabel('![](https://example.com/a.png)', {
      markup: 'markdown',
      image: 'strict',
    });
    expect(emptyAlt.svg).toContain(
      '<image href="https://example.com/a.png" width="80" height="80" preserveAspectRatio="xMidYMid meet"/>'
    );
  });

  it('keeps [text]() empty destination, backtick code spans, and tagsOnly literal', () => {
    const emptyDest = renderLabel('items[0]()', { markup: 'markdown' });
    expect(emptyDest.svg).not.toContain('<a ');
    expect(emptyDest.svg).toContain('items[0]()');

    const code = renderLabel('`[Docs](https://example.com)` and `![Logo](a.png)`', {
      markup: 'markdown',
      image: 'strict',
    });
    expect(code.svg).not.toContain('<a ');
    expect(code.svg).not.toContain('<image');

    const title = renderLabel('[Docs](https://example.com)', {
      markup: 'markdown',
      tagsOnly: true,
    });
    expect(title.svg).not.toContain('<a ');
    expect(title.svg).toContain('[Docs](https://example.com)');
  });

  it('scans adversarial unclosed tags and brackets in strictly linear time', () => {
    const builders: ((n: number) => string)[] = [
      (n) => '<a x="'.repeat(n),
      (n) => '<a ' + 'x="'.repeat(n),
      (n) => '<a x="' + "<a y='".repeat(n) + '>',
      (n) => '['.repeat(n) + ']()',
      (n) => '[a]('.repeat(n) + ')',
      (n) => '[a](()'.repeat(n) + ' x)',
      (n) => '[<img src="a" alt="' + '<a '.repeat(n) + '>',
      (n) => '[<a ' + 'a=1 '.repeat(n) + '!>',
      (n) => '[<a x="' + "<b y='".repeat(n) + ' !>',
      (n) => '['.repeat(n) + 'a' + '](b '.repeat(n) + ')',
    ];
    const inline = inlineSpans([], () => undefined, 'svg', undefined, [], { image: 'strict' });
    for (const build of builders) {
      const small = build(500);
      const large = build(4000);
      const run = (s: string) =>
        layoutLabel(s, font, Infinity, tableMeasurer, { markup: 'markdown', inline });
      let reps = 1;
      for (;;) {
        const t0 = Date.now();
        for (let r = 0; r < reps; r++) run(small);
        if (Date.now() - t0 >= 8 || reps >= 256) break;
        reps *= 2;
      }
      let minRatio = Infinity;
      for (let trial = 0; trial < 3; trial++) {
        const t0 = Date.now();
        for (let r = 0; r < reps; r++) run(small);
        const dSmall = Math.max(1, Date.now() - t0);
        const t1 = Date.now();
        for (let r = 0; r < reps; r++) run(large);
        minRatio = Math.min(minRatio, (Date.now() - t1) / dSmall);
      }
      expect(minRatio).toBeLessThan(24);
    }
  });
});
