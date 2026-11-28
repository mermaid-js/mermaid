// cspell:ignore atof
// Go's `strconv.ParseFloat(s, 64)` (Go 1.27.4, strconv/atof.go), for the edge corner radius
// that `routedContainerRoundedCornersStayInsideShrink` (routed-container.ts) reads from a style.
// Its only caller, so it lives beside it.
//
// The caller only asks whether the text parses, and to a finite value that is not negative.
// Decimal text is read by `Number`, which rounds correctly as Go does; Go's overflow is an
// error, and `Number`'s infinity is refused too. Underscores follow Go's `underscoreOK`. A
// hexadecimal mantissa of more than 13 digits is rounded here in its own way, not Go's; no style
// holds one.

/** Go's `special`: an optional sign and `inf` or `infinity`, or `nan` without a sign. */
function special(s: string): number | undefined {
  const lower = s.toLowerCase();
  if (lower === 'nan') return NaN;
  const sign = lower.startsWith('-') ? -1 : 1;
  const body = lower.startsWith('+') || lower.startsWith('-') ? lower.slice(1) : lower;
  return body === 'inf' || body === 'infinity' ? sign * Infinity : undefined;
}

const DECIMAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const HEX = /^([+-]?)0[xX]([0-9a-fA-F]*)(?:\.([0-9a-fA-F]*))?[pP]([+-]?\d+)$/;
const DIGIT = /^\d$/;
const HEX_DIGIT = /^[0-9a-fA-F]$/;

/**
 * Go's `underscoreOK`: each underscore of the text after its sign comes between two digits,
 * or between the base prefix and a digit.
 */
function underscoresOK(body: string, hex: boolean): boolean {
  const digit = hex ? HEX_DIGIT : DIGIT;
  for (let i = body.indexOf('_'); i !== -1; i = body.indexOf('_', i + 1)) {
    const before = body[i - 1] ?? '';
    const afterPrefix = hex && i === 2;
    if (!afterPrefix && !digit.test(before)) return false;
    if (!digit.test(body[i + 1] ?? '')) return false;
  }
  return true;
}

/** Go's hexadecimal form: `0x`, a mantissa with an optional point, and a `p` exponent. */
function parseHex(s: string): number | undefined {
  const match = HEX.exec(s);
  if (match === null) return undefined;
  const [, sign, intDigits = '', fracDigits = '', exponent = ''] = match;
  if (intDigits + fracDigits === '') return undefined;
  const scale = Number(exponent) - 4 * fracDigits.length;
  const value = Number.parseInt(intDigits + fracDigits, 16) * 2 ** scale;
  return sign === '-' ? -value : value;
}

/** Go's `strconv.ParseFloat(s, 64)`: the value, or `undefined` where Go returns an error. */
export function parseGoFloat(s: string): number | undefined {
  const named = special(s);
  if (named !== undefined) return named;
  const signLength = s.startsWith('+') || s.startsWith('-') ? 1 : 0;
  const body = s.slice(signLength);
  const hex = body.startsWith('0x') || body.startsWith('0X');
  if (!underscoresOK(body, hex)) return undefined;
  const clean = s.slice(0, signLength) + body.replaceAll('_', '');
  let value: number | undefined;
  if (hex) value = parseHex(clean);
  else if (DECIMAL.test(clean)) value = Number(clean);
  return value !== undefined && Number.isFinite(value) ? value : undefined;
}
