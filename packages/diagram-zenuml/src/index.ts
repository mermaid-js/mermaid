/**
 * `@mermaid-js/diagram-zenuml`: ZenUML sequence diagram plugin, parser, custom layout engine,
 * SVG renderer, diagnostic codes, and model/AST/layout types.
 */
import type { DiagramPlugin } from '@mermaid-js/core';
import type { ZenumlLayout } from './layout/index.ts';
import type { ZenumlModel } from './model.ts';

export {
  ZENUML_DUPLICATE_STARTER,
  ZENUML_INVALID_WIDTH,
  ZENUML_INVALID_GROUP_COLOR,
  ZENUML_PARSE,
  ZENUML_UNCLOSED_BLOCK,
  ZENUML_INCOMPLETE,
  ZENUML_UNEXPECTED_CLOSER,
} from './codes.ts';
export { zenumlLabels } from './labels.ts';
export {
  layoutZenuml,
  zenumlMetrics,
  type ActivationLayout,
  type CommentLayout,
  type DividerLayout,
  type FragmentLayout,
  type FragmentSectionLayout,
  type GroupLayout,
  type MessageLayout,
  type MessageLayoutKind,
  type ParticipantLayout,
  type Rect,
  type RefLayout,
  type SelfLoopLayout,
  type TitleLayout,
  type ZenumlLayout,
  type ZenumlLayoutContext,
  type ZenumlMetrics,
} from './layout/index.ts';
export { IMPLICIT_STARTER, ZENUML_PARTICIPANT_KINDS } from './model.ts';
export type * from './model.ts';
export {
  detectZenuml,
  parseZenuml,
  ZenumlTokenKind,
  zenumlTokens,
  type ZenumlParseOptions,
  type ZenumlParseResult,
  type ZenumlToken,
} from './parser/index.ts';
export type * from './parser/ast.ts';
export { zenuml } from './plugin.ts';
export { renderZenuml, type ZenumlRenderContext } from './render/index.ts';

/** The plugin's contract. */
export type ZenumlPlugin = DiagramPlugin<ZenumlModel, ZenumlLayout>;
