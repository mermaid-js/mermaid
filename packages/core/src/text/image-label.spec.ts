import { describe, expect, it } from 'vitest';
import { assertInert, streamWriter } from '../svg/index.ts';
import { hostileLabelSources } from '../svg/testing/index.ts';
import type { SecurityLevel } from '../svg/index.ts';
import { inlineSpans, MAX_BOXES, type InlineProvider } from './inline.ts';
import { layoutLabel, type BoxRun, type LabelOptions } from './label.ts';
import { tableMeasurer, type FontKey } from './index.ts';
import { tagsOnly } from './tags-only.ts';

const font: FontKey = { family: 'arial', size: 16, weight: 400 };
const PNG_DATA =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

interface WarnMsg {
  readonly code: string;
  readonly message: string;
  readonly feature?: string;
}

function renderLabel(
  raw: string,
  options: {
    image?: SecurityLevel;
    format?: 'svg' | 'ascii';
    markup?: LabelOptions['markup'];
    maxWidth?: number;
    tagsOnly?: boolean;
    providers?: readonly InlineProvider[];
  } = {}
) {
  const warnings: WarnMsg[] = [];
  const base = inlineSpans(
    options.providers ?? [],
    (w) => void warnings.push(w),
    options.format ?? 'svg',
    undefined,
    [],
    { image: options.image }
  );
  const inline = options.tagsOnly ? tagsOnly(base) : base;
  const label = layoutLabel(raw, font, options.maxWidth ?? Infinity, tableMeasurer, {
    markup: options.markup,
    inline,
  });
  const w = streamWriter();
  w.open('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [0, 0, 200, 200] });
  w.label(label, 100, 100);
  w.close();
  const svg = w.finish();
  assertInert(svg, { securityLevel: options.image ?? 'strict' });
  return { label, svg, warnings, inline: base };
}

describe('SVG <img> labels in layoutLabel', () => {
  it('draws <img> as literal text when imageLabels is off (D801)', () => {
    const { svg, warnings } = renderLabel(
      "<img src='https://example.com/a.png' width='40' height='40' />"
    );
    expect(svg).not.toContain('<image');
    expect(svg).toContain('&lt;img');
    expect(warnings).toEqual([]);
  });

  it('draws a data: URI in an <img> written as text shortened to its media type (#9282)', () => {
    const payload = 'iVBORw0KGgo'.repeat(200);
    const { label, svg } = renderLabel(
      `<img alt='a &amp; b' src='data:image/png;base64,${payload}' width='40' height='40'/>`
    );
    expect(svg).not.toContain('<image');
    expect(svg).not.toContain('iVBORw0KGgo');
    expect(svg).toContain("data:image/png;base64,…'");
    // The rest of the tag is drawn as before: its entities decode.
    expect(svg).toContain("alt='a &amp; b'");
    expect(svg).not.toContain('&amp;amp;');
    expect(label.lines).toHaveLength(1);
    expect(label.width).toBeLessThan(600);
  });

  // The text a label draws, its runs joined.
  const drawnText = (raw: string): string =>
    renderLabel(raw)
      .label.lines.flat()
      .map((r) => r.text)
      .join('');
  const B64 = 'iVBORw0KGgo'.repeat(40);

  it.each([
    [
      'a double-quoted src',
      `<img src="data:image/gif;base64,${B64}">`,
      '<img src="data:image/gif;base64,…">',
    ],
    [
      'an unquoted src',
      `<img src=data:image/png;base64,${B64} width=4>`,
      '<img src=data:image/png;base64,… width=4>',
    ],
    [
      'an unquoted self-closing src',
      `<img src=data:image/png;base64,${B64}/>`,
      '<img src=data:image/png;base64,…/>',
    ],
    [
      'a src after a slash',
      `<img/src='data:image/png;base64,${B64}'>`,
      "<img/src='data:image/png;base64,…'>",
    ],
    [
      'white space before the URI',
      `<img src=" data:image/png;base64,${B64}" width="40"/>`,
      '<img src=" data:image/png;base64,…" width="40"/>',
    ],
    [
      'an upper-case SRC and DATA:',
      `<IMG SRC='DATA:image/png;base64,${B64}'>`,
      "<IMG SRC='DATA:image/png;base64,…'>",
    ],
    ['a URI without a comma', `<img src='data:${'a'.repeat(300)}'>`, "<img src='data:…'>"],
    [
      'a header longer than 64 characters',
      `<img src='data:${'x'.repeat(70)},AAAA'>`,
      "<img src='data:…'>",
    ],
    [
      'the first src with a value',
      `<img src src='data:a,${B64}' src='data:b,${B64}'>`,
      `<img src src='data:a,…' src='data:b,${B64}'>`,
    ],
  ])('shortens the data: payload of %s (#9282)', (_, raw, drawn) => {
    expect(drawnText(raw)).toBe(drawn);
  });

  it.each([
    [
      'src=data: in another attribute',
      `<img title="use src='data:image/png;base64,AAAA" src="https://example.com/a.png"/>`,
    ],
    [
      'an unquoted src=data: in a title',
      "<img title='use src=data:x,y' src='https://example.com/a.png'/>",
    ],
    [
      'a data: URI in another attribute',
      "<img src='https://example.com/a.png' title='data:x,keep'>",
    ],
    ['an empty payload', "<img src='data:image/png;base64,'>"],
    ['a data: URI outside <img>', "<a href='data:text/plain,abc'>x</a> <image src='data:a,b'>"],
  ])('draws %s as written (#9282)', (_, raw) => {
    expect(drawnText(raw)).toBe(raw.replace(/<a href='[^']*'>(x)<\/a>/, '$1'));
  });

  it('shortens the data: URI of src, not of an alt that names one (#9282)', () => {
    expect(drawnText(`<img alt="use src='data:x,y'" src='data:image/png;base64,${B64}'/>`)).toBe(
      `<img alt="use src='data:x,y'" src='data:image/png;base64,…'/>`
    );
  });

  it.each([
    [
      'before its src',
      `<img alt='<img src=data:a,BBBB>' src='data:b,${B64}'>`,
      "<img alt='<img src=data:a,BBBB>' src='data:b,…'>",
    ],
    [
      'after its src',
      `<img src='data:b,${B64}' alt='<img src=data:a,BBBB>'>`,
      "<img src='data:b,…' alt='<img src=data:a,BBBB>'>",
    ],
  ])('shortens only the outer data: URI of an <img> naming another %s (#9282)', (_, raw, drawn) => {
    expect(drawnText(raw)).toBe(drawn);
  });

  it('shortens a data: URI after an <img> that names one, in its own tag (#9282)', () => {
    expect(drawnText(`<img src='data:b,${B64}' alt='x'> <img src='data:c,${B64}'>`)).toBe(
      "<img src='data:b,…' alt='x'> <img src='data:c,…'>"
    );
  });

  it.each([
    ['a code span', `<img alt='\`' src='data:x,${B64}' title='\`'>`],
    ['a link', `<img alt=[ src='data:x,${B64}' title=](https://example.com)>`],
  ])('shortens a data: URI inside what would read as %s in Markdown (#9282)', (_, raw) => {
    const { label, svg } = renderLabel(raw, {
      markup: 'markdown',
      providers: [{ open: '{{', close: '}}', box: () => undefined }],
    });
    const text = label.lines
      .flat()
      .map((r) => r.text)
      .join('');
    expect(text).toContain('data:x,…');
    expect(svg).not.toContain(B64);
  });

  it('shortens a data: URI whose scheme is written with a character reference (#9282)', () => {
    expect(drawnText(`<img src='d&#97;ta:image/png;base64,${B64}'>`)).toBe(
      "<img src='data:image/png;base64,…'>"
    );
  });

  it('keeps the inline boxes of an <img> whose data: URI is shortened (#9282)', () => {
    const provider: InlineProvider = {
      open: '$$',
      close: '$$',
      box: () => ({
        width: 10,
        height: 10,
        baseline: 8,
        node: { tag: 'rect', attrs: { width: 10, height: 10 } },
      }),
    };
    for (const raw of [
      `<img src='data:x,${B64}' alt='$$x$$'>`,
      `<img alt='$$x$$' src='data:x,${B64}'>`,
    ]) {
      const { svg } = renderLabel(raw, { providers: [provider] });
      expect(svg.match(/<rect\b/g)).toHaveLength(1);
      expect(svg).toContain("data:x,…'");
      expect(svg).not.toContain(B64);
    }
  });

  it('draws a Markdown image that is not drawn as written, data: and all (#9282)', () => {
    const imgs = Array.from({ length: MAX_BOXES }, () => `![](${PNG_DATA})`).join(' ');
    const past = '![src=data:x,y](https://example.com/a.png)';
    const capped = renderLabel(`${imgs} ${past}`, { image: 'strict', markup: 'markdown' });
    expect(capped.svg).toContain(past);
    const ascii = '![](https://example.com/?src=data:x,y)';
    const text = renderLabel(ascii, { image: 'strict', markup: 'markdown', format: 'ascii' });
    expect(text.svg).toContain(ascii);
  });

  it('shortens the data: URI of an <img> past MAX_BOXES (#9282)', () => {
    const imgs = Array.from({ length: MAX_BOXES }, () => `<img src='${PNG_DATA}'/>`).join('');
    const { svg, warnings } = renderLabel(`${imgs}<img src='data:image/png;base64,${B64}'/>`, {
      image: 'strict',
    });
    expect(svg.match(/<image\b/g)).toHaveLength(MAX_BOXES);
    expect(svg).toContain("&lt;img src='data:image/png;base64,…'/&gt;");
    expect(svg).not.toContain(B64);
    expect(warnings.map((w) => w.code)).toContain('INLINE_LIMIT');
  });

  it('shortens the data: URI of a raw <img> drawn in ascii mode (#9282)', () => {
    const { svg } = renderLabel(`<img src='data:image/png;base64,${'A'.repeat(500)}'/>`, {
      image: 'strict',
      format: 'ascii',
    });
    expect(svg).toContain("data:image/png;base64,…'");
    expect(svg).not.toContain('A'.repeat(20));
  });

  it('converts <img src width height /> into an inert SVG <image> box', () => {
    const { label, svg, warnings } = renderLabel(
      "<img src='https://iconscout.com/ms-icon-310x310.png' width='40' height='40' />",
      { image: 'strict' }
    );
    expect(warnings).toEqual([]);
    expect(label.width).toBe(40);
    expect(label.height).toBe(40);
    expect(svg).toContain(
      '<image href="https://iconscout.com/ms-icon-310x310.png" width="40" height="40" preserveAspectRatio="xMidYMid meet"/>'
    );
    expect(svg).not.toContain('<text');
  });

  it('handles case-insensitive tags, void syntax, unquoted attrs, px suffix, entities and strips unknown attrs', () => {
    const { label, svg, warnings } = renderLabel(
      `<IMG SRC="https://example.com/a.png?x=1&amp;y=2" width=60px height='30px' alt="A &amp; B" onerror="alert(1)" style="width:999px" class="x">`,
      { image: 'strict' }
    );
    expect(warnings).toEqual([]);
    expect(label.width).toBe(60);
    expect(label.height).toBe(30);
    expect(svg).toContain(
      '<image href="https://example.com/a.png?x=1&amp;y=2" width="60" height="30" preserveAspectRatio="xMidYMid meet" aria-label="A &amp; B"/>'
    );
    expect(svg).not.toContain('onerror');
    expect(svg).not.toContain('999');
  });

  it('uses deterministic fallback sizing when width and/or height are omitted or invalid', () => {
    const bothOmitted = renderLabel("<img src='a.png'>", { image: 'strict' });
    expect(bothOmitted.label.width).toBe(80);
    expect(bothOmitted.label.height).toBe(80);

    const widthOnly = renderLabel("<img src='a.png' width='32'>", { image: 'strict' });
    expect(widthOnly.label.width).toBe(32);
    expect(widthOnly.label.height).toBe(32);

    const heightOnly = renderLabel("<img src='a.png' height='48'>", { image: 'strict' });
    expect(heightOnly.label.width).toBe(48);
    expect(heightOnly.label.height).toBe(48);

    const invalid = renderLabel("<img src='a.png' width='100%' height='99999'>", {
      image: 'strict',
    });
    expect(invalid.label.width).toBe(80);
    expect(invalid.label.height).toBe(80);

    const zero = renderLabel("<img src='a.png' width='0' height='-5'>", { image: 'strict' });
    expect(zero.label.width).toBe(80);
    expect(zero.label.height).toBe(80);
  });

  it('places multi-line text above and below the image in markdown mode', () => {
    const { label, svg } = renderLabel(
      "Hello\n<img src='https://iconscout.com/ms-icon-310x310.png' width='40' height='40' />\nThere",
      { image: 'strict', markup: 'markdown' }
    );
    expect(label.lines).toHaveLength(3);
    expect(label.lines[1]?.[0]?.kind).toBe('box');
    const [helloY, thereY] = [...svg.matchAll(/<tspan[^>]*y="([^"]+)"/g)].map((m) => Number(m[1]));
    const imgY = Number(/translate\([^,]+,([^)]+)\)/.exec(svg)?.[1]);
    expect(helloY).toBeLessThan(imgY);
    expect(thereY).toBeGreaterThan(imgY + 40);
  });

  it('places inline image horizontally between surrounding text and centers vertically', () => {
    const { label, svg } = renderLabel("Hello <img src='a.png' width='40' height='40' /> There", {
      image: 'strict',
    });
    expect(label.lines).toHaveLength(1);
    const runs = label.lines[0]!;
    expect(runs).toHaveLength(3);
    expect(runs[0]?.text).toBe('Hello ');
    expect((runs[1] as BoxRun).kind).toBe('box');
    expect((runs[1] as BoxRun).width).toBe(40);
    expect(runs[2]?.text).toBe(' There');
    expect(label.height).toBe(40);
    expect(svg).toContain('<image href="a.png"');
    expect(svg).toContain('Hello ');
    expect(svg).toContain(' There');
  });

  it('keeps <img> inside markdown inline code backticks as literal text', () => {
    const { svg, warnings } = renderLabel("Use `<img src='a.png' width='40' />` here", {
      image: 'strict',
      markup: 'markdown',
    });
    expect(svg).not.toContain('<image');
    expect(svg).toContain("&lt;img src='a.png' width='40' /&gt;");
    expect(warnings).toEqual([]);
  });

  it('refuses unsafe URLs with URL_REFUSED and falls back to alt text or omits the image', () => {
    const js = renderLabel("<img src='javascript:alert(1)' alt='Blocked' />", { image: 'strict' });
    expect(js.svg).not.toContain('<image');
    expect(js.svg).toContain('Blocked');
    expect(js.warnings.map((w) => w.code)).toEqual(['URL_REFUSED']);

    const svgData = renderLabel("<img src='data:image/svg+xml,<svg/>' />", { image: 'strict' });
    expect(svgData.svg).not.toContain('<image');
    expect(svgData.svg).not.toContain('&lt;img');
    expect(svgData.warnings.map((w) => w.code)).toEqual(['URL_REFUSED']);

    const stricterExt = renderLabel("<img src='https://example.com/a.png' alt='Ext' />", {
      image: 'stricter',
    });
    expect(stricterExt.svg).not.toContain('<image');
    expect(stricterExt.svg).toContain('Ext');
    expect(stricterExt.warnings.map((w) => w.code)).toEqual(['URL_REFUSED']);

    const stricterData = renderLabel(`<img src='${PNG_DATA}' width='20' height='20' />`, {
      image: 'stricter',
    });
    expect(stricterData.svg).toContain(`<image href="${PNG_DATA}"`);
    expect(stricterData.warnings).toEqual([]);

    const missingSrc = renderLabel("<img alt='Fallback' />", { image: 'strict' });
    expect(missingSrc.svg).not.toContain('<image');
    expect(missingSrc.svg).toContain('Fallback');
    expect(missingSrc.warnings).toEqual([]);
  });

  it('emits ASCII_DROPPED once in ascii mode and falls back to alt or raw tag', () => {
    const withAlt = renderLabel("<img src='a.png' alt='Logo' /> and <img src='b.png' />", {
      image: 'strict',
      format: 'ascii',
    });
    expect(withAlt.warnings).toHaveLength(1);
    expect(withAlt.warnings[0]).toMatchObject({ code: 'ASCII_DROPPED', feature: 'image' });
    expect(withAlt.inline.notRendered('image')).toBe(true);
    expect(withAlt.label.lines[0]?.map((r) => r.text).join('')).toBe(
      "Logo and <img src='b.png' />"
    );
  });

  it('does not draw image boxes when wrapped with tagsOnly', () => {
    const { svg } = renderLabel("<img src='a.png' width='40' height='40' />", {
      image: 'strict',
      tagsOnly: true,
    });
    expect(svg).not.toContain('<image');
    expect(svg).toContain('&lt;img');
  });

  it('parses Markdown ![alt](url "title") only when imageLabels is enabled and markup is markdown', () => {
    const off = renderLabel('![Logo](https://example.com/a.png "Icon")', { markup: 'markdown' });
    expect(off.svg).not.toContain('<image');
    expect(off.svg).not.toContain('<a ');
    expect(off.svg).toContain('![Logo](https://example.com/a.png &quot;Icon&quot;)');

    const on = renderLabel('![Logo](https://example.com/a.png "Icon")', {
      image: 'strict',
      markup: 'markdown',
    });
    expect(on.warnings).toEqual([]);
    expect(on.label.width).toBe(80);
    expect(on.label.height).toBe(80);
    expect(on.svg).toContain(
      '<image href="https://example.com/a.png" width="80" height="80" preserveAspectRatio="xMidYMid meet" aria-label="Logo"><title>Icon</title></image>'
    );
  });

  it('emits <title> from <img title="…"> and preserves query-param URLs with legacy entity prefixes', () => {
    const titled = renderLabel(
      '<img src="a.png" title="Badge &amp; Co" width="24" height="24" />',
      {
        image: 'strict',
      }
    );
    expect(titled.warnings).toEqual([]);
    expect(titled.svg).toContain(
      '<image href="a.png" width="24" height="24" preserveAspectRatio="xMidYMid meet"><title>Badge &amp; Co</title></image>'
    );

    const url = 'https://example.com/api?a=1&region=us&timestamp=1&copy=2&lt_min=5';
    const escaped =
      'https://example.com/api?a=1&amp;region=us&amp;timestamp=1&amp;copy=2&amp;lt_min=5';
    const query = renderLabel(`<img src="${url}" width="24" height="24" />`, { image: 'strict' });
    expect(query.warnings).toEqual([]);
    expect(query.svg).toContain(`href="${escaped}"`);
  });

  it('preserves query parameters in src without legacy semicolon-less entity mangling', () => {
    const { svg, warnings } = renderLabel(
      "<img src='https://example.com/a.png?a=1&copy=2&region=us&lt=5&amp;ok=1' width='40' height='40' alt='A &amp; B &copy=1' />",
      { image: 'strict' }
    );
    expect(warnings).toEqual([]);
    expect(svg).toContain(
      'href="https://example.com/a.png?a=1&amp;copy=2&amp;region=us&amp;lt=5&amp;ok=1"'
    );
    expect(svg).toContain('aria-label="A &amp; B &amp;copy=1"');
  });

  it('caps <img> and Markdown ![alt](url) boxes at MAX_BOXES (32) per label and shares the cap with inline providers', () => {
    const forty = Array.from(
      { length: MAX_BOXES + 8 },
      (_, i) => `<img src='https://example.com/${i}.png' width='10' height='10' />`
    ).join(' ');
    const { svg, warnings } = renderLabel(forty, { image: 'strict' });
    expect(svg.match(/<image\b/g)).toHaveLength(MAX_BOXES);
    expect(warnings.map((w) => w.code)).toEqual(['INLINE_LIMIT']);
    expect(svg).toContain(`&lt;img src='https://example.com/${MAX_BOXES}.png'`);

    const fortyMd = Array.from(
      { length: MAX_BOXES + 4 },
      (_, i) => `![i${i}](https://example.com/${i}.png)`
    ).join(' ');
    const mdCap = renderLabel(fortyMd, { image: 'strict', markup: 'markdown' });
    expect(mdCap.svg.match(/<image\b/g)).toHaveLength(MAX_BOXES);
    expect(mdCap.svg).not.toContain('<a ');
    expect(mdCap.warnings.map((w) => w.code)).toEqual(['INLINE_LIMIT']);
    expect(mdCap.svg).toContain(`![i${MAX_BOXES}](https://example.com/${MAX_BOXES}.png)`);

    const provider: InlineProvider = {
      open: '[[',
      close: ']]',
      box: () => ({
        width: 10,
        height: 10,
        baseline: 8,
        node: { tag: 'rect', attrs: { width: 10, height: 10 } },
      }),
    };
    const mixed = `${Array(30).fill('[[x]]').join(' ')} ${Array(5)
      .fill("<img src='a.png' width='10' height='10' />")
      .join(' ')}`;
    const shared = renderLabel(mixed, { image: 'strict', providers: [provider] });
    expect(shared.svg.match(/<image\b/g)).toHaveLength(2);
    expect(shared.warnings.map((w) => w.code)).toEqual(['INLINE_LIMIT']);
  });

  it('handles unquoted attribute values containing quotes and apostrophes', () => {
    const apos = renderLabel(
      `<img alt=it's src="https://example.com/a.png" width="24" height="24">`,
      {
        image: 'strict',
      }
    );
    expect(apos.warnings).toEqual([]);
    expect(apos.svg).toContain(
      '<image href="https://example.com/a.png" width="24" height="24" preserveAspectRatio="xMidYMid meet" aria-label="it\'s"/>'
    );

    const dbl = renderLabel(
      `<img alt=a"b src="https://example.com/a.png" width="24" height="24">`,
      {
        image: 'strict',
      }
    );
    expect(dbl.warnings).toEqual([]);
    expect(dbl.svg).toContain(
      '<image href="https://example.com/a.png" width="24" height="24" preserveAspectRatio="xMidYMid meet" aria-label="a&quot;b"/>'
    );

    const shortenedAfterApos = drawnText(`<img alt=it's src='data:image/png;base64,${B64}'>`);
    expect(shortenedAfterApos).toBe(`<img alt=it's src='data:image/png;base64,…'>`);
  });

  it('uses the first src attribute even when it is valueless (HTML5 first-attribute-wins)', () => {
    const withAlt = renderLabel('<img src src="https://example.com/a.png" alt="Fallback" />', {
      image: 'strict',
    });
    expect(withAlt.warnings).toEqual([]);
    expect(withAlt.svg).not.toContain('<image');
    expect(withAlt.svg).toContain('Fallback');

    const noAlt = renderLabel('<img src src="https://example.com/a.png" />', {
      image: 'strict',
    });
    expect(noAlt.warnings).toEqual([]);
    expect(noAlt.svg).not.toContain('<image');
    expect(noAlt.svg).not.toContain('&lt;img');

    const prefix = renderLabel('<img 1src src="https://example.com/a.png" alt="Fallback" />', {
      image: 'strict',
    });
    expect(prefix.warnings).toEqual([]);
    expect(prefix.svg).toContain('<image href="https://example.com/a.png"');

    const nbsp = renderLabel('<img alt=x\u00A0src="https://example.com/a.png" />', {
      image: 'strict',
    });
    expect(nbsp.warnings).toEqual([]);
    expect(nbsp.svg).not.toContain('<image');
  });

  it('keeps every hostileLabelSources() payload inert across strict, stricter, and loose', () => {
    const hostile = hostileLabelSources();
    expect(hostile.length).toBeGreaterThan(0);
    for (const securityLevel of ['strict', 'stricter', 'loose'] as const) {
      for (const markup of ['plain', 'markdown'] as const) {
        for (const [, source] of hostile) {
          renderLabel(source, { image: securityLevel, markup });
        }
      }
    }
  });
});
