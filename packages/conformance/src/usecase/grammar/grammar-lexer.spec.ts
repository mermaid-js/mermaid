import { describe, expect, it } from 'vitest';
import { capturedLangiumLexer } from '../../capture/lexers.ts';
import type { CapturedToken as ChevrotainPair } from '../../capture/lexers.ts';
import { usecaseGateCorpus } from '../corpus.ts';
import { CHEVROTAIN_NAME, grammarTokens } from './usecase-grammar.ts';

/**
 * Lexer section first (parser-method §2): the `@lexer` section of `grammar/usecase.ebnf` emits
 * exactly mermaid\@12's Chevrotain tokens (names and images) on the text v12's lexer received,
 * over the lexer gate's corpus. On a lexer error both are compared up to it, and it must be at
 * the same offset (D220). The grammar's JSON object rule balances five levels of braces; the
 * corpus nests fewer. The lexer gate's exclusion is left out: core reads its `%%{` as closed by
 * a later directive (`lexer-parity.spec.ts`), so the lexer input differs there. The unclosed
 * directives are compared (D884).
 */
const EXCLUDED = 'usecase-cases/directive-unclosed-in-line (CR cut by a directive)';
describe('usecase grammar lexer', () => {
  it('emits the Chevrotain token stream', async () => {
    const oracle = capturedLangiumLexer('usecase');
    const diffs: string[] = [];
    let compared = 0;
    let excluded = 0;
    for (const item of await usecaseGateCorpus()) {
      const input = await oracle.input(item.source);
      if (input === undefined) continue;
      compared++;
      const v12 = oracle.lexText(input);
      const ours = grammarTokens(item.source);
      if (ours.input.text !== input) {
        if (item.id === EXCLUDED) excluded++;
        else diffs.push(`${item.id}: the lexer input differs`);
        continue;
      }
      const tokens: ChevrotainPair[] = ours.tokens
        .filter((t) => t.name !== 'EOF' && (v12.errorAt === undefined || t.start < v12.errorAt))
        // D946: v13's grammar lexes bare `usecase` as `USECASE`; v12 lexed it as `IDENTIFIER`.
        .map(
          (t): ChevrotainPair => [
            t.name === 'USECASE' && t.text === 'usecase'
              ? 'IDENTIFIER'
              : (CHEVROTAIN_NAME[t.name] ?? t.name),
            t.text,
          ]
        );
      const same =
        JSON.stringify([tokens, ours.error]) === JSON.stringify([v12.tokens, v12.errorAt]);
      if (!same) {
        diffs.push(
          `${item.id}\n  v12  ${JSON.stringify([v12.tokens, v12.errorAt])}\n  ours ${JSON.stringify([tokens, ours.error])}`
        );
      }
    }
    expect(compared).toBeGreaterThan(1500);
    expect(excluded).toBe(1);
    expect(diffs.slice(0, 10)).toEqual([]);
  }, 300_000);
});
