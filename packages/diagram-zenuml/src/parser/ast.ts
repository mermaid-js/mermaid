/**
 * ZenUML AST (R-PARSE-8, DESIGN §4.2): every node has a semantic id built from the user's
 * names and a source range:
 *
 * | element                                | id                      |
 * | -------------------------------------- | ----------------------- |
 * | header (`zenuml`)                      | `header`                |
 * | first mention/declaration of `A`       | `p:A`                   |
 * | later mention/declaration of `A`       | `p:A@2`, `p:A@3`, …     |
 * | group                                  | `g:<ordinal>`           |
 * | message from `A` to `B`                | `m:A>B`, then `m:A>B#2` |
 * | fragment (`alt`, `loop`, `try`, …)     | `f:<kind>#<ordinal>`    |
 * | reference (`ref`)                      | `ref:<ordinal>`         |
 * | divider (`== …`)                       | `div:<ordinal>`         |
 * | other statement (`title`, `starter`, `accTitle`, `accDescr`, section) | `st:<ordinal>` |
 */
import type { AstNode, Range } from '@mermaid-js/core/parser-kit';
import type { ZenumlFragmentKind, ZenumlParticipantKind } from '../model.ts';

export type ZenumlHeader = AstNode<'ZenumlHeader'>;

export interface ZenumlTitle extends AstNode<'ZenumlTitle'> {
  text: string;
}

export interface ZenumlAccTitle extends AstNode<'ZenumlAccTitle'> {
  text: string;
}

export interface ZenumlAccDescr extends AstNode<'ZenumlAccDescr'> {
  text: string;
}

export interface ZenumlParticipantNode extends AstNode<'ZenumlParticipant'> {
  name: string;
  nameRange: Range;
  label: string;
  kind: ZenumlParticipantKind;
  annotator?: string;
  stereotype?: string;
  color?: string;
  width?: number;
  isStarter?: boolean;
}

export interface ZenumlStarterNode extends AstNode<'ZenumlStarter'> {
  name: string;
  nameRange: Range;
}

export interface ZenumlGroupNode extends AstNode<'ZenumlGroup'> {
  label?: string;
  color?: string;
  children: ZenumlParticipantNode[];
}

export interface ZenumlSyncNode extends AstNode<'ZenumlSync'> {
  from: string;
  to: string;
  method: string;
  args?: string;
  assignee?: string;
  assigneeType?: string;
  comment?: string;
  children: ZenumlStatementNode[];
}

export interface ZenumlAsyncNode extends AstNode<'ZenumlAsync'> {
  from: string;
  to: string;
  label: string;
  comment?: string;
}

export interface ZenumlCreateNode extends AstNode<'ZenumlCreate'> {
  from: string;
  to: string;
  args?: string;
  assignee?: string;
  assigneeType?: string;
  comment?: string;
  children: ZenumlStatementNode[];
}

export interface ZenumlReturnNode extends AstNode<'ZenumlReturn'> {
  from: string;
  to: string;
  label: string;
  explicitArrow?: boolean;
  comment?: string;
}

export interface ZenumlFragmentSectionNode extends AstNode<'ZenumlFragmentSection'> {
  kind: string;
  label?: string;
  children: ZenumlStatementNode[];
}

export interface ZenumlFragmentNode extends AstNode<'ZenumlFragment'> {
  fragment: ZenumlFragmentKind;
  label?: string;
  comment?: string;
  children: ZenumlFragmentSectionNode[];
}

export interface ZenumlRefNode extends AstNode<'ZenumlRef'> {
  participants: string[];
  label: string;
  comment?: string;
}

export interface ZenumlDividerNode extends AstNode<'ZenumlDivider'> {
  label: string;
  comment?: string;
}

export type ZenumlStatementNode =
  | ZenumlHeader
  | ZenumlTitle
  | ZenumlAccTitle
  | ZenumlAccDescr
  | ZenumlParticipantNode
  | ZenumlStarterNode
  | ZenumlGroupNode
  | ZenumlSyncNode
  | ZenumlAsyncNode
  | ZenumlCreateNode
  | ZenumlReturnNode
  | ZenumlFragmentNode
  | ZenumlRefNode
  | ZenumlDividerNode;

export interface ZenumlDocument extends AstNode<'ZenumlDocument'> {
  children: ZenumlStatementNode[];
}
