/**
 * Label ranges (D944): a gitGraph draws no label of its own on an element with an AST id. A
 * commit's bullet is labelled with its id, which `cherry-pick` and `parent:` refer to, and a
 * lane with its branch name, which `checkout` and `merge` refer to: both are names. A tag is
 * drawn text but part of its commit's statement, with no AST id of its own, and a message is
 * not drawn.
 */
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { parseGitGraph } from './index.ts';

const SRC = [
  'gitGraph',
  '  title History',
  '  commit id: "a" msg: "first" tag: "v1"',
  '  commit',
  '  branch dev',
  '  checkout dev',
  '  commit id: "b"',
  '  checkout main',
  '  merge dev tag: "v2"',
  '  cherry-pick id: "b"',
  '',
].join('\n');

describe('gitGraph label ranges (D944)', () => {
  it('gives no node a label: commit ids and branch names are names', () => {
    const { ast, diagnostics } = parseGitGraph(SRC);
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const nodes: AstNode[] = ast.children;
    expect(nodes.map((n) => [n.id, n.labelRange])).toEqual([
      ['st:1', undefined],
      ['st:2', undefined],
      ['c:a', undefined],
      ['c#1', undefined],
      ['b:dev', undefined],
      ['co:dev#1', undefined],
      ['c:b', undefined],
      ['co:main#1', undefined],
      ['m:dev#1', undefined],
      ['cp:b#1', undefined],
    ]);
  });
});
