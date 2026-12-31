import type { AstNode, Range } from '@mermaid-js/core/parser-kit';
import type { BowtieNodeKind, BowtiePathKind } from '../model.ts';

export interface BowtieNodeStatement extends AstNode<'Node'> {
  readonly name: string;
  readonly kind: BowtieNodeKind;
}

export interface BowtieReference {
  readonly name: string;
  readonly range: Range;
}

export interface BowtiePathStatement extends AstNode<'Path'> {
  readonly kind: BowtiePathKind;
  readonly references: readonly BowtieReference[];
}

export type BowtieStatement =
  | BowtieNodeStatement
  | BowtiePathStatement
  | AstNode<'Header' | 'Title' | 'AccTitle' | 'AccDescr'>;

export interface BowtieDocument extends AstNode<'Document'> {
  children: BowtieStatement[];
}
