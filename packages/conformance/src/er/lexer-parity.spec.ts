import { describe, expect, it } from 'vitest';
import { erTokens, jisonName } from '@mermaid-js/diagram-er/testing';
import { capturedJisonLexer } from '../capture/lexers.ts';
import type { JisonToken } from '../capture/lexers.ts';
import { cut, erLexerCorpus, erV12Form } from './lexer-capture.ts';

/**
 * Lexer-parity gate (port-diagram/parser-method.md §1): the v13 ER lexer emits the same
 * terminals, with the same images, as v12's `erDiagram.jison` lexer on the text v12
 * lexed. Tokens are compared one for one; no runs are merged.
 *
 * Normalisation, both sides:
 * - images are compared with v12's entity placeholders decoded (`ﬂ°amp¶ß` is `&amp;`), as
 *   v12's renderer read them, a name core cannot decode as `#name;` (D561);
 * - after a lexical error jison stops, so both streams are cut at the first `INVALID`.
 *
 * Exclusions (left out of the v13 stream, which keeps them as tokens):
 * - comments and directives: v12 removed them before lexing; v13 emits them as trivia;
 * - the stream's final `Kind.EOF`: jison's `$end` (dropped by the oracle). jison's own `EOF`
 *   terminal is not excluded: v13 emits it, zero-width, wherever jison did.
 *
 * Not exclusions, but worth knowing: v12 appended a `\n` to the text before lexing. v13 lexes
 * that line break too (its range is clipped to the end of the source), so the last `NEWLINE`
 * image holds it on both sides. The empty-image tokens jison emits at the end of the text
 * (`EOF`, and a value token when the text ends in an `accTitle:`/`accDescr` state) are emitted
 * by v13 as zero-width tokens at the end of the source.
 *
 * Every source is also lexed with comment lines added, which v12 removed before lexing, and
 * with CRLF line breaks, which v12 turned into LF.
 */
/**
 * The sources where v13 lexes on purpose unlike v12: a blank before a line break in a
 * `style`/`classDef` statement (`style A \nx`, and `\r`, which v12 turned into `\n`). v12's
 * `\s+` took the line break with the blank and lexed the next line as styles; v13 ends the
 * statement at the line break (mermaid-js/mermaid#8742).
 */
const STYLE_LINE_END = new Set(['code units: style 10', 'code units: style 13']);

function v13Tokens(source: string): JisonToken[] {
  return cut(erTokens(source).map((t): JisonToken => [jisonName(t.kind, t.text), t.text]));
}

describe('ER lexer parity with mermaid@12 (jison)', () => {
  it('emits the same tokens over the e2e fixtures and the v12 spec strings', async () => {
    const oracle = capturedJisonLexer('er');
    const items = await erLexerCorpus();
    const diffs: {
      id: string;
      at: number;
      v12: JisonToken[];
      v13: JisonToken[];
      mismatch?: string;
    }[] = [];
    const skipped: string[] = [];
    let compared = 0;
    for (const item of items) {
      if (STYLE_LINE_END.has(item.id)) continue;
      // The code-unit sources: the capture keeps their v12 stream as a digest (HashedTokens).
      if (oracle.hashedTokens(item.source)) {
        compared++;
        const mismatch = oracle.hashMismatch(item.source, v13Tokens(item.source));
        if (mismatch) diffs.push({ id: item.id, at: -1, v12: [], v13: [], mismatch });
        continue;
      }
      const v12 = await oracle.tokens(item.source, { keepAppendedNewline: true });
      if (!v12) {
        skipped.push(item.id);
        continue;
      }
      compared++;
      const expected = erV12Form(v12);
      const actual = v13Tokens(item.source);
      if (JSON.stringify(expected) === JSON.stringify(actual)) continue;
      let at = 0;
      while (JSON.stringify(expected[at]) === JSON.stringify(actual[at])) at++;
      diffs.push({
        id: item.id,
        at,
        v12: expected.slice(Math.max(0, at - 2), at + 3),
        v13: actual.slice(Math.max(0, at - 2), at + 3),
      });
    }
    process.stdout.write(
      `ER lexer parity: ${compared} of ${items.length} sources lexed by v12; not: ${skipped.join(', ')}\n`
    );
    // 206 fixtures + 581 spec strings + `corpus/er-cases.json`, three variants each, + code units.
    expect(compared).toBeGreaterThan(2400);
    const show = (t: JisonToken[]) => t.map(([n, i]) => `${n}:${JSON.stringify(i)}`).join(' ');
    expect(
      diffs.map((d) =>
        d.mismatch === undefined
          ? `${d.id} @${d.at}\n  v12 ${show(d.v12)}\n  v13 ${show(d.v13)}`
          : `${d.id}: ${d.mismatch}`
      )
    ).toEqual([]);
  }, 240_000);
});
