// CSS absolute-size keywords (medium = 16px) and the relative ones as a step of 1.2.
const SIZE_KEYWORDS: Readonly<Record<string, number>> = {
  'xx-small': 9,
  'x-small': 10,
  small: 13,
  medium: 16,
  large: 18,
  'x-large': 24,
  'xx-large': 32,
};
// px per unit; `em`, `ex`, `ch` and `%` are relative to the label's own font size.
const PX_PER: Readonly<Record<string, number>> = {
  '': 1,
  px: 1,
  pt: 4 / 3,
  pc: 16,
  in: 96,
  cm: 96 / 2.54,
  mm: 96 / 25.4,
  rem: 16,
};
const RELATIVE: Readonly<Record<string, number>> = { em: 1, ex: 0.5, ch: 0.5, '%': 0.01 };
const RE_FONT_SIZE = /^(\d+(?:\.\d+)?|\.\d+)([a-z%]*)$/i;
const RE_SIGNED_LENGTH = /^(-?(?:\d+(?:\.\d+)?|\.\d+))([a-z%]*)$/i;

function resolveLengthPx(
  v: string,
  base: number,
  pattern: RegExp,
  allowPercent: boolean
): number | undefined {
  const m = pattern.exec(v);
  if (!m) return undefined;
  const n = Number(m[1]);
  const unit = m[2] ?? '';
  if (PX_PER[unit] !== undefined) return n * PX_PER[unit];
  if ((allowPercent || unit !== '%') && RELATIVE[unit] !== undefined)
    return n * RELATIVE[unit] * base;
  return undefined;
}

/**
 * A checked `font-size` in px, measured as the browser draws it: units and keywords resolved
 * against `base`. Undefined for what has no fixed size here (`vw`, `vh`).
 */
export function fontSizePx(value: unknown, base: number): number | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  const v = String(value).trim().toLowerCase();
  if (v === 'smaller') return base / 1.2;
  if (v === 'larger') return base * 1.2;
  if (SIZE_KEYWORDS[v] !== undefined) return SIZE_KEYWORDS[v];
  return resolveLengthPx(v, base, RE_FONT_SIZE, true);
}

/**
 * A checked `letter-spacing` in px, measured as the browser draws it: `normal` is 0 and signed
 * length units resolve against `base`. Undefined for what has no fixed size here (`vw`, `vh`, `%`).
 */
export function letterSpacingPx(value: unknown, base: number): number | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  const v = String(value).trim().toLowerCase();
  if (v === 'normal') return 0;
  return resolveLengthPx(v, base, RE_SIGNED_LENGTH, false);
}
