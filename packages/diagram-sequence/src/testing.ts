import type { DiagramPlugin } from '@mermaid-js/core';
import type { SequenceModel } from './model.ts';
import type { SequenceLayout } from './layout/index.ts';
/**
 * `@mermaid-js/diagram-sequence/testing`: what the conformance gates read and a render never
 * does: the layout invariants. A workspace-only subpath, left out of the build and the tarball
 * (#816).
 */
export { sequenceLayoutViolations } from './layout/invariants.ts';
export type * from './model.ts';
export { layoutSequence, type SequenceLayout, type SequenceLayoutContext } from './layout/index.ts';
export {
  detectSequence,
  JISON_NAMES,
  parseSequence,
  SequenceTokenKind,
  sequenceTokens,
} from './parser/index.ts';
export type * from './parser/ast.ts';
export { renderSequence, type SequenceRenderContext } from './render/index.ts';
export type { SequenceParseOptions, SequenceParseResult, SequenceToken } from './parser/index.ts';
export type SequencePlugin = DiagramPlugin<SequenceModel, SequenceLayout>;
