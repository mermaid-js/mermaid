/**
 * Duplicate-key handling in `parseYamlDocument` (`duplicateKeys?: boolean`, D871, #1630).
 */
import { LineIndex } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { parseYamlDocument } from './index.ts';
import type { YamlAliasNode, YamlMapNode, YamlScalarNode, YamlTreeOptions } from './index.ts';

describe('parseYamlDocument duplicateKeys option (D871, #1630)', () => {
  it('keeps block mapping duplicates in source order with a warning when duplicateKeys is true', () => {
    const src = 'a: 1\nb: 2\na: 3\na: "four"\n';
    const opts: YamlTreeOptions = { tree: true, duplicateKeys: true };
    const r = parseYamlDocument(src, opts);
    expect(r.value).toEqual({ a: 1, b: 2 });
    const root = r.root as YamlMapNode;
    expect(root.pairs.map((p) => [p.key, (p.value as YamlScalarNode).value])).toEqual([
      ['a', 1],
      ['b', 2],
      ['a', 3],
      ['a', 'four'],
    ]);
    expect(
      r.diagnostics.map((d) => {
        const pos = new LineIndex(src).position(d.range.start);
        return {
          code: d.code,
          severity: d.severity,
          text: src.slice(d.range.start, d.range.end),
          line: pos.line + 1,
          col: pos.column + 1,
        };
      })
    ).toEqual([
      { code: 'YAML_DUPLICATE_KEY', severity: 'warning', text: 'a', line: 3, col: 1 },
      { code: 'YAML_DUPLICATE_KEY', severity: 'warning', text: 'a', line: 4, col: 1 },
    ]);
  });

  it('rejects duplicate keys when duplicateKeys is omitted or false', () => {
    const src = 'a: 1\nb: 2\na: 3\n';

    const nonTree = parseYamlDocument(src);
    expect(nonTree.value).toBeNull();
    expect(nonTree.diagnostics.map((d) => [d.code, d.severity])).toEqual([
      ['YAML_SYNTAX', 'error'],
    ]);

    for (const opts of [{ tree: true }, { tree: true, duplicateKeys: false }] as const) {
      const r = parseYamlDocument(src, opts);
      expect(r.diagnostics.map((d) => [d.code, d.severity])).toEqual([['YAML_SYNTAX', 'error']]);
      expect(r.value).toEqual({ a: 1, b: 2 });
      const root = r.root as YamlMapNode;
      expect(root.pairs.map((p) => [p.key, p.value !== undefined])).toEqual([
        ['a', true],
        ['b', true],
        ['a', false],
      ]);
    }
  });

  it('handles flow map duplicates, nested duplicates, quoted/numeric equivalents, and unsafe keys', () => {
    const src = [
      'flow: { a: 1, a: 2, a: 3 }',
      'nested:',
      '  dup:',
      '    x: 10',
      '  dup:',
      '    x: 20',
      '1: first',
      '"1": second',
      '__proto__: drop1',
      '__proto__: drop2',
      '',
    ].join('\n');
    const r = parseYamlDocument(src, { tree: true, duplicateKeys: true });
    expect(r.value).toEqual({
      flow: { a: 1 },
      nested: { dup: { x: 10 } },
      '1': 'first',
    });
    const root = r.root as YamlMapNode;
    const flowMap = root.pairs[0]!.value as YamlMapNode;
    expect(flowMap.pairs.map((p) => [p.key, (p.value as YamlScalarNode).value])).toEqual([
      ['a', 1],
      ['a', 2],
      ['a', 3],
    ]);
    const nestedMap = root.pairs[1]!.value as YamlMapNode;
    expect(
      nestedMap.pairs.map((p) => [
        p.key,
        ((p.value as YamlMapNode).pairs[0]!.value as YamlScalarNode).value,
      ])
    ).toEqual([
      ['dup', 10],
      ['dup', 20],
    ]);
    expect(root.pairs.slice(2).map((p) => [p.key, (p.value as YamlScalarNode).value])).toEqual([
      ['1', 'first'],
      ['1', 'second'],
    ]);
    expect(
      r.diagnostics.map((d) => [d.code, d.severity, src.slice(d.range.start, d.range.end)])
    ).toEqual([
      ['YAML_DUPLICATE_KEY', 'warning', 'a'],
      ['YAML_DUPLICATE_KEY', 'warning', 'a'],
      ['YAML_DUPLICATE_KEY', 'warning', 'dup'],
      ['YAML_DUPLICATE_KEY', 'warning', '"1"'],
      ['YAML_UNSAFE_KEY', 'warning', '__proto__'],
      ['YAML_UNSAFE_KEY', 'warning', '__proto__'],
    ]);

    expect(parseYamlDocument('{ a: 1, a: 2 }').diagnostics[0]?.severity).toBe('error');
  });

  it('keeps duplicate pairs across root merge recovery when duplicateKeys is true', () => {
    const src = 'a: 1\n- 1\na: 2\n';
    const on = parseYamlDocument(src, { tree: true, duplicateKeys: true });
    expect(on.value).toEqual({ a: 1 });
    expect(
      (on.root as YamlMapNode).pairs.map((p) => [p.key, (p.value as YamlScalarNode).value])
    ).toEqual([
      ['a', 1],
      ['a', 2],
    ]);
    expect(on.diagnostics.map((d) => [d.code, d.severity])).toEqual([
      ['YAML_SYNTAX', 'error'],
      ['YAML_DUPLICATE_KEY', 'warning'],
    ]);

    const off = parseYamlDocument(src, { tree: true, duplicateKeys: false });
    expect((off.root as YamlMapNode).pairs.map((p) => [p.key, p.value !== undefined])).toEqual([
      ['a', true],
      ['a', false],
    ]);
    expect(off.diagnostics.map((d) => [d.code, d.severity])).toEqual([
      ['YAML_SYNTAX', 'error'],
      ['YAML_SYNTAX', 'error'],
    ]);

    const restarted = parseYamlDocument('  a: 1\nb: 2\nb: 3\n', {
      tree: true,
      duplicateKeys: true,
    });
    expect(restarted.value).toEqual({ a: 1, b: 2 });
    expect(
      (restarted.root as YamlMapNode).pairs.map((p) => [p.key, (p.value as YamlScalarNode).value])
    ).toEqual([
      ['a', 1],
      ['b', 2],
      ['b', 3],
    ]);
    expect(restarted.diagnostics.map((d) => [d.code, d.severity, d.range.start])).toEqual([
      ['YAML_SYNTAX', 'error', 7],
      ['YAML_DUPLICATE_KEY', 'warning', 12],
    ]);
  });

  it('combines orthogonally with anchors (neither, either, or both)', () => {
    const dupAndAnchor = 'a: &x 1\na: *x\n';

    const dupOnly = parseYamlDocument(dupAndAnchor, {
      tree: true,
      anchors: false,
      duplicateKeys: true,
    });
    expect(dupOnly.diagnostics.every((d) => d.severity === 'error')).toBe(true);
    expect(dupOnly.diagnostics).toHaveLength(2);

    const anchorOnly = parseYamlDocument(dupAndAnchor, {
      tree: true,
      anchors: true,
      duplicateKeys: false,
    });
    expect(anchorOnly.diagnostics.map((d) => [d.code, d.severity])).toEqual([
      ['YAML_SYNTAX', 'error'],
    ]);
    expect(
      (anchorOnly.root as YamlMapNode).pairs.map((p) => [p.key, p.value !== undefined])
    ).toEqual([
      ['a', true],
      ['a', false],
    ]);

    const both = parseYamlDocument('a: &x 1\na: *x\nf: { k: &y 2, k: *y }\n', {
      tree: true,
      anchors: true,
      duplicateKeys: true,
    });
    expect(both.value).toEqual({ a: 1, f: { k: 2 } });
    expect(both.diagnostics.map((d) => [d.code, d.severity])).toEqual([
      ['YAML_DUPLICATE_KEY', 'warning'],
      ['YAML_DUPLICATE_KEY', 'warning'],
    ]);
    const root = both.root as YamlMapNode;
    const firstA = root.pairs[0]!.value as YamlScalarNode;
    const secondA = root.pairs[1]!.value as YamlAliasNode;
    expect(firstA.anchor).toBe('x');
    expect(secondA.kind).toBe('alias');
    expect(secondA.target).toBe(firstA);
  });
});
