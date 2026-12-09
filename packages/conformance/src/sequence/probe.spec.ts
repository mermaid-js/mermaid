import { describe, expect, it } from 'vitest';
import { parseSequence } from '@mermaid-js/diagram-sequence/testing';
import type { SequenceParseResult } from '@mermaid-js/diagram-sequence/testing';
import { sequenceGateCorpus } from './corpus.ts';

/** Offsets probed per source, besides 0 and the end: token edges, evenly spread. */
const PER_SOURCE = 16;

function outputs(r: SequenceParseResult): string {
  const { model, ast, diagnostics, symbols, statements } = r;
  return JSON.stringify({ model, ast, diagnostics, symbols, statements });
}

function offsets(r: SequenceParseResult, length: number): number[] {
  const tokens = r.tokens;
  const out = new Set([0, length]);
  if (!tokens) return [...out];
  const step = Math.max(1, Math.floor(tokens.length / PER_SOURCE));
  for (let j = 0; j < tokens.length; j += step) {
    out.add(tokens.start[j] ?? 0);
    out.add(tokens.end[j] ?? 0);
  }
  return [...out];
}

/**
 * R-LANG-7: a probe changes nothing but `probe`. Model, AST, diagnostics, symbols and
 * statements are the same with and without one, at offsets across every source of the lexer
 * gate's corpus (comments, CRLF and errors included).
 */
describe('sequence probe leaves the parse unchanged', () => {
  it('over the corpus', async () => {
    const problems: string[] = [];
    let probes = 0;
    for (const { id, source } of await sequenceGateCorpus()) {
      const plain = parseSequence(source, { keepTokens: true });
      const want = outputs(plain);
      for (const at of offsets(plain, source.length)) {
        probes++;
        const r = parseSequence(source, { keepTokens: true, probe: at });
        if (outputs(r) !== want) problems.push(`${id} @${at}: output differs`);
        const p = r.probe;
        if (!p || p.offset !== at || p.prefix.end !== at || p.prefix.start > at) {
          problems.push(`${id} @${at}: bad probe ${JSON.stringify(p)}`);
        }
      }
    }
    expect(problems).toEqual([]);
    expect(probes).toBeGreaterThan(10000);
  }, 60_000);
});
