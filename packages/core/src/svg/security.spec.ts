import { describe, expect, it } from 'vitest';
import {
  assertInert,
  checkColor,
  checkFilter,
  checkLinkTarget,
  checkStyle,
  checkUrl,
  inertProblem,
  pathBuilder,
  reducedMotionStyle,
  streamWriter,
  themeRef,
  themeStyleSheet,
  translate,
  treeWriter,
  type LabelLink,
  type SecurityLevel,
  type SvgWriter,
} from './index.ts';
import type { LabelBoxSpan } from './writer.ts';
import { PAYLOADS, V12_XSS_CASES } from './testing/index.ts';

// Writes hostile input through every writer entry point a renderer uses, the way a renderer
// would: text and labels as text, ids and classes as attributes, links through checkUrl,
// targets through checkLinkTarget, styles through checkStyle, colours through checkColor.
function document(
  w: SvgWriter,
  input: {
    text?: readonly string[];
    urls?: readonly string[];
    styles?: readonly string[];
    values?: readonly string[];
  },
  securityLevel: SecurityLevel
): void {
  w.open('svg', {
    xmlns: 'http://www.w3.org/2000/svg',
    viewBox: [0, 0, 100, 100],
    role: 'img',
    'aria-labelledby': 'p-title',
  });
  for (const t of input.text ?? []) {
    w.open('title', { id: t });
    w.text(t);
    w.close();
    w.open('g', { class: t, 'data-id': t, transform: translate(1, 2) });
    w.label(
      {
        lines: [[{ text: t }], [{ text: t, bold: true }]],
        lineHeight: 20,
        height: 40,
        baseline: 14,
      },
      0,
      0,
      { class: t }
    );
    w.close();
  }
  for (const u of input.urls ?? []) {
    w.open('a', { href: checkUrl(u, { securityLevel }), target: checkLinkTarget(u) ?? '_blank' });
    w.open('title');
    w.text(u);
    w.close();
    w.close();
  }
  for (const s of input.styles ?? []) {
    const style = checkStyle(s.split(','));
    w.leaf('rect', { ...style.shape, width: 1, height: 1 });
    w.open('text', style.text);
    w.text(s);
    w.close();
  }
  for (const v of input.values ?? []) {
    w.leaf('rect', { fill: checkColor(v), stroke: checkColor(v), class: v });
    const style = checkStyle([`font-family:${v}`, `fill:${v}`]);
    w.open('text', style.text);
    w.text(v);
    w.close();
  }
  w.close();
}

const LEVELS: SecurityLevel[] = ['loose', 'strict', 'stricter'];

describe('v12 XSS/GHSA cases', () => {
  for (const c of V12_XSS_CASES) {
    it(`stay inert through the writer: ${c.id}`, () => {
      for (const securityLevel of LEVELS) {
        const s = streamWriter();
        document(s, c, securityLevel);
        const t = treeWriter();
        document(t, c, securityLevel);
        const out = s.finish();
        expect(t.finish()).toBe(out);
        assertInert(out, { securityLevel });
        expect(out).not.toMatch(/<(?:script|style|img|iframe|foreignObject|div|p)\b/i);
      }
    });
  }
});

describe('hostile payloads', () => {
  it('stay inert in every entry point', () => {
    for (const p of PAYLOADS) {
      for (const securityLevel of LEVELS) {
        const w = streamWriter();
        document(
          w,
          { text: [p], urls: [p], styles: [`fill:${p}`, `${p}:red`, `stroke:${p}`], values: [p] },
          securityLevel
        );
        assertInert(w.finish(), { securityLevel });
      }
    }
  });

  it('never write <style> in default output', () => {
    const w = streamWriter();
    document(w, { text: PAYLOADS, urls: PAYLOADS, styles: PAYLOADS, values: PAYLOADS }, 'strict');
    const out = w.finish();
    expect(out).not.toContain('<style');
    // @ts-expect-error -- <style> is not a tag the writer knows
    expect(() => streamWriter().open('style')).toThrow(TypeError);
  });
});

