import { describe, expect, it } from 'vitest';
import { capturedLangiumLexer } from '../../capture/lexers.ts';
import type { CapturedToken as LangiumToken } from '../../capture/lexers.ts';
import { architectureGateCorpus } from '../corpus.ts';
import { grammarTokens, HIDDEN, LANGIUM_NAME } from './architecture-grammar.ts';

/**
 * Lexer section first (parser-method §2): the `@lexer` section of `grammar/architecture.ebnf` emits
 * exactly `@mermaid-js/parser@2.0.1`'s Chevrotain tokens (names and images, unnormalised, and
 * the hidden ones) on the text v12's parser received, over the lexer gate's corpus. On a lexer
 * error both are compared up to it, and it must be at the same offset (D220).
 */
describe('architecture grammar lexer', () => {
  it('builds the lexer input v12 lexed', async () => {
    const oracle = capturedLangiumLexer('architecture');
    const diffs: string[] = [];
    let compared = 0;
    for (const item of await architectureGateCorpus()) {
      const v12 = await oracle.input(item.source);
      if (v12 === undefined) continue;
      compared++;
      const ours = grammarTokens(item.source).input.text;
      if (ours !== v12)
        diffs.push(`${item.id}\n  v12 ${JSON.stringify(v12)}\n  ours ${JSON.stringify(ours)}`);
    }
    expect(compared).toBeGreaterThan(600);
    expect(diffs.slice(0, 20)).toEqual([]);
  }, 120_000);

  it('emits the Chevrotain token stream', async () => {
    const oracle = capturedLangiumLexer('architecture');
    const diffs: string[] = [];
    let compared = 0;
    let bareHeaderTokens = 0;
    for (const item of await architectureGateCorpus()) {
      const input = await oracle.input(item.source);
      if (input === undefined) continue;
      compared++;
      const v12 = oracle.lexText(input);
      const ours = grammarTokens(item.source);
      const tokens: LangiumToken[] = [];
      const hidden: LangiumToken[] = [];
      for (const t of ours.tokens) {
        if (t.name === 'EOF') continue;
        // D812: v13 lexes bare `architecture` as `ARCHITECTURE`; v12 lexed it as `ID`.
        let name = LANGIUM_NAME[t.name] ?? t.name;
        if (t.name === 'ARCHITECTURE' && t.text === 'architecture') {
          bareHeaderTokens++;
          name = 'ID';
        }
        const pair: LangiumToken = [name, t.text];
        (HIDDEN.has(t.name) ? hidden : tokens).push(pair);
      }
      const same =
        JSON.stringify([tokens, hidden, ours.error]) ===
        JSON.stringify([v12.tokens, v12.hidden, v12.errorAt]);
      if (!same) {
        diffs.push(
          `${item.id}\n  v12  ${JSON.stringify([v12.tokens, v12.hidden, v12.errorAt])}\n  ours ${JSON.stringify([tokens, hidden, ours.error])}`
        );
      }
    }
    expect(compared).toBeGreaterThan(600);
    expect(bareHeaderTokens).toBeGreaterThanOrEqual(4);
    expect(diffs.slice(0, 20)).toEqual([]);
  }, 120_000);
});
