import { describe, expect, it } from 'vitest';
import { language } from '../language.ts';
import { parseOrgChart } from './parser.ts';

const errors = (text: string) =>
  parseOrgChart(text).diagnostics.filter((diagnostic) => diagnostic.severity === 'error');

describe('orgchart parser', () => {
  it.each(['orgchart', 'orgchart-beta'])('offers statement completions after %s', (header) => {
    const text = `${header}%% comment\n  sta`;
    const result = parseOrgChart(text, { probe: text.length });
    expect(result.probe).toBeDefined();
    expect(
      language.completions(result.probe!, { text, result }).map((item) => item.label)
    ).toContain('staff');
  });

  it('points a missing staff label to the end of the line', () => {
    const text = 'orgchart\n  CEO\n    staff  ';
    const diagnostic = errors(text).find((item) => item.code === 'ORGCHART_NODE');
    expect(diagnostic?.range).toEqual({ start: text.length, end: text.length });
  });

  it('builds the hierarchy, preserving labels, ids, order and accessibility', () => {
    const text = `---
title: Front title
---
orgchart-beta
accTitle: Organization
accDescr {
  The reporting structure
  and staff.
}
  ceo[CEO] "Anna"
    staff Finance "Bob"
    Engineering
      "Chief of staff"
    Sales %% comment
`;
    const { model, diagnostics, symbols } = parseOrgChart(text);
    expect(diagnostics).toEqual([]);
    expect(model.title).toBe('Front title');
    expect(model.accTitle).toBe('Organization');
    expect(model.accDescr).toBe('The reporting structure\nand staff.');
    expect(model.root).toMatchObject({ id: 'ceo', label: 'CEO', secondaryLabel: 'Anna' });
    expect(model.root?.staff.map((item) => item.label)).toEqual(['Finance']);
    expect(model.root?.children.map((item) => item.label)).toEqual(['Engineering', 'Sales']);
    expect(model.root?.children[0]?.children[0]?.label).toBe('Chief of staff');
    expect(symbols).toContainEqual(
      expect.objectContaining({ name: 'ceo', role: 'def', kind: 'node' })
    );
  });

  it.each([
    'orgchart-beta',
    'orgchart-beta\nstaff CEO',
    'orgchart-beta\nA\nB',
    'orgchart-beta\nA\n  staff S\n    B',
    'orgchart-beta\na[A]\n  a[B]',
    'orgchart-beta\nA\n  staff',
    'orgchart-beta\n""',
    'orgchart-beta\nA "unclosed',
    'orgchart-beta\nA\n  malformed[missing',
    'orgchart-beta\naccDescr { missing',
    'orgchart-beta\naccDescr { description } CEO',
  ])('reports an error for %s', (text) => {
    expect(errors(text).length).toBeGreaterThan(0);
  });

  it('handles tabs and CRLF, and does not keep state across parses', () => {
    const result = parseOrgChart('orgchart-beta\r\n A\r\n\tB\r\n');
    expect(result.model.root?.children[0]?.label).toBe('B');
    expect(parseOrgChart('orgchart-beta\n Other').model.nodes).toHaveLength(1);
  });

  it('keeps comment markers in quoted and bracketed labels', () => {
    const result = parseOrgChart(
      'orgchart-beta\n  a[CEO %% founder]\n    "R&D %% Labs" %% comment'
    );
    expect(result.diagnostics).toEqual([]);
    expect(result.model.root?.label).toBe('CEO %% founder');
    expect(result.model.root?.children[0]?.label).toBe('R&D %% Labs');
  });

  it.each(['orgchart', 'orgchart-beta'])('accepts orgchart as a node after %s', (header) => {
    const result = parseOrgChart(`${header}\n  CEO\n    orgchart`);
    expect(result.diagnostics).toEqual([]);
    expect(result.model.root?.children[0]?.label).toBe('orgchart');
  });

  it('still rejects a second orgchart-beta header', () => {
    expect(errors('orgchart\n  CEO\norgchart-beta').map((item) => item.code)).toContain(
      'ORGCHART_HEADER'
    );
  });

  it('keeps comment markers in metadata but strips node comments', () => {
    const result = parseOrgChart(`orgchart-beta
title Company %% title
accTitle: Team %% title
accDescr: Members %% description
  CEO %% comment`);
    expect(result.diagnostics).toEqual([]);
    expect(result.model.title).toBe('Company %% title');
    expect(result.model.accTitle).toBe('Team %% title');
    expect(result.model.accDescr).toBe('Members %% description');
    expect(result.model.root?.label).toBe('CEO');
  });

  it('only treats unquoted metadata prefixes at the start of a line as metadata', () => {
    const result = parseOrgChart(`orgchart-beta
  title Company
  CEO
    "title Officer" "Bob"
    Chief title Officer
    "accTitle: Officer"
    Chief accTitle: Officer
    "accDescr: Officer"
    Chief accDescr: Officer
    "accDescr { Officer }"
    Chief accDescr { Officer }`);
    expect(result.diagnostics).toEqual([]);
    expect(result.model.title).toBe('Company');
    expect(result.model.accTitle).toBe('');
    expect(result.model.accDescr).toBe('');
    expect(result.model.root?.children.map((node) => node.label)).toEqual([
      'title Officer',
      'Chief title Officer',
      'accTitle: Officer',
      'Chief accTitle: Officer',
      'accDescr: Officer',
      'Chief accDescr: Officer',
      'accDescr { Officer }',
      'Chief accDescr { Officer }',
    ]);
    expect(result.model.root?.children[0]?.secondaryLabel).toBe('Bob');
  });

  it('reports the original source range and enforces node and depth limits', () => {
    const text = '---\ntitle: X\n---\norgchart-beta\n  A\n    B\n      C';
    const result = parseOrgChart(text, { maxNodes: 1, maxEdges: 1, maxDepth: 1 });
    expect(result.diagnostics.map((diagnostic) => diagnostic.code)).toContain('NODE_LIMIT');
    expect(result.diagnostics.map((diagnostic) => diagnostic.code)).toContain('EDGE_LIMIT');
    const depth = result.diagnostics.find((diagnostic) => diagnostic.code === 'DEPTH_LIMIT');
    expect(depth && text.slice(depth.range.start, depth.range.end)).toBe('C');
  });
});
