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

  it.each([
    ['orgchart\naccDescr {\n  sta|\n}\n  CEO', false],
    ['orgchart\naccDescr {\n  sta|', false],
    ['orgchart\naccDescr { description }\n  sta|', true],
  ])('offers statement completions only outside a description block: %s', (marked, expected) => {
    const offset = marked.indexOf('|');
    const text = marked.slice(0, offset) + marked.slice(offset + 1);
    const result = parseOrgChart(text, { probe: offset });
    const completions = language.completions(result.probe!, { text, result });
    expect(completions.some((item) => item.label === 'staff')).toBe(expected);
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

  it('keeps quotes inside bracketed labels and reads a following secondary label', () => {
    const result = parseOrgChart('orgchart\n  ceo[CEO "Founder"] "Alice"\n    staff s["Advisor"]');
    expect(result.diagnostics).toEqual([]);
    expect(result.model.root).toMatchObject({
      id: 'ceo',
      label: 'CEO "Founder"',
      secondaryLabel: 'Alice',
    });
    expect(result.model.root?.staff[0]).toMatchObject({ id: 's', label: '"Advisor"' });
  });

  it.each([
    ['ceo[CEO "Founder] %% comment', 'CEO "Founder'],
    ['ceo[CEO "Founder"] %% comment', 'CEO "Founder"'],
    ['"CEO ] %% Founder" %% comment', 'CEO ] %% Founder'],
  ])('keeps a trailing comment outside the label: %s', (node, label) => {
    const result = parseOrgChart(`orgchart\n  ${node}`);
    expect(result.diagnostics).toEqual([]);
    expect(result.model.root?.label).toBe(label);
  });

  it.each([
    ['\u00a0ceo[CEO]', 'ceo'],
    ['CEO\n  \u00a0\u00a0\u00a0\u00a0\u00a0staff staff[Advisor]', 'staff'],
    ['CEO\n  staff \u00a0staff[Advisor]', 'staff'],
  ])('records explicit ID ranges after whitespace: %s', (nodes, id) => {
    const text = `orgchart\n${nodes}`;
    const result = parseOrgChart(text);
    expect(result.diagnostics).toEqual([]);
    const symbol = result.symbols.find((item) => item.name === id);
    expect(symbol).toBeDefined();
    expect(text.slice(symbol!.range.start, symbol!.range.end)).toBe(id);
    if (id === 'staff') expect(text.slice(symbol!.range.end)).toMatch(/^\[Advisor\]/);
  });

  it.each([
    ['orgchart-node-1[CEO]\n    Worker', 'orgchart-node-1', 'CEO'],
    ['CEO\n    orgchart-node-0[Worker]', 'orgchart-node-0', 'Worker'],
  ])('does not collide generated IDs with explicit IDs: %s', (nodes, explicitId, label) => {
    const result = parseOrgChart(`orgchart\n  ${nodes}`);
    expect(result.diagnostics).toEqual([]);
    expect(result.model.nodes).toHaveLength(2);
    expect(result.model.nodes.find((node) => node.id === explicitId)?.label).toBe(label);
    expect(new Set(result.model.nodes.map((node) => node.id)).size).toBe(2);
  });

  it('keeps generated IDs distinct from explicit IDs, including staff IDs', () => {
    const result = parseOrgChart(
      'orgchart\n  CEO\n    orgchart-node-0[One]\n    staff orgchart-node-1[Two]\n    Worker'
    );
    expect(result.diagnostics).toEqual([]);
    expect(result.model.nodes[1]?.id).toBe('orgchart-node-0');
    expect(result.model.nodes[2]?.id).toBe('orgchart-node-1');
    expect(new Set(result.model.nodes.map((node) => node.id)).size).toBe(4);
  });

  it.each([
    ['orgchart-node-1[CEO]\n    Worker', 'orgchart-node-1', 'Worker'],
    ['CEO\n    orgchart-node-0[Worker]', 'orgchart-node-0', 'CEO'],
  ])('keeps anonymous IDs stable when an explicit ID is renamed: %s', (nodes, id, label) => {
    const before = parseOrgChart(`orgchart\n  ${nodes}`);
    const after = parseOrgChart(`orgchart\n  ${nodes.replace(id, 'renamed')}`);
    expect(before.diagnostics).toEqual([]);
    expect(after.diagnostics).toEqual([]);
    const anonymous = before.model.nodes.find((node) => node.label === label);
    expect(after.model.nodes.find((node) => node.label === label)).toMatchObject({
      id: anonymous?.id,
      ast: anonymous?.ast,
    });
  });

  it('keeps anonymous IDs stable when an explicit node is inserted before them', () => {
    const before = parseOrgChart('orgchart\n  CEO\n    Worker');
    const after = parseOrgChart('orgchart\n  CEO\n    named[Manager]\n    Worker');
    expect(before.diagnostics).toEqual([]);
    expect(after.diagnostics).toEqual([]);
    expect(after.model.nodes.find((node) => node.label === 'Worker')).toMatchObject({
      id: before.model.nodes[1]?.id,
      ast: before.model.nodes[1]?.ast,
    });
  });

  it('continues to reject duplicate explicit IDs', () => {
    expect(errors('orgchart\n  a[CEO]\n    a[Worker]').map((item) => item.code)).toContain(
      'ORGCHART_DUPLICATE_ID'
    );
  });

  it('retains an empty title as metadata, not a node', () => {
    const result = parseOrgChart('orgchart\ntitle \t\n  CEO');
    expect(result.diagnostics).toEqual([]);
    expect(result.model.title).toBe('');
    expect(result.model.root?.label).toBe('CEO');
    expect(result.ast.children.map((node) => node.type)).toEqual(['Header', 'Title', 'Node']);
  });

  it('reports same-line description statements and continues on the following line', () => {
    const result = parseOrgChart(
      'orgchart\n  CEO\naccDescr { first } accDescr { second } %% comment\n    Engineer'
    );
    expect(result.diagnostics.map((item) => item.code)).toEqual(['ORGCHART_STATEMENT']);
    expect(result.model.accDescr).toBe('second');
    expect(result.model.root?.children[0]?.label).toBe('Engineer');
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
