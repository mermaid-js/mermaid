import type { Diagnostics, Range } from '@mermaid-js/core/parser-kit';
import type { BowtieModel, BowtieNode, BowtiePath } from '../model.ts';
import type { BowtieDocument, BowtiePathStatement } from './ast.ts';

/** Structural rules follow the bounded proposal in mermaid-js/mermaid#8841. */
export function validateBowtie(
  model: BowtieModel,
  ast: BowtieDocument,
  diagnostics: Diagnostics,
  checkCompleteness = true,
  invalidDeclarations: ReadonlySet<string> = new Set()
): void {
  const byId = new Map(model.nodes.map((node) => [node.id, node]));
  const nodes = new Map(ast.children.map((node) => [node.id, node]));
  const range = (id: string): Range => nodes.get(id)?.range ?? ast.range;
  const used = new Set<string>();
  for (const path of model.paths) {
    const statement = nodes.get(path.ast);
    if (statement?.type !== 'Path') continue;
    validatePath(path, statement, byId, used, diagnostics, invalidDeclarations);
  }
  if (!checkCompleteness) return;
  for (const kind of ['hazard', 'topEvent'] as const) {
    if (model.nodes.filter((node) => node.kind === kind).length !== 1) {
      diagnostics.error('BOWTIE_CARDINALITY', `Declare exactly one ${kind}.`, ast.range);
    }
  }
  for (const kind of ['threat', 'consequence'] as const) {
    if (!model.nodes.some((node) => node.kind === kind)) {
      diagnostics.error('BOWTIE_CARDINALITY', `Declare at least one ${kind}.`, ast.range);
    }
  }
  for (const node of model.nodes) {
    if (node.kind !== 'hazard' && node.kind !== 'topEvent' && !used.has(node.id)) {
      diagnostics.error(
        'BOWTIE_ORPHAN',
        `Place ${node.id} on a complete ordered path.`,
        range(node.ast)
      );
    }
  }
}

function expectedKind(path: BowtiePath, index: number): BowtieNode['kind'] {
  if (path.kind === 'threatPath') {
    if (index === 0) return 'threat';
    if (index === path.nodes.length - 1) return 'topEvent';
    return 'preventiveBarrier';
  }
  if (index === 0) return 'topEvent';
  if (index === path.nodes.length - 1) return 'consequence';
  return 'mitigativeBarrier';
}

/** Paths are independent in this first port; controls are never duplicated implicitly. */
function validatePath(
  path: BowtiePath,
  statement: BowtiePathStatement,
  nodes: ReadonlyMap<string, BowtieNode>,
  used: Set<string>,
  diagnostics: Diagnostics,
  invalidDeclarations: ReadonlySet<string>
): void {
  const local = new Set<string>();
  for (const [index, id] of path.nodes.entries()) {
    const range = statement.references[index]?.range ?? statement.range;
    const node = nodes.get(id);
    if (!node) {
      if (!invalidDeclarations.has(id)) {
        diagnostics.error('BOWTIE_UNKNOWN_ID', `Declare ${id} to use it in a path.`, range);
      }
      continue;
    }
    if (local.has(id)) diagnostics.error('BOWTIE_CYCLE', `A path cannot repeat ${id}.`, range);
    local.add(id);
    const expected = expectedKind(path, index);
    if (node.kind !== expected) {
      diagnostics.error(
        'BOWTIE_WRONG_SIDE',
        `This position in ${path.kind} needs a ${expected}; ${id} is a ${node.kind}.`,
        range
      );
    }
    if (node.kind !== 'topEvent' && used.has(id)) {
      diagnostics.error(
        'BOWTIE_SHARED_PATH',
        `${id} occurs in more than one path. Shared path nodes are outside this first release.`,
        range
      );
    }
    used.add(id);
  }
}
