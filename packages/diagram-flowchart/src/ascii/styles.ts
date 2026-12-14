import type { GlyphSet } from '@mermaid-js/core/ascii';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { styledWriter, styleStatementIds } from '@mermaid-js/shared/ascii/styled-graph';
import { listWriter, type LabelWriter } from '@mermaid-js/shared/ascii';
import type { Prepared } from '../render/prepare.ts';

export function labelWriter(glyphs: GlyphSet): LabelWriter {
  return styledWriter(listWriter(glyphs));
}

/** Restrict statement IDs in a partial drop to affected vertices, classes and links. */
export function droppedStatements(
  flow: Prepared,
  dropped: ReadonlySet<string>,
  ast?: AstNode
): string[] {
  const vertices = [...flow.nodes, ...flow.groups].filter((v) => dropped.has(v.ast));
  return styleStatementIds(
    vertices,
    flow.edges.some((e) => dropped.has(e.edge.ast)),
    ast
  );
}
