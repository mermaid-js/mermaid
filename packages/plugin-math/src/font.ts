// cspell:words mathjax smallop largeop tex-variant xtwoheadrightarrow widecheck widehat overgroup undergroup stretchv
import { MathJaxTexFont } from '@mathjax/mathjax-tex-font/js/svg.js';
import { H } from '@mathjax/src/js/output/common/Direction.js';
import type {
  CharData,
  CharDataArray,
  CharMap,
  CharMapMap,
  DelimiterData,
  DelimiterMap,
} from '@mathjax/src/js/output/common/FontData.js';
import type { SvgCharOptions } from '@mathjax/src/js/output/svg/FontData.js';

const RE_FONT_PATH_TOKEN = /[A-Za-z]|-?\d+(?:\.\d+)?/g;

/** Rewrites every `(x, y)` pair in a MathJax SVG font path string (implicit leading `M`, `L`/`C` ops). */
function mapFontPath(p: string, map: (x: number, y: number) => readonly [number, number]): string {
  RE_FONT_PATH_TOKEN.lastIndex = 0;
  let out = '';
  let pendingX: number | undefined;
  let match: RegExpExecArray | null;
  while ((match = RE_FONT_PATH_TOKEN.exec(p)) !== null) {
    const tok = match[0];
    if (/[A-Za-z]/.test(tok)) {
      out += tok;
      pendingX = undefined;
      continue;
    }
    const n = Number(tok);
    if (pendingX === undefined) {
      pendingX = n;
      continue;
    }
    const [nx, ny] = map(pendingX, n);
    pendingX = undefined;
    for (const v of [nx, ny]) {
      const rounded = Math.round(v * 1000) / 1000;
      if (out.length > 0 && !/[A-Za-z]$/.test(out) && rounded >= 0) out += ' ';
      out += String(rounded);
    }
  }
  return out;
}

const WIDE_ACCENT_VARIANTS = ['-smallop', '-largeop', '-size3', '-size4', '-tex-variant'] as const;

function asGlyph(
  entry: CharData<SvgCharOptions> | undefined
): CharDataArray<SvgCharOptions> | undefined {
  return Array.isArray(entry) ? entry : undefined;
}

/**
 * MathJaxTexFont has 5 stretchy circumflex sizes (0x2C6) but no wide caron (0x2C7).
 * Reflecting each 0x2C6 outline vertically around its bbox midpoint yields widecheck glyphs (D933).
 */
function addWidecheckGlyphs(
  base: CharMapMap<SvgCharOptions>,
  chars: CharMapMap<SvgCharOptions>
): void {
  for (const variant of WIDE_ACCENT_VARIANTS) {
    const hat = asGlyph(base[variant]?.[0x2c6]);
    const opts = hat?.[3];
    if (!hat || !opts?.p) continue;
    const [h, d, w] = hat;
    const ySum = (h - d) * 1000;
    chars[variant] = {
      ...base[variant],
      0x2c7: [h, d, w, { ...opts, p: mapFontPath(opts.p, (x, y) => [x, ySum - y]) }],
    };
  }
}

/**
 * MathJaxTexFont lists `sizes: [1]` for `0x23DC` (`\overgroup`) and `0x23DD` (`\undergroup`) without
 * providing them in `normal`, causing short bases (`< 1em`) to fall back to a serif `<text>` glyph.
 * Joining the existing size4 left/right halves (width 0.45em each) gives a clean 0.9em base glyph.
 */
function addGroupArcGlyphs(
  base: CharMapMap<SvgCharOptions>,
  chars: CharMapMap<SvgCharOptions>
): void {
  const size4 = base['-size4'];
  const joinHalves = (
    leftCode: number,
    rightCode: number,
    h: number,
    d: number
  ): CharDataArray<SvgCharOptions> | undefined => {
    const left = asGlyph(size4?.[leftCode])?.[3]?.p;
    const right = asGlyph(size4?.[rightCode])?.[3]?.p;
    if (!left || !right) return undefined;
    return [h, d, 0.9, { p: `${left}ZM${mapFontPath(right, (x, y) => [x + 450, y])}` }];
  };
  const overArc = joinHalves(0xe150, 0xe151, 0.12, 0.213);
  const underArc = joinHalves(0xe152, 0xe153, 0.333, 0);
  if (!overArc && !underArc) return;
  const normal: CharMap<SvgCharOptions> = { ...base.normal };
  if (overArc) normal[0x23dc] = overArc;
  if (underArc) normal[0x23dd] = underArc;
  chars.normal = normal;
}

function buildChars(base: CharMapMap<SvgCharOptions>): CharMapMap<SvgCharOptions> {
  const chars: CharMapMap<SvgCharOptions> = { ...base };
  addWidecheckGlyphs(base, chars);
  addGroupArcGlyphs(base, chars);
  return chars;
}

function buildDelimiters(base: DelimiterMap<DelimiterData>): DelimiterMap<DelimiterData> {
  const delimiters: DelimiterMap<DelimiterData> = {
    ...base,
    // Upstream @mathjax/mathjax-tex-font bug: 0x21A0 (\xtwoheadrightarrow) puts 0x2212 (minus)
    // as its right piece instead of 0x21A0 (which already exists in -smallop) and uses shaft HDW.
    0x21a0: {
      dir: H,
      sizes: [1],
      stretch: [0, 0x2190, 0x21a0],
      stretchv: [0, 2, 2],
      HDW: [0.417, -0.083, 1],
      hd: [0.27, -0.23],
    },
    // Stretchy horizontal sizes for \widecheck (U+02C7), matching \widehat (U+02C6) (D933).
    0x2c7: {
      dir: H,
      sizes: [0.5, 0.556, 1, 1.444, 1.889],
    },
  };
  // Match the 0.9em joined base arc glyphs added to `normal` above.
  for (const code of [0x23dc, 0x23dd]) {
    const entry = base[code];
    if (entry && typeof entry !== 'string') {
      delimiters[code] = { ...entry, sizes: [0.9] };
    }
  }
  return delimiters;
}

/**
 * Lazily builds a `MathJaxTexFont` subclass with delimiter and glyph fixes (#9232, D933),
 * without mutating `MathJaxTexFont`'s tables or doing work in module scope (DESIGN §14).
 */
export function createMermaidTexFont(): typeof MathJaxTexFont {
  return class MermaidTexFont extends MathJaxTexFont {
    protected static override defaultDelimiters = buildDelimiters(MathJaxTexFont.defaultDelimiters);
    protected static override defaultChars = buildChars(MathJaxTexFont.defaultChars);
  };
}
