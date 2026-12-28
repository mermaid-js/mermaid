/**
 * `@mermaid-js/diagram-gantt/testing`: what the conformance gates read and a render never does:
 * the layout invariants. A workspace-only subpath, left out of the build and the tarball (#816).
 */
export { relativeUnit } from './dates/index.ts';
export { ganttLayoutViolations } from './layout/invariants.ts';
export type { GanttPlugin } from './plugin.ts';
export {
  detectGantt,
  ganttTokens,
  GanttTokenKind,
  JISON_NAMES,
  parseGantt,
} from './parser/index.ts';
export type {
  GanttParseOptions,
  GanttParseResult,
  GanttToken,
  GanttHeaderNode,
  GanttSettingName,
  GanttSettingNode,
  GanttTextStatementNode,
  GanttSectionNode,
  GanttTaskNode,
  GanttClickNode,
  GanttStatementNode,
  GanttDocument,
} from './parser/index.ts';
export type * from './model.ts';
export {
  GANTT_BAD_DURATION,
  GANTT_CONFIG_IGNORED,
  GANTT_ERROR_CODES,
  GANTT_EXCLUDES_IGNORED,
  GANTT_EXCLUDES_NOT_DRAWN,
  GANTT_METRICS,
  GANTT_TICK_INTERVAL_IGNORED,
  GANTT_UNKNOWN_TASK,
  GANTT_UNRESOLVED_TASK,
  layoutGantt,
} from './layout/index.ts';
export type {
  GanttLayoutContext,
  GanttDefaults,
  GanttMetrics,
  Rect,
  LabelSide,
  PlacedText,
  GanttTaskLabel,
  GanttBarKind,
  GanttBar,
  GanttBand,
  GanttSectionLabel,
  GanttTick,
  GanttAxis,
  GanttToday,
  GanttLayout,
} from './layout/index.ts';
export { schedule, ScheduleError } from './schedule/index.ts';
export { renderGantt, type GanttRenderContext } from './render/index.ts';
export type {
  Schedule,
  ScheduledTask,
  ScheduleErrorKind,
  ScheduleInput,
  ScheduleOptions,
  ScheduleTask,
} from './schedule/index.ts';