describe('assertInert', () => {
  const OK = [
    '',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" width="100%" role="img"><g class="a"><rect x="1" y="-2.5" width="3" height="4"/></g></svg>',
    '<a href="https://example.com/?a=1&amp;b=2" target="_blank" rel="noopener noreferrer"/>',
    '<a href="/relative"><text x="0" y="0">a &lt; b &amp; &#169;</text></a>',
    '<svg style="max-width:10px;--_pf:var(--mermaid-primaryColor,#fff)"/>',
    '<path d="M0,0L10,10C1,2 3,4 5,6Z" transform="translate(1,2) rotate(45)"/>',
    '<rect filter="var(--_ds)"/>',
    '<rect filter="drop-shadow(4px 4px 0 rgb(0 0 0 / 0.06))"/>',
    '<rect filter="none"/>',
    '<g data-color-id="color-0"/>',
    '<g data-color-id="color-11"/>',
    '<path fill-rule="evenodd" clip-rule="nonzero" d="M0 0h4v4z"/>',
    '<svg style="--_ds:var(--mermaid-dropShadow,drop-shadow(4px 4px 0 rgb(0 0 0 / 0.06)))"/>',
  ];
  for (const svg of OK) {
    it(`accepts ${svg.slice(0, 60)}`, () => {
      expect(inertProblem(svg)).toBeUndefined();
    });
  }

  // What the v12 attacks would have produced if they got through, plus structural tricks.
  const BAD = [
    '<script>alert(1)</script>',
    '<svg><style>*{background:red}</style></svg>',
    '<foreignObject><div>x</div></foreignObject>',
    '<image href="x" onerror="xssAttack()"/>',
    '<g onload="alert(1)"/>',
    '<a href="javascript:xssAttack()">x</a>',
    '<a href="JaVaScRiPt:alert(1)"/>',
    '<a href="&#106;avascript:alert(1)"/>',
    '<a href=" &#x09;javascript:alert(1)"/>',
    '<a href="java&#x0A;script:alert(1)"/>',
    '<a href="%6A%61%76%61%73%63%72%69%70%74:alert(1)"/>',
    '<a href="data:text/html,x"/>',
    '<a href="//evil.example/x"/>',
    '<a href="\\\\evil.example\\x"/>',
    '<a href="https://example.com" target="_blank"/>',
    '<a href="https://example.com" target="frame"/>',
    '<g href="https://example.com"/>',
    '<rect fill="url(https://evil.example/x.svg#a)"/>',
    '<rect filter="url(#drop-shadow)"/>',
    '<rect filter="url(https://evil.example/f.svg#x)"/>',
    '<rect filter="blur(2px)"/>',
    '<rect filter="var(--evil)"/>',
    '<rect filter="drop-shadow(4px 4px 0 red) url(#x)"/>',
    '<rect filter="drop-shadow(4px 4px 0 red);x:y"/>',
    '<rect filter="drop-shadow(999999px 999999px 999999px red)"/>',
    '<g data-color-id="red"/>',
    '<g data-color-id="color-1;x"/>',
    '<g data-color-id="color-1234"/>',
    '<path fill-rule="url(#a)"/>',
    '<path clip-rule="inherit;x:y"/>',
    '<rect style="background:url(x)"/>',
    '<rect style="background:red"/>',
    '<rect style="fill:red;}body{x:y"/>',
    '<rect x="1)expression(alert(1)"/>',
    '<rect x="NaN"/>',
    '<path d="M0,0 url(x)"/>',
    '<g transform="translate(1,2) url(x)"/>',
    '<g xmlns="http://www.w3.org/1999/xhtml"/>',
    '<text>a & b</text>',
    '<text>a > b</text>',
    '<g class="a" class="b"/>',
    '<g class=a/>',
    '<g class="a>',
    '<g>',
    '</g>',
    '<g></text>',
    '<!-- comment -->',
    '<![CDATA[x]]>',
    '<?xml version="1.0"?>',
    '<!DOCTYPE svg>',
    '<text>\u0000</text>',
    '<svg:script/>',
  ];
  for (const svg of BAD) {
    it(`refuses ${JSON.stringify(svg).slice(0, 70)}`, () => {
      expect(inertProblem(svg)).toBeTypeOf('string');
      expect(() => assertInert(svg)).toThrow(/not inert/);
    });
  }

  // A numeric character reference is decoded after the whole markup has passed the XML
  // character check, so these reach the attribute rules. `\x0b` and `\x0c` are not XML
  // whitespace and `esc()` drops them, so a validator that took `\s` in its character class
  // accepted a value the writer would mangle (#9258). `\s` also took non-ASCII whitespace.
  const NON_XML_SPACE = ['\x0b', '\x0c', '\u00a0', '\u2028'];
  for (const [name, tag, before, after] of [
    ['d', 'path', 'M0', '10'],
    ['points', 'polygon', '0,0', '1,1'],
    ['viewBox', 'svg', '0 0', '10 10'],
    ['transform', 'g', 'translate(1', '2)'],
  ] as const) {
    for (const c of NON_XML_SPACE) {
      const ref = `&#${c.charCodeAt(0)};`;
      it(`refuses U+${c.charCodeAt(0).toString(16)} decoded into ${name}`, () => {
        expect(inertProblem(`<${tag} ${name}="${before}${ref}${after}"/>`)).toBe(
          `${name}="${before}${c}${after}"`
        );
      });
    }
  }

  it('still takes tab, LF and CR as whitespace, which escAttr writes as references', () => {
    for (const c of ['\t', '\n', '\r']) {
      const ref = `&#${c.charCodeAt(0)};`;
      expect(inertProblem(`<path d="M0${ref}10"/>`)).toBeUndefined();
      expect(inertProblem(`<polygon points="0,0${ref}1,1"/>`)).toBeUndefined();
      expect(inertProblem(`<svg viewBox="0 0${ref}10 10"/>`)).toBeUndefined();
      expect(inertProblem(`<g transform="translate(1${ref}2)"/>`)).toBeUndefined();
    }
  });

  it('refuses scheme links at the stricter level', () => {
    const svg = '<a href="https://example.com"/>';
    expect(inertProblem(svg)).toBeUndefined();
    expect(inertProblem(svg, { securityLevel: 'strict' })).toBeUndefined();
    expect(inertProblem(svg, { securityLevel: 'loose' })).toBeUndefined();
    expect(inertProblem(svg, { securityLevel: 'stricter' })).toMatch(/scheme/);
  });

  it('re-checks output after a postRender hook edits the tree', () => {
    const w = treeWriter();
    w.open('a', { href: checkUrl('/ok', {}) });
    w.close();
    const [link] = w.tree.find({ tag: 'a' });
    // An untyped hook gets past the type system; the post-hook check still catches it.
    w.tree.setAttr(link!, 'href', 'javascript:alert(1)' as never);
    expect(() => assertInert(w.finish())).toThrow(/scheme/);
  });
});

