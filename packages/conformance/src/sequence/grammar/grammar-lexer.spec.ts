import { describe, expect, it } from 'vitest';
import { sequenceGateCorpus } from '../corpus.ts';
import { capturedJisonLexer } from '../../capture/lexers.ts';
import { D875_ACCEPTS, d875Id, isD875 } from '../d875.ts';
import { asJison, grammarTokens } from './sequence-grammar.ts';

/**
 * Lexer modes first (parser-method §2): the `@lexer` section of `grammar/sequence.ebnf` emits
 * exactly mermaid\@12's jison token stream (names and images; the oracle takes v12's appended
 * `\n` off the token that matched it, so the grammar's image is clipped the same way) on the
 * text v12's lexer received, over the lexer gate's corpus. The sources D875 lists (taken ahead
 * of the oracle bump: `-` or `+` right after an arrow is the activation shortcut) are not
 * compared, and each must still differ.
 */
describe('sequence grammar lexer', () => {
  it('builds the lexer input v12 lexed', async () => {
    const oracle = capturedJisonLexer('sequence');
    const diffs: string[] = [];
    for (const item of await sequenceGateCorpus()) {
      const v12 = await oracle.lexedText(item.source);
      if (v12 === undefined) continue;
      const ours = grammarTokens(item.source).input.text;
      if (ours !== v12)
        diffs.push(`${item.id}\n  v12 ${JSON.stringify(v12)}\n  ours ${JSON.stringify(ours)}`);
    }
    expect(diffs).toEqual([]);
  }, 120_000);

  it('emits the jison token stream', async () => {
    const oracle = capturedJisonLexer('sequence');
    const diffs: string[] = [];
    const d875 = new Set<string>();
    let compared = 0;
    for (const item of await sequenceGateCorpus()) {
      const v12 = await oracle.tokens(item.source);
      if (!v12) continue;
      compared++;
      const t = grammarTokens(item.source);
      const ours = asJison(t);
      // The oracle clipped v12's appended `\n` off the token that matched it.
      clip(ours, t.input.text.length, t);
      const same = JSON.stringify(ours) === JSON.stringify(v12);
      if (isD875(item.id)) {
        if (!same) d875.add(d875Id(item.id));
        continue;
      }
      if (same) continue;
      let at = 0;
      while (JSON.stringify(ours[at]) === JSON.stringify(v12[at])) at++;
      const show = (x: [string, string][]) =>
        x
          .slice(Math.max(0, at - 2), at + 3)
          .map(([n, i]) => `${n}:${JSON.stringify(i)}`)
          .join(' ');
      diffs.push(`${item.id} @${at}\n  v12  ${show(v12)}\n  ours ${show(ours)}`);
    }
    expect(compared).toBeGreaterThan(800);
    expect(diffs).toEqual([]);
    expect([...d875].sort()).toEqual([...D875_ACCEPTS].sort());
  }, 120_000);
});

/** Take the final `\n` off the image of the token that ends at the end of the input. */
function clip(out: [string, string][], length: number, t: ReturnType<typeof grammarTokens>): void {
  for (let k = t.tokens.length - 1; k >= 0; k--) {
    const tok = t.tokens[k];
    if (!tok || tok.end < length) return;
    if (tok.start === tok.end) continue;
    const entry = out[k];
    if (entry?.[1].endsWith('\n')) entry[1] = entry[1].slice(0, -1);
    return;
  }
}
