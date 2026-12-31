import { describe, expect, it } from 'vitest';
import { bowtieFixture } from '../bowtie.fixtures.ts';
import { parseBowtie } from './parser.ts';

describe('Bowtie syntax and structure', () => {
  it('preserves declarations, ordered paths and symbol identities', () => {
    const source = bowtieFixture();
    const result = parseBowtie(source);
    expect(result.diagnostics).toEqual([]);
    expect(result.model.nodes).toHaveLength(6);
    expect(result.model.paths.map((path) => path.nodes)).toEqual([
      ['T', 'P', 'TOP'],
      ['TOP', 'M', 'C'],
    ]);
    expect(result.symbols.filter((symbol) => symbol.role === 'def')).toHaveLength(6);
    expect(JSON.parse(JSON.stringify(result.model))).toEqual(result.model);
    expect(result.model.accDescr).toContain('does not establish control effectiveness');
  });

  it('supports serial controls and paths with no barriers', () => {
    const result = parseBowtie(bowtieFixture('independent'));
    expect(result.diagnostics).toEqual([]);
    expect(result.model.title).toBe('Independent paths and declared gaps');
    expect(result.model.paths.map((path) => path.nodes.length)).toEqual([4, 2, 3, 2]);
  });

  it.each(['``', '` `'])('rejects an empty label inside markdown markers: %s', (label) => {
    const source = bowtieFixture().replace('"Time-sensitive notifications"', JSON.stringify(label));
    const result = parseBowtie(source);
    const error = result.diagnostics.find((item) => item.code === 'BOWTIE_SYNTAX');
    expect(error).toBeDefined();
    expect(source.slice(error!.range.start, error!.range.end)).toBe(JSON.stringify(label));
    expect(result.model.nodes.some((node) => node.id === 'H')).toBe(false);
  });

  it('keeps diagnostic offsets in the CRLF source after front matter', () => {
    const source = bowtieFixture('independent')
      .replace('--> CHECK -->', '--> UNKNOWN -->')
      .replaceAll('\n', '\r\n');
    const result = parseBowtie(source);
    const missing = result.diagnostics.find((item) => item.code === 'BOWTIE_UNKNOWN_ID');
    expect(missing).toBeDefined();
    expect(source.slice(missing!.range.start, missing!.range.end)).toBe('UNKNOWN');
  });

  it('rejects duplicates with a reference to the first declaration', () => {
    const result = parseBowtie(
      bowtieFixture().replace('threatPath T', 'threat T "Other threat"\nthreatPath T')
    );
    const duplicate = result.diagnostics.find((item) => item.code === 'BOWTIE_DUPLICATE_ID');
    expect(duplicate?.related).toHaveLength(1);
  });

  it('rejects a barrier on the wrong side of the top event', () => {
    const result = parseBowtie(bowtieFixture().replace('threatPath T --> P', 'threatPath T --> M'));
    expect(result.diagnostics.some((item) => item.code === 'BOWTIE_WRONG_SIDE')).toBe(true);
  });

  it('reports shared paths explicitly instead of duplicating a control', () => {
    const result = parseBowtie(`${bowtieFixture()}\nthreatPath T --> P --> TOP`);
    expect(result.diagnostics.some((item) => item.code === 'BOWTIE_SHARED_PATH')).toBe(true);
  });

  it('requires one hazard and reports orphan declarations', () => {
    const source = bowtieFixture()
      .replace(/^hazard .*\n/m, '')
      .replace('threatPath T --> P --> TOP', 'threatPath T --> TOP');
    const codes = parseBowtie(source).diagnostics.map((item) => item.code);
    expect(codes).toContain('BOWTIE_CARDINALITY');
    expect(codes).toContain('BOWTIE_ORPHAN');
  });

  it('recovers at the next line and retains subsequent declarations', () => {
    const source = bowtieFixture().replace(
      'threat T "Routing mismatch"',
      'threat T\nunknown statement'
    );
    const result = parseBowtie(source);
    expect(result.diagnostics.filter((item) => item.code === 'BOWTIE_SYNTAX')).toHaveLength(2);
    expect(result.model.nodes.some((node) => node.id === 'C')).toBe(true);
  });

  it('retains following declarations after an unclosed directive', () => {
    const result = parseBowtie(`%%{wrap true\n${bowtieFixture()}`);
    expect(result.diagnostics.some((item) => item.code === 'UNCLOSED_DIRECTIVE')).toBe(true);
    expect(result.diagnostics.some((item) => item.code === 'BOWTIE_CARDINALITY')).toBe(false);
    expect(result.model.nodes).toHaveLength(6);
  });

  it('still validates recovered complete paths alongside an unrelated syntax error', () => {
    const source = `${bowtieFixture().replace(
      'threatPath T -->',
      'threatPath UNKNOWN -->'
    )}\nbad statement`;
    const codes = parseBowtie(source).diagnostics.map((item) => item.code);
    expect(codes).toContain('BOWTIE_SYNTAX');
    expect(codes).toContain('BOWTIE_UNKNOWN_ID');
  });

  it.each(['', 'unquoted', '""', '"` `"'])(
    'does not report a malformed declaration as an unknown identifier: %j',
    (label) => {
      const source = bowtieFixture()
        .replace('threat T "Routing mismatch"', `threat T ${label}`)
        .replace('consequencePath TOP --> M --> C', 'consequencePath TOP --> M --> MISSING');
      const result = parseBowtie(source);
      expect(result.diagnostics.filter((item) => item.code === 'BOWTIE_SYNTAX')).toHaveLength(1);
      expect(
        result.diagnostics
          .filter((item) => item.code === 'BOWTIE_UNKNOWN_ID')
          .map((item) => source.slice(item.range.start, item.range.end))
      ).toEqual(['MISSING']);
      expect(result.model.nodes.some((node) => node.id === 'T')).toBe(false);
      expect(result.model.nodes.some((node) => node.id === 'C')).toBe(true);
    }
  );

  it('validates a later complete declaration even when an earlier declaration was malformed', () => {
    const source = bowtieFixture().replace(
      'threat T "Routing mismatch"',
      'threat T unquoted\nmitigativeBarrier T "Wrong side"'
    );
    const codes = parseBowtie(source).diagnostics.map((item) => item.code);
    expect(codes).toContain('BOWTIE_SYNTAX');
    expect(codes).toContain('BOWTIE_WRONG_SIDE');
    expect(codes).not.toContain('BOWTIE_UNKNOWN_ID');
  });

  it('enforces the supplied node and edge limits', () => {
    const result = parseBowtie(bowtieFixture(), { maxNodes: 3, maxEdges: 2 });
    expect(result.diagnostics.map((item) => item.code)).toEqual(
      expect.arrayContaining(['NODE_LIMIT', 'EDGE_LIMIT'])
    );
  });

  it('keeps state independent between calls', () => {
    parseBowtie(bowtieFixture('independent'));
    expect(parseBowtie(bowtieFixture()).model.nodes.map((node) => node.id)).toEqual([
      'H',
      'TOP',
      'T',
      'P',
      'M',
      'C',
    ]);
  });
});
