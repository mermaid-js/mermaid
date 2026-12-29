// HTML character references in label text. A small named set covers what labels use; numeric
// references cover the rest. Unknown names stay literal text.

const NAMED: Readonly<Record<string, string>> = {
  // HTML's legacy names, which it also reads without `;` (D709): `LEGACY` takes the first 20.
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  nbsp: '\u00a0',
  shy: '\u00ad',
  copy: '©',
  reg: '®',
  deg: '°',
  plusmn: '±',
  times: '×',
  divide: '÷',
  middot: '·',
  sect: '§',
  para: '¶',
  pound: '£',
  yen: '¥',
  cent: '¢',
  laquo: '«',
  raquo: '»',
  apos: "'",
  trade: '™',
  bull: '•',
  hellip: '…',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  euro: '€',
  larr: '←',
  rarr: '→',
  uarr: '↑',
  darr: '↓',
  harr: '↔',
  rArr: '⇒',
  lArr: '⇐',
  hArr: '⇔',
  ne: '≠',
  le: '≤',
  ge: '≥',
  infin: '∞',
  check: '✓',
  hearts: '♥',
  // ASCII punctuation, which authors write as `#name;` to keep it away from the syntax (#396).
  colon: ':',
  semi: ';',
  vert: '|',
  verbar: '|',
  lpar: '(',
  rpar: ')',
  lsqb: '[',
  rsqb: ']',
  lcub: '{',
  rcub: '}',
  num: '#',
  excl: '!',
  quest: '?',
  commat: '@',
  equals: '=',
  plus: '+',
  comma: ',',
  period: '.',
  sol: '/',
  bsol: '\\',
  grave: '`',
  lowbar: '_',
  percnt: '%',
  dollar: '$',
  ast: '*',
};

// The names of `NAMED` that HTML also decodes without `;`, in text even as the start of a longer
// word (D709). The longest are six letters.
const LEGACY = new Set(Object.keys(NAMED).slice(0, 20));

const RE_ENTITY = /&(?:#(\d+)|#[xX]([\da-fA-F]+)|([A-Za-z][A-Za-z\d]*))(;?)/y;

/**
 * Decodes the character reference starting at `at`, if there is one. By default (or with `'text'`),
 * follows HTML text rules (D709): a numeric reference or a legacy name needs no `;`. With
 * `'attribute'`, follows HTML attribute rules: a numeric reference needs no `;`, and a legacy name
 * without `;` decodes only when not followed by `=` or an ASCII alphanumeric. With `true` or
 * `'xml'`, follows XML rules: every reference needs its `;` and a name is read whole. Returns the
 * text and the length it replaces.
 */
export function entityAt(
  source: string,
  at: number,
  mode?: boolean | 'text' | 'attribute' | 'xml'
): [string, number] | undefined {
  RE_ENTITY.lastIndex = at;
  const m = RE_ENTITY.exec(source);
  const xml = mode === true || mode === 'xml';
  if (!m || (xml && !m[4])) return undefined;
  const [all, dec, hex, name, semi] = m;
  if (name !== undefined) {
    let kind: 'text' | 'attribute' | 'xml' = 'text';
    if (xml) kind = 'xml';
    else if (mode === 'attribute') kind = 'attribute';
    return namedAt(name, all.length, semi !== '', kind, source[at + all.length]);
  }
  return [numeric(dec !== undefined ? parseInt(dec, 10) : parseInt(hex as string, 16)), all.length];
}

/** A named reference: the whole name with its `;`, or else a legacy name allowed by `mode`. */
function namedAt(
  name: string,
  length: number,
  semi: boolean,
  mode: 'text' | 'attribute' | 'xml',
  next: string | undefined
): [string, number] | undefined {
  if (semi && Object.hasOwn(NAMED, name)) return [NAMED[name] as string, length];
  if (mode === 'xml') return undefined;
  if (mode === 'attribute') {
    // HTML attribute rules: without `;`, a legacy name decodes only when the next character
    // is neither `=` nor an ASCII alphanumeric. `RE_ENTITY` greedily consumes `[A-Za-z\d]*`,
    // so any strict prefix is followed by an alphanumeric and only an exact, semicolon-less
    // legacy match not followed by `=` decodes.
    return !semi && LEGACY.has(name) && next !== '=' ? [NAMED[name] as string, length] : undefined;
  }
  for (let n = name.length; n > 1; n--) {
    const legacy = name.slice(0, n);
    if (LEGACY.has(legacy)) return [NAMED[legacy] as string, n + 1];
  }
  return undefined;
}

// NUL, surrogates and out-of-range code points become U+FFFD, as in HTML.
const numeric = (code: number): string =>
  String.fromCodePoint(
    code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? code : 0xfffd
  );

function decode(text: string, mode: 'text' | 'attribute' | 'xml'): string {
  return text.replace(/&[#\w]+;?/g, (all, offset: number) => {
    const entity = entityAt(text, offset, mode);
    return entity ? entity[0] + all.slice(entity[1]) : all;
  });
}

/**
 * `text` with every character reference decoded, for text that is drawn without `layoutLabel`.
 * A reference `entityAt` does not know stays as written.
 */
export function decodeEntities(text: string): string {
  return decode(text, 'text');
}

/**
 * `text` with character references decoded using HTML attribute `;` rules over the names and
 * numeric references `entityAt` supports, preserving query parameters such as `&region=` or
 * `&copy=`. Unknown names stay literal and 0x80-0x9F Windows-1252 remapping is not applied.
 */
export function decodeAttributeEntities(text: string): string {
  return decode(text, 'attribute');
}

/**
 * `text` with semicolon-terminated (XML) character references decoded, preserving URL query
 * parameters whose names start with legacy HTML entities (such as `&region=` or `&copy=`).
 */
export function decodeXmlEntities(text: string): string {
  return decode(text, 'xml');
}
