import type { AstNode } from '@mermaid-js/core/parser-kit';

export interface OrgChartStatement extends AstNode {
  readonly name?: string;
}

export interface OrgChartDocument extends AstNode<'Document'> {
  children: OrgChartStatement[];
}
