/**
 * requirement's `tokens` capture (`../capture/tokens-sources.ts`): the decided lexer changes
 * (D431, D432, both; `./corpus.ts`), each captured as `tokens@rules=<name>`, and the generated
 * code-unit sources `lexer-parity.spec.ts` lexes.
 */
import type { CapturedToken } from '../capture/format.ts';
import type { TokensCapture } from '../capture/tokens-sources.ts';
import { LEXICAL_ERROR } from '../jison/oracle.ts';
import { v12TokenText } from '../v12-entities.ts';
import type { CorpusItem } from '../types.ts';
import { D431_RULES, D432_RULES, DECIDED_RULES } from './corpus.ts';

/** The header every code-unit source starts with. */
const HEADER = 'requirementDiagram\n';
/** Non-ASCII code units each rule class treats apart: blanks, line ends, case folds, halves. */
const NON_ASCII = [
  0x85, 0xa0, 0xb5, 0xc0, 0xc4, 0x17f, 0x1680, 0x2000, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f,
  0x212a, 0x3000, 0xd83d, 0xdc00, 0xfb02, 0xfeff, 0xfffe, 0xb6,
].map((c) => String.fromCharCode(c));
const ASCII = Array.from({ length: 128 }, (_, c) => String.fromCharCode(c));

/**
 * Code units in each character-class position, generated: every unit inside an unquoted and a
 * quoted string (one source each; `<`, `>`, `=` and CR, which end an unquoted string with an
 * error or a line break, and `"` left out), and each ASCII unit and the non-ASCII ones above
 * at a token start and in a style statement (one source each, as jison stops at an error).
 */
export function codeUnits(): CorpusItem[] {
  const all = Array.from({ length: 0x10000 }, (_, c) => String.fromCharCode(c));
  const unquoted = all.filter((ch) => !'<>=\r\n"'.includes(ch));
  const one = [...ASCII, ...NON_ASCII];
  return [
    { id: 'code units: unquoted', source: HEADER + unquoted.map((ch) => `a${ch}b`).join('\n') },
    {
      id: 'code units: quoted',
      source: HEADER + 'requirement "' + all.filter((ch) => ch !== '"').join('') + '" {\n}',
    },
    ...one.map((ch, k) => ({ id: `code units: token start ${k}`, source: `${HEADER}${ch}x\n` })),
    ...one.map((ch, k) => ({
      id: `code units: style ${k}`,
      source: `${HEADER}style a ${ch}x:#f00\n`,
    })),
  ];
}

/**
 * v12's stream as the lexer-parity gate compares it with v13's: the appended `\n` taken off,
 * entity placeholders decoded, and the stream ended at its first lexical error.
 */
export function requirementV12Form(clipped: readonly CapturedToken[]): CapturedToken[] {
  const expected = clipped.map(([n, i]): CapturedToken => [n, v12TokenText(i)]);
  const cut = expected.findIndex(([n]) => n === LEXICAL_ERROR);
  if (cut >= 0) expected.length = cut + 1;
  return expected;
}

export const tokensCapture: TokensCapture = {
  compareForm: (_kept, clipped) => requirementV12Form(clipped),
  sources: () => Promise.resolve(codeUnits().map((item) => item.source)),
  rules: { D431: D431_RULES, D432: D432_RULES, 'D431+D432': DECIDED_RULES },
};
