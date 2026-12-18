// HTML character references in label text. A small named set covers what labels use; numeric
// references cover the rest. Unknown names stay literal text.

// HTML's legacy names (first 20, read without `;`, D709) followed by the remaining named entities.
// cspell:disable-next-line
const ENTITY_PAIRS =
  'amp & lt < gt > quot " nbsp \u00a0 shy \u00ad copy © reg ® deg ° plusmn ± times × divide ÷ middot · sect § para ¶ pound £ yen ¥ cent ¢ laquo « raquo » ' +
  "apos ' trade ™ bull • hellip … ndash – mdash — lsquo ‘ rsquo ’ ldquo “ rdquo ” euro € larr ← rarr → uarr ↑ darr ↓ harr ↔ rArr ⇒ lArr ⇐ hArr ⇔ ne ≠ le ≤ ge ≥ infin ∞ check ✓ hearts ♥ " +
  'colon : semi ; vert | verbar | lpar ( rpar ) lsqb [ rsqb ] lcub { rcub } num # excl ! quest ? commat @ equals = plus + comma , period . sol / bsol \\ grave ` lowbar _ percnt % dollar $ ast *';

// Built lazily on first entity lookup (DESIGN §14: no eager module-scope loops).
const NAMED: Record<string, string> = Object.create(null) as Record<string, string>;
const LEGACY = new Set<string>();

const RE_ENTITY = /&(?:#(\d+)|#[xX]([\da-fA-F]+)|([A-Za-z][A-Za-z\d]*))(;?)/y;

/**
 * Decodes the character reference starting at `at`, if there is one, as HTML does in text
 * (D709): a numeric reference or a legacy name needs no `;`. With `xml`, as XML does: every
 * reference needs its `;` and a name is read whole. Returns the text and the length it replaces.
 */
export function entityAt(source: string, at: number, xml?: boolean): [string, number] | undefined {
  RE_ENTITY.lastIndex = at;
  const m = RE_ENTITY.exec(source);
  if (!m || (xml && !m[4])) return undefined;
  const [all, dec, hex, name, semi] = m;
  if (name !== undefined) return namedAt(name, all.length, semi !== '', xml);
  const code = dec !== undefined ? parseInt(dec, 10) : parseInt(hex as string, 16);
  return [
    String.fromCodePoint(
      code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? code : 0xfffd
    ),
    all.length,
  ];
}

/** A named reference: the whole name with its `;`, or else the longest legacy name it starts with. */
function namedAt(
  name: string,
  length: number,
  semi: boolean,
  xml: boolean | undefined
): [string, number] | undefined {
  if (LEGACY.size === 0) {
    const parts = ENTITY_PAIRS.split(' ');
    for (let i = 0; i < parts.length; i += 2) {
      const k = parts[i] as string;
      NAMED[k] = parts[i + 1] as string;
      if (i < 40) LEGACY.add(k);
    }
  }
  if (semi && NAMED[name]) return [NAMED[name], length];
  for (let n = xml ? 0 : name.length; n > 1; n--) {
    const legacy = name.slice(0, n);
    if (LEGACY.has(legacy)) return [NAMED[legacy] as string, n + 1];
  }
  return undefined;
}

function decode(text: string, xml: boolean): string {
  return text.replace(/&[#\w]+;?/g, (all) => {
    const entity = entityAt(all, 0, xml);
    return entity ? entity[0] + all.slice(entity[1]) : all;
  });
}

/**
 * `text` with every character reference decoded, for text that is drawn without `layoutLabel`.
 * A reference `entityAt` does not know stays as written.
 */
export const decodeEntities = (text: string): string => decode(text, false);

/**
 * `text` with semicolon-terminated (XML) character references decoded, preserving URL query
 * parameters whose names start with legacy HTML entities (such as `&region=` or `&copy=`).
 */
export const decodeXmlEntities = (text: string): string => decode(text, true);
