import { describe, expect, it } from 'vitest';
import { flowchartTokens, FlowTokenKind } from '@mermaid-js/diagram-flowchart';
import { JISON_NAMES } from '@mermaid-js/diagram-flowchart/testing';
import { v12TokenText } from '../v12-entities.ts';
import { capturedJisonLexer } from '../capture/lexers.ts';
import type { CapturedJisonLexer, JisonToken } from '../capture/lexers.ts';
import { escapedQuotesAsApostrophes } from '../escaped-quote.ts';
import { LEXICAL_ERROR } from '../jison/oracle.ts';
import { flowchartEscapedQuoteSource, flowchartLexerCorpus } from './lexer-capture.ts';

/**
 * Lexer-parity gate (notes/07): the v13 flowchart lexer emits the same terminals, with the same
 * images, as mermaid@12's jison lexer on the text v12 lexed.
 *
 * Normalisation, both sides:
 * - runs of `TEXT`, `EDGE_TEXT`, `STR` and `MD_STR` are merged (jison splits some per
 *   character; v13 splits strings where a removed comment line was);
 * - images are compared as v12's parser read them: entity placeholders decoded (after the
 *   merge, as a placeholder can span split tokens), CRLF as LF;
 * - v12 appended a `\n` before lexing; v13 lexes a sentinel line break there whose image is
 *   clipped to the source, and the shared oracle takes that `\n` off the token that matched it
 *   (none when a skipped run took it, D212). Inside an unclosed quoted shape-data value jison
 *   folded it into `<br/>`, which v13 folds too.
 *
 * Every source is also lexed with comment lines added, which v12 removed before lexing.
 *
 * Deliberate differences: the `@{` opener keeps its image in v13 (jison clears it); v13 also emits the closing `}` of shape data (jison drops it), and
 * comments and directives as trivia; both are left out. After a lexical error jison stops, so
 * both streams are cut at the first `INVALID` (the oracle's `LEXICAL_ERROR`; flowchart's jison
 * has no `INVALID` terminal).
 *
 * Exclusion, listed and pinned below: v13 reads `\"` in a YAML double-quoted shape-data value
 * as an escaped quote, where v12 ended the value (a deliberate divergence, `escaped-quote.ts`).
 * Each such source must match v12's stream for the same source with those quotes written `'`.
 */
const MERGED = new Set(['TEXT', 'EDGE_TEXT', 'STR', 'MD_STR']);

function normalise(tokens: JisonToken[]): JisonToken[] {
  const out: JisonToken[] = [];
  for (const [name, image] of tokens) {
    const last = out[out.length - 1];
    if (last && last[0] === name && MERGED.has(name)) last[1] += image;
    else out.push([name, image]);
    if (name === 'INVALID') {
      out[out.length - 1] = ['INVALID', ''];
      break;
    }
  }
  return out;
}

function v13Tokens(source: string): JisonToken[] {
  let quoted = false;
  return normalise(
    flowchartTokens(source).flatMap((t): JisonToken[] => {
      const name = JISON_NAMES[t.kind];
      if (!name) return [];
      if (t.kind !== FlowTokenKind.ShapeData) return [[name, t.text]];
      // jison clears the image of the `@{` opener, and folds line breaks inside a quoted
      // shape-data value into `<br/>`; v13 keeps the source text (the parser folds).
      if (t.text === '@{') return [[name, '']];
      if (t.text === '"') quoted = !quoted;
      else if (quoted) {
        // At the end of the text v12's appended line break folded in too.
        const atEnd = t.range.end === source.length;
        return [[name, (atEnd ? t.text + '\n' : t.text).replace(/\n\s*/g, '<br/>')]];
      }
      return [[name, t.text]];
    })
  );
}

/** jison lexes the `ﬂ` of an entity placeholder outside labels, then fails on `°`. */
function cutEntityError(tokens: JisonToken[]): JisonToken[] {
  const i = tokens.findIndex(
    ([n, img], k) => n === 'UNICODE_TEXT' && img === 'ﬂ' && tokens[k + 1]?.[0] === 'INVALID'
  );
  return i < 0 ? tokens : [...tokens.slice(0, i), ['INVALID', '']];
}

/** v12's tokens for `source`, normalised and decoded as the gate compares them. */
async function v12Tokens(
  oracle: CapturedJisonLexer,
  source: string
): Promise<JisonToken[] | undefined> {
  const v12 = (await oracle.tokens(source))?.map(
    ([n, i]): JisonToken => [n === LEXICAL_ERROR ? 'INVALID' : n, i]
  );
  // Merged first: a placeholder split over per-character tokens decodes only when whole.
  return v12 && normalise(cutEntityError(v12)).map(([n, i]): JisonToken => [n, v12TokenText(i)]);
}

/** v12's stream, with the escaped quotes written `'`, is v13's with them written `'`. */
async function escapedQuote(
  oracle: CapturedJisonLexer,
  source: string,
  actual: JisonToken[]
): Promise<boolean> {
  const swapped = flowchartEscapedQuoteSource(source);
  if (swapped === source) return false;
  const read = actual.map(
    ([n, i]): JisonToken => [n, n === 'SHAPE_DATA' ? escapedQuotesAsApostrophes(i) : i]
  );
  return JSON.stringify(await v12Tokens(oracle, swapped)) === JSON.stringify(read);
}

describe('flowchart lexer parity with mermaid@12 (jison)', () => {
  it('emits the same tokens over the e2e fixtures and the v12 spec strings', async () => {
    const oracle = capturedJisonLexer('flowchart');
    const items = await flowchartLexerCorpus();
    const diffs: { id: string; at: number; v12: JisonToken[]; v13: JisonToken[] }[] = [];
    const escaped: string[] = [];
    let compared = 0;
    for (const item of items) {
      const expected = await v12Tokens(oracle, item.source);
      if (!expected) continue;
      compared++;
      const actual = v13Tokens(item.source);
      if (JSON.stringify(expected) === JSON.stringify(actual)) continue;
      if (await escapedQuote(oracle, item.source, actual)) {
        escaped.push(item.id);
        continue;
      }
      let at = 0;
      while (JSON.stringify(expected[at]) === JSON.stringify(actual[at])) at++;
      diffs.push({
        id: item.id,
        at,
        v12: expected.slice(Math.max(0, at - 2), at + 3),
        v13: actual.slice(Math.max(0, at - 2), at + 3),
      });
    }
    process.stdout.write(`lexer parity: ${compared} of ${items.length} sources lexed by v12\n`);
    expect(compared).toBeGreaterThan(700);
    const show = (t: JisonToken[]) => t.map(([n, i]) => `${n}:${JSON.stringify(i)}`).join(' ');
    expect(
      diffs.map((d) => `${d.id} @${d.at}\n  v12 ${show(d.v12)}\n  v13 ${show(d.v13)}`)
    ).toEqual([]);
    // Each source and its commented copy.
    const listed = [
      'e2e/nightly-check/html-dropped-links.mmd',
      'flowchart-cases/shape data quotes: escaped quote before a brace',
    ];
    expect(escaped).toEqual([...listed, ...listed.map((id) => `${id} (commented)`)]);
  }, 120_000);
});