describe('checkFilter: the drop-shadow allow-list (#85)', () => {
  const OK: [string, string][] = [
    ['none', 'none'],
    ['drop-shadow(4px 4px 0 rgb(0 0 0 / 0.06))', 'drop-shadow(4px 4px 0 rgb(0 0 0 / 0.06))'],
    ['  drop-shadow(4px 4px 0px #000)  ', 'drop-shadow(4px 4px 0px #000)'],
    ['drop-shadow(-2px 3px)', 'drop-shadow(-2px 3px)'],
    [
      'drop-shadow(1px 1px 2px red) drop-shadow(0 0 1px blue)',
      'drop-shadow(1px 1px 2px red) drop-shadow(0 0 1px blue)',
    ],
    [
      'drop-shadow(4px 4px 0 var(--mermaid-shadowColor))',
      'drop-shadow(4px 4px 0 var(--mermaid-shadowColor))',
    ],
  ];
  it.each(OK)('accepts %s', (input, out) => {
    expect(checkFilter(input)).toBe(out);
  });

  it.each([
    '',
    'url(#drop-shadow)',
    'url(https://evil.example/f.svg#x)',
    'drop-shadow(4px 4px 0 red) url(#x)',
    'blur(2px)',
    'drop-shadow(4px)',
    'drop-shadow(4px 4px 0 1px red)',
    'drop-shadow(4px 4px 0 url(x))',
    'drop-shadow(4px 4px 0 expression(alert(1)))',
    'drop-shadow(4px 4px 0 var(--evil))',
    'drop-shadow(4px 4px 0 red',
    'drop-shadow(4px 4px 0 red))',
    'drop-shadow(4px 4px 0 red);fill:red',
    'drop-shadow(4px 4px 0 "red")',
    'javascript:alert(1)',
    'none none',
    ...PAYLOADS,
  ])('refuses %j', (input) => {
    expect(checkFilter(input)).toBeUndefined();
  });

  it('caps every shadow length at 100px, so a filter cannot cost unbounded render time', () => {
    expect(checkFilter('drop-shadow(100px -100px 100px red)')).toBe(
      'drop-shadow(100px -100px 100px red)'
    );
    expect(checkFilter('drop-shadow(6em 6rem 6.25em)')).toBe('drop-shadow(6em 6rem 6.25em)');
    for (const v of [
      'drop-shadow(101px 0)',
      'drop-shadow(0 -101px)',
      'drop-shadow(0 0 101px red)',
      'drop-shadow(7em 0)',
      'drop-shadow(0 0 7rem)',
      'drop-shadow(999999px 999999px 999999px red)',
      Array(4).fill('drop-shadow(999999px 999999px 999999px red)').join(' '),
    ])
      expect(checkFilter(v), v).toBeUndefined();
  });

  it('refuses a negative blur radius, which CSS does not allow', () => {
    expect(checkFilter('drop-shadow(1px 1px -2px red)')).toBeUndefined();
  });

  it('refuses more than four shadows', () => {
    expect(checkFilter(Array(5).fill('drop-shadow(1px 1px)').join(' '))).toBeUndefined();
  });

  it('keeps hostile payloads out of the written filter attribute', () => {
    const w = streamWriter();
    w.open('svg', { xmlns: 'http://www.w3.org/2000/svg' });
    for (const p of PAYLOADS) w.leaf('rect', { filter: checkFilter(p) });
    w.close();
    assertInert(w.finish());
  });
});

