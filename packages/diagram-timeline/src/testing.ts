import type { DiagramPlugin } from '@mermaid-js/core';
import type { TimelineModel } from './model.ts';
import type { TimelineLayout } from './layout/index.ts';
/**
 * `@mermaid-js/diagram-timeline/testing`: what the conformance gates read and a render never
 * does: the layout invariants. A workspace-only subpath, left out of the build and the tarball
 * (#816).
 */
export { timelineLayoutViolations, type ViolationOptions } from './layout/invariants.ts';
export type * from './model.ts';
export * from './layout/index.ts';
export * from './render/index.ts';
export { TIMELINE_PALETTE_IGNORED } from './codes.ts';
export {
  detectTimeline,
  JISON_NAMES,
  parseTimeline,
  TimelineTokenKind,
  timelineTokens,
} from './parser/index.ts';
export type * from './parser/ast.ts';
export type { TimelineParseOptions, TimelineParseResult, TimelineToken } from './parser/index.ts';
export type TimelinePlugin = DiagramPlugin<TimelineModel, TimelineLayout>;
