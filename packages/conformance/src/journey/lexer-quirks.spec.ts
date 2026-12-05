import { describe, expect, it } from 'vitest';
import { capturedJisonLexer } from '../capture/lexers.ts';
import { excludeAccEof, v12Tokens, v13Tokens } from './gate.ts';
import { EOF, QUIRKS } from './quirks.ts';

/**
 * The T1 quirks of spec #290, and the ones found while gating (#310), listed in `quirks.ts`:
 * each written out as the tokens jison gives, then checked against v12's captured stream and the
 * v13 lexer. A quirk that changes in either fails here by name, not as one diff among the parity
 * gate's.
 */

describe('journey lexer quirks (spec #290 T1), checked against mermaid@12', () => {
  it.each(QUIRKS)('$name', async ({ source, tokens }) => {
    const oracle = capturedJisonLexer('journey');
    const v12 = await v12Tokens(oracle, source);
    expect(v12).toEqual(tokens);
    expect(excludeAccEof(tokens, v13Tokens(source))).toEqual(tokens);
  });

  it('writes the EOF jison leaves out after an accessibility value at the end', () => {
    expect(v13Tokens('journey\naccTitle:').at(-1)).toEqual(EOF);
  });
});