describe('cursor attribute', () => {
  it('accepts the one keyword pointer (D605)', () => {
    expect(inertProblem('<g cursor="pointer"/>')).toBeUndefined();
    const w = treeWriter();
    w.open('g', { cursor: 'pointer' });
    w.close();
    expect(w.finish()).toContain('cursor="pointer"');
  });

  for (const v of [
    'default',
    'move',
    'pointer;x:y',
    'url(https://evil.example/c.cur)',
    'Pointer',
    '',
  ]) {
    it(`refuses cursor=${JSON.stringify(v)}`, () => {
      expect(inertProblem(`<g cursor="${v}"/>`)).toBeTypeOf('string');
    });
  }
});

describe('animate element (D606)', () => {
  const ANIMATE =
    '<animate attributeName="stroke-dashoffset" from="900" to="0" dur="20" repeatCount="indefinite"/>';

  it('accepts a dash offset running between two numbers, forever', () => {
    expect(inertProblem(`<g>${ANIMATE}</g>`)).toBeUndefined();
    for (const w of [streamWriter(), treeWriter()]) {
      w.open('g');
      w.leaf('animate', {
        attributeName: 'stroke-dashoffset',
        from: 900,
        to: 0,
        dur: 20,
        repeatCount: 'indefinite',
      });
      w.close();
      expect(w.finish()).toBe(`<g>${ANIMATE}</g>`);
    }
  });

  // What makes SMIL dangerous: another target, a list of values, a trigger, an event, a link.
  for (const attrs of [
    'attributeName="href" from="900" to="0"',
    'attributeName="xlink:href"',
    'attributeName="onclick"',
    'attributeName="stroke-dashoffset;href"',
    'attributeName="stroke-dashoffset" values="javascript:alert(1)"',
    'attributeName="stroke-dashoffset" from="javascript:alert(1)"',
    'attributeName="stroke-dashoffset" to="url(#x)"',
    'attributeName="stroke-dashoffset" dur="1s;x"',
    'attributeName="stroke-dashoffset" begin="x.click"',
    'attributeName="stroke-dashoffset" onbegin="alert(1)"',
    'attributeName="stroke-dashoffset" onrepeat="alert(1)"',
    'attributeName="stroke-dashoffset" href="#x"',
    'attributeName="stroke-dashoffset" attributeType="XML"',
    'attributeName="stroke-dashoffset" repeatCount="1"',
  ]) {
    it(`refuses <animate ${attrs}>`, () => {
      expect(inertProblem(`<g><animate ${attrs}/></g>`)).toBeTypeOf('string');
    });
  }

  for (const tag of ['set', 'animateTransform', 'mpath', 'discard']) {
    it(`refuses <${tag}>`, () => {
      expect(inertProblem(`<g><${tag}/></g>`)).toBe(`element <${tag}>`);
      // @ts-expect-error not an allowed tag
      expect(() => streamWriter().leaf(tag, {})).toThrow(TypeError);
    });
  }
});

