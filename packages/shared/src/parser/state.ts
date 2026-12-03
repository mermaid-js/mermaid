// The state-lexer family (jison-style diagrams), its own chunk.
import { type Probe, QUOTE, type TokenStream } from '@mermaid-js/core/parser-kit';
import { entityPlaceholders, lexerText, StateLexer } from './state-lexer.ts';

export { entityPlaceholders, lexerText, lowerCode, StateLexer } from './state-lexer.ts';
export type { StateLexerOptions } from './state-lexer.ts';

/**
 * `text` with tag-attribute `"` (`QUOTE` in `mask` at `sourceAt(q)`) turned into `'`, and
 * `#name;` entities replaced by opaque placeholders ({@link entityPlaceholders}).
 */
export function quotedEntities(
  text: string,
  mask: Uint8Array | undefined,
  sourceAt: (i: number) => number
): string {
  let out = text;
  if (mask && out.includes('"')) {
    const parts: string[] = [];
    let run = 0;
    for (let q = out.indexOf('"'); q !== -1; q = out.indexOf('"', q + 1)) {
      if (((mask[sourceAt(q)] ?? 0) & QUOTE) === 0) continue;
      parts.push(out.slice(run, q), "'");
      run = q + 1;
    }
    parts.push(out.slice(run));
    out = parts.join('');
  }
  return entityPlaceholders(out);
}

/**
 * A {@link StateLexer} whose {@link prepare} applies {@link lexerText} (`crlf: 'keep'`) and
 * whose {@link run} trims, loops and emits trailing/EOF tokens.
 */
export abstract class KeepTextLexer extends StateLexer {
  protected override prepare(text: string): string {
    return lexerText(text);
  }

  protected abstract endKind(): number;

  run(probe: Probe | undefined, names: readonly string[], eofKind = -1): TokenStream {
    this.trim();
    this.loop(probe, names);
    const kind = this.endKind();
    if (kind !== -1 && kind !== eofKind) this.emit(kind, this.len, this.len);
    if (eofKind !== -1) this.emit(eofKind, this.len, this.len);
    this.trivia(this.src.length + 1);
    return this.w.finish(this.src);
  }
}
