import { describe, expect, it } from 'vitest';
import { detectWardley } from '@mermaid-js/diagram-wardley/testing';
import { grammarV12 } from '../../grammar-capture.ts';
import { wardleyGateCorpus } from '../corpus.ts';
import { handWrittenVerdict, referenceVerdict, v12Syntax } from './reference.ts';

/**
 * Grammar differential (R-PARSE-9, DESIGN §13): the reference parser generated from
 * `grammar/wardley.ebnf` and the hand-written parser agree on accept/reject and on the AST
 * shape (statement types and source ranges, and the components of each pipeline), and the
 * grammar agrees with mermaid\@12 on accept/reject, over the lexer gate's corpus, unclosed
 * directives included (D884).
 */
describe('wardley grammar differential', () => {
  it('agrees with the hand-written parser and mermaid@12 over the corpus', async () => {
    const captured = grammarV12('wardley');
    const diffs: string[] = [];
    let compared = 0;
    for (const item of await wardleyGateCorpus()) {
      if (!detectWardley(item.source)) continue;
      compared++;
      const ref = referenceVerdict(item.source);
      const hand = handWrittenVerdict(item.source);
      const v12 = captured.parse(item);
      if (v12Syntax(v12) === !ref.accepted) {
        diffs.push(
          `${item.id}: grammar ${ref.accepted ? 'accepts' : 'rejects'}, mermaid@12 ${ref.accepted ? 'rejects' : 'accepts'}`
        );
      }
      if (ref.accepted !== hand.accepted) {
        diffs.push(
          `${item.id}: grammar ${ref.accepted ? 'accepts' : 'rejects'}, parser ${hand.accepted ? 'accepts' : 'rejects'}`
        );
      } else if (JSON.stringify(ref.ast) !== JSON.stringify(hand.ast)) {
        diffs.push(
          `${item.id}: AST differs\n  grammar ${JSON.stringify(ref.ast)}\n  parser  ${JSON.stringify(hand.ast)}`
        );
      }
    }
    expect(compared).toBeGreaterThan(700);
    expect(diffs.slice(0, 20)).toEqual([]);
  }, 300_000);

  it('keeps multi-word and punctuation body names starting with `wardley` valid in the reference grammar (D946)', () => {
    const body = [
      'component wardley [0.5, 0.5]',
      'component wardley map [0.6, 0.4]',
      'component wardley&Co [0.7, 0.3]',
      'component wardley(v2) [0.8, 0.2]',
      'component Tea [0.4, 0.6]',
      'wardley map -> Tea',
      '',
    ].join('\n');
    for (const header of ['wardley', 'wardley-beta']) {
      const src = `${header}\n${body}`;
      const ref = referenceVerdict(src);
      const hand = handWrittenVerdict(src);
      expect(ref.accepted, header).toBe(true);
      expect(hand.accepted, header).toBe(true);
      expect(ref.ast, header).toEqual(hand.ast);
    }
    for (const dup of ['wardley\nwardley-beta\n', 'wardley-beta\nwardley-beta\n']) {
      expect(referenceVerdict(dup).accepted, dup).toBe(false);
      expect(handWrittenVerdict(dup).accepted, dup).toBe(false);
    }
  });
});
