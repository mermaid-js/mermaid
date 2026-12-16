/**
 * Test-only entry (`@mermaid-js/diagram-kanban/testing`): the renderer's harness, for the
 * package's specs and the corpus render properties in conformance, and the model's board order,
 * for conformance's model parity, and the layout invariants.
 */
export { kanbanLayoutViolations } from './layout/invariants.ts';
export { renderKanbanForTest, TEST_VERSION } from './render/harness.ts';
export type { RenderedKanban, RenderKanbanOptions } from './render/harness.ts';
export { kanbanBoardOrder } from './model.ts';
export {
  detectKanban,
  JISON_NAMES,
  KanbanTokenKind,
  kanbanTokens,
  parseKanban,
} from './parser/index.ts';
export type {
  KanbanParseOptions,
  KanbanParseResult,
  KanbanToken,
  KanbanDecoration,
  KanbanData,
  KanbanItemNode,
  KanbanAccNode,
  KanbanStatementNode,
  KanbanDocument,
} from './parser/index.ts';
export type { KanbanPriorityKind, KanbanItem, KanbanColumn, KanbanModel } from './model.ts';
export { kanbanIconName, kanbanIcons } from './icons.ts';
export { kanbanLayoutInput, layoutKanban } from './layout/index.ts';
export type {
  KanbanLayoutContext,
  KanbanLayoutCard,
  KanbanLayoutColumn,
  KanbanLayoutInput,
  KanbanPriority,
  PlacedLabel,
  Rect,
  PriorityBar,
  KanbanIconSlot,
  CardLayout,
  ColumnLayout,
  KanbanLayout,
} from './layout/index.ts';
export { renderKanban } from './render/render.ts';
export { ICON_NOT_RENDERED } from './render/assets.ts';
export type { KanbanRenderContext } from './render/context.ts';
export {
  KANBAN_CONFIG_IGNORED,
  KANBAN_DATA_EMPTY,
  KANBAN_DECORATION_BEFORE_ITEM,
  KANBAN_ITEM_WITHOUT_COLUMN,
  KANBAN_PRIORITY,
  KANBAN_SHAPE,
} from './codes.ts';
