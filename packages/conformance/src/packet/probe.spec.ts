import { describe, expect, it } from 'vitest';
import { detectPacket, parsePacket } from '@mermaid-js/diagram-packet/testing';
import type { PacketParseResult } from '@mermaid-js/diagram-packet/testing';
import { packetGateCorpus } from './corpus.ts';
import { packetSection } from './v13.ts';

/** Offsets probed per source, besides 0 and the end: token edges, evenly spread. */
const PER_SOURCE = 24;

function outputs(r: PacketParseResult): string {
  const { model, ast, diagnostics, symbols, statements } = r;
  return JSON.stringify({ model, ast, diagnostics, symbols, statements });
}

/** 0, the end, and token starts and ends spread over the source. */
function offsets(r: PacketParseResult, length: number): number[] {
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
 * R-LANG-7 (#458): a probe changes nothing but `probe`. Model, AST, diagnostics, symbols and
 * statements are the same with and without one, at offsets across the packet gate corpus (the
 * e2e fixtures, the v12 spec strings, the quirks and parser cases, rejected ones included,
 * each also with CRLF and with comment lines; with its own `packet` config); the probe reports the offset and a mode (code,
 * a label or statement value, or where the offset is outside code).
 */
describe('packet probe leaves the parse unchanged', () => {
  it('over the gate corpus', async () => {
    const sources = (await packetGateCorpus()).filter((i) => detectPacket(i.source));
    expect(sources.length).toBeGreaterThan(500);
    const problems: string[] = [];
    let probes = 0;
    for (const { id, source } of sources) {
      const config = packetSection(source);
      const plain = parsePacket(source, { keepTokens: true, config });
      const want = outputs(plain);
      for (const at of offsets(plain, source.length)) {
        probes++;
        const r = parsePacket(source, { keepTokens: true, config, probe: at });
        if (outputs(r) !== want) problems.push(`${id} @${at}: output differs`);
        const p = r.probe;
        if (!p || p.offset !== at || p.prefix.end !== at || p.prefix.start > at || p.mode === '') {
          problems.push(`${id} @${at}: bad probe ${JSON.stringify(p)}`);
        }
      }
    }
    expect(problems).toEqual([]);
    expect(probes).toBeGreaterThan(5000);
  }, 60_000);
});
