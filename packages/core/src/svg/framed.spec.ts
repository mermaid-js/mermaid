import { describe, expect, it } from 'vitest';
import { checkColor, checkLength, embeddedSvg, streamWriter } from './index.ts';
import { drawFramed, framedSize, titleStrip } from './framed.ts';

describe('embeddedSvg', () => {
  const NS = 'xmlns="http://www.w3.org/2000/svg"';

  it('accepts a self-closing root, even with ">" in an attribute value', () => {
    expect(embeddedSvg(`<svg ${NS}/>`)).toBe(`<svg ${NS}/>`);
    expect(embeddedSvg(`<svg ${NS} aria-label="a>b"/>`)).toBe(`<svg ${NS} aria-label="a>b"/>`);
  });

  it.each([`<svg ${NS}/><svg ${NS}/>`, `<svg ${NS}/><g/>`, `<svg ${NS}></svg><svg ${NS}/>`])(
    'rejects more than one root: %s',
    (svg) => {
      expect(() => embeddedSvg(svg)).toThrow();
    }
  );
});

const INNER = {
  width: 200,
  height: 100,
  svg: embeddedSvg('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"></svg>', {
    securityLevel: 'strict',
  }),
};

function render(
  th: number,
  frame: Parameters<typeof drawFramed>[4],
  panel?: Parameters<typeof drawFramed>[5],
  inner: Parameters<typeof drawFramed>[3] = INNER
): string {
  const w = streamWriter();
  w.open('svg');
  const size = framedSize(inner, { width: th > 0 ? 60 : 0, height: th });
  drawFramed(w, size, th, inner, frame, panel);
  w.close();
  return w.finish();
}

describe('framed embedded diagram helper (ADR-15, D903)', () => {
  it('sizes titled and untitled boxes and computes concentric corners for px lengths only', () => {
    expect(titleStrip(0)).toBe(0);
    expect(titleStrip(16)).toBe(28);
    expect(framedSize(INNER, { width: 60, height: 16 })).toEqual({ width: 216, height: 136 });
    expect(framedSize(INNER, { width: 0, height: 0 })).toEqual({ width: 216, height: 116 });
    expect(framedSize(null, { width: 0, height: 0 })).toEqual({ width: 136, height: 76 });

    const pxNum = render(16, { rx: 12, fill: checkColor('#ececff') }, checkColor('#ffffff'));
    expect(pxNum).toContain(
      '<rect class="embed-panel" x="-100" y="-40" width="200" height="100" rx="4" fill="#ffffff" stroke="none"/>'
    );

    const pxStr = render(16, { rx: checkLength('18px') }, checkColor('#ffffff'));
    expect(pxStr).toContain('class="embed-panel"');
    expect(pxStr).toContain('rx="10"');

    // Non-px CSS units (%, em) do not pretend to be pixels when subtracting the 8 px inset.
    for (const unit of ['20%', '2em', '1.5rem']) {
      const svg = render(16, { rx: checkLength(unit) }, checkColor('#ffffff'));
      const panel = /<rect class="embed-panel"[^>]*\/>/.exec(svg)![0];
      expect(panel, unit).not.toContain(' rx="');
    }
  });

  it('omits the inset panel when panel paint is not passed (backwards compatibility)', () => {
    const svg = render(16, { rx: 12, fill: 'none' });
    expect(svg).not.toContain('embed-panel');
    expect(svg).toContain('<g class="embedded"');
  });
});