describe('step-animation elements and reduced-motion style (D948)', () => {
  it('accepts <animateMotion> with a checked path and numeric keyPoints/keyTimes', () => {
    const path = pathBuilder().moveTo(0, 0).lineTo(100, 0).done();
    const expected =
      '<g><circle cx="10" cy="20" r="4" opacity="0" data-step="2">' +
      '<animateMotion path="M0,0L100,0" keyPoints="0;0;1;1" keyTimes="0;0.333333;0.666667;1" calcMode="linear" dur="3" repeatCount="indefinite"/>' +
      '<animate attributeName="opacity" values="0;1;0" keyTimes="0;0.333333;0.666667" calcMode="discrete" dur="3" repeatCount="indefinite"/>' +
      '</circle></g>';
    for (const w of [streamWriter(), treeWriter()]) {
      w.open('g');
      w.open('circle', { cx: 10, cy: 20, r: 4, opacity: 0, 'data-step': 2 });
      w.leaf('animateMotion', {
        path,
        keyPoints: [0, 0, 1, 1],
        keyTimes: [0, 1 / 3, 2 / 3, 1],
        calcMode: 'linear',
        dur: 3,
        repeatCount: 'indefinite',
      });
      w.leaf('animate', {
        attributeName: 'opacity',
        values: [0, 1, 0],
        keyTimes: [0, 1 / 3, 2 / 3],
        calcMode: 'discrete',
        dur: 3,
        repeatCount: 'indefinite',
      });
      w.close();
      w.close();
      const out = w.finish();
      expect(out).toBe(expected);
      expect(inertProblem(out)).toBeUndefined();
    }
  });

  for (const markup of [
    '<g><animateMotion path="javascript:alert(1)" dur="1" repeatCount="indefinite"/></g>',
    '<g><animateMotion path="M0,0L10,0" begin="x.click" dur="1" repeatCount="indefinite"/></g>',
    '<g><animateMotion path="M0,0L10,0" href="#p" dur="1" repeatCount="indefinite"/></g>',
    '<g><animateMotion path="M0,0L10,0" keyPoints="0;2" keyTimes="0;1" calcMode="linear" dur="1" repeatCount="indefinite"/></g>',
    '<g><animateMotion path="M0,0L10,0" keyPoints="0;1" keyTimes="0.5;1" calcMode="linear" dur="1" repeatCount="indefinite"/></g>',
    '<g><animateMotion path="M0,0L10,0" keyPoints="0;1" keyTimes="0;0.8;0.5" calcMode="linear" dur="1" repeatCount="indefinite"/></g>',
    '<g><animateMotion path="M0,0L10,0" calcMode="spline" dur="1" repeatCount="indefinite"/></g>',
    '<g><animate attributeName="opacity" values="0;alert(1)" keyTimes="0;0.5" calcMode="discrete" dur="2" repeatCount="indefinite"/></g>',
    '<g><path path="M0,0L10,0"/></g>',
    '<g><circle r="4" data-step="0"/></g>',
    '<g><circle r="4" data-step="-1"/></g>',
    '<g><circle r="4" data-step="1.5"/></g>',
    '<g><circle r="4" data-step="1;alert(1)"/></g>',
    '<g><circle r="4" data-step="1e25"/></g>',
  ]) {
    it(`refuses ${markup}`, () => {
      expect(inertProblem(markup)).toBeTypeOf('string');
    });
  }

  it('accepts large safe-integer data-step values and matching durations up to 16+ digits', () => {
    expect(inertProblem('<g><circle r="4" data-step="99999999999"/></g>')).toBeUndefined();
    expect(
      inertProblem(`<g><circle r="4" data-step="${Number.MAX_SAFE_INTEGER}"/></g>`)
    ).toBeUndefined();
    expect(
      inertProblem(
        '<g><animateMotion path="M0,0L10,0" dur="1000000000000000" repeatCount="indefinite"/></g>'
      )
    ).toBeUndefined();
    for (const w of [streamWriter(), treeWriter()]) {
      w.open('g');
      w.leaf('animateMotion', {
        path: pathBuilder().moveTo(0, 0).lineTo(10, 0).done(),
        dur: 0.003,
        repeatCount: 'indefinite',
      });
      w.close();
      const out = w.finish();
      expect(out).toContain('dur="0.003"');
      expect(inertProblem(out)).toBeUndefined();
    }
  });

  it('preserves distinct non-collapsing fixed decimals in keyTimes for very large step counts', () => {
    const path = pathBuilder().moveTo(0, 0).lineTo(100, 0).done();
    const t = 1 / 3_000_000;
    for (const w of [streamWriter(), treeWriter()]) {
      w.open('g');
      w.open('circle', { cx: 0, cy: 0, r: 4, opacity: 0, 'data-step': 1 });
      w.leaf('animateMotion', {
        path,
        keyPoints: [0, 1, 1],
        keyTimes: [0, t, 1],
        calcMode: 'linear',
        dur: 3_000_000,
        repeatCount: 'indefinite',
      });
      w.leaf('animate', {
        attributeName: 'opacity',
        values: [1, 0],
        keyTimes: [0, t],
        calcMode: 'discrete',
        dur: 3_000_000,
        repeatCount: 'indefinite',
      });
      w.leaf('animate', {
        attributeName: 'opacity',
        values: [0, 1e30],
        keyTimes: [0, 2_999_999 / 3_000_000],
        calcMode: 'discrete',
        dur: 3_000_000,
        repeatCount: 'indefinite',
      });
      w.close();
      w.close();
      const out = w.finish();
      expect(out).not.toContain('keyTimes="0;0;1"');
      expect(out).not.toContain('keyTimes="0;0"');
      expect(out).not.toContain('keyTimes="0;1"');
      expect(out).toContain('values="0;1e+30"');
      expect(out).toContain('keyTimes="0;0.0000003333333333;1"');
      expect(out).toContain('keyTimes="0;0.0000003333333333"');
      expect(out).toContain('keyTimes="0;0.9999996666666666"');
      expect(inertProblem(out)).toBeUndefined();
    }
  });

  it('accepts the exact scoped reduced-motion <style> alone or appended to themeStyleSheet', () => {
    const standalone = reducedMotionStyle('m0');
    const soloSvg = `<svg data-p="m0"><style>${standalone}</style></svg>`;
    expect(inertProblem(soloSvg)).toBeUndefined();

    const combined = themeStyleSheet(
      'm0',
      { '--_a': themeRef('--mermaid-a', checkColor('#111')) },
      { '--_a': themeRef('--mermaid-a', checkColor('#eee')) },
      true
    );
    const autoSvg = `<svg data-p="m0"><style>${combined}</style></svg>`;
    expect(inertProblem(autoSvg, { themeStyle: true })).toBeUndefined();
    expect(inertProblem(autoSvg, { themeStyle: false })).toBeTypeOf('string');

    for (const bad of [
      `<svg data-p="m0"><style>${reducedMotionStyle('other')}</style></svg>`,
      `<svg><style>${standalone}</style></svg>`,
      '<svg data-p="m0"><style>@media (prefers-reduced-motion:reduce){svg[data-p=m0] .edge-step-dot,svg[data-p=m0] .edge-step-highlight{display:none}}</style></svg>',
      '<svg data-p="m0"><style>@media (prefers-reduced-motion:reduce){svg[data-p=m0] .edge-step-dot[data-p=m0],svg[data-p=m1] .edge-step-highlight[data-p=m1]{display:none}}</style></svg>',
      '<svg data-p="m0"><style>@media (prefers-reduced-motion:reduce){svg[data-p=m0] .edge-step-dot[data-p=m1],svg[data-p=m0] .edge-step-highlight[data-p=m0]{display:none}}</style></svg>',
      '<svg data-p="m0"><style>@media (prefers-reduced-motion:reduce){*{display:none}}</style></svg>',
      '<svg data-p="m0"><style>@media (prefers-reduced-motion:reduce){svg[data-p=m0] .edge-step-dot[data-p=m0],svg[data-p=m0] .edge-step-highlight[data-p=m0]{background:url(https://evil.example)}}</style></svg>',
    ]) {
      expect(inertProblem(bad)).toBeTypeOf('string');
      expect(inertProblem(bad, { themeStyle: true })).toBeTypeOf('string');
    }
  });
});

describe('inline label links', () => {
  it('stay inert for linked text spans, linked inline boxes, and hostile titles across levels', () => {
    for (const securityLevel of LEVELS) {
      const href = checkUrl(
        securityLevel === 'stricter' ? '/docs' : 'https://example.com/?a=1&b=2',
        {
          securityLevel,
        }
      )!;
      const run = (w: SvgWriter & { finish(): string }) => {
        w.open('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [0, 0, 100, 100] });
        for (const p of PAYLOADS) {
          const link: LabelLink = {
            href,
            target: checkLinkTarget(p) ?? '_blank',
            title: p,
          };
          const boxSpan: LabelBoxSpan = {
            kind: 'box',
            text: p,
            width: 16,
            height: 16,
            baseline: 12,
            node: { tag: 'rect', attrs: { width: 16, height: 16 } },
            link,
          };
          w.label(
            { lines: [[{ text: p, link }]], lineHeight: 16, height: 16, baseline: 12 },
            50,
            20
          );
          w.label(
            {
              lines: [[{ text: p, width: 20, link }, boxSpan]],
              lineHeight: 16,
              height: 16,
              baseline: 12,
            },
            50,
            50
          );
        }
        w.close();
        return w.finish();
      };
      const out = run(streamWriter());
      expect(run(treeWriter())).toBe(out);
      assertInert(out, { securityLevel });
    }
  });
});
