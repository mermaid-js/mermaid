/**
 * `@mermaid-js/diagram-usecase/testing`: what the conformance gates read and a render never
 * does (as wardley's, #487): v12's Chevrotain token names, the token stream and the text v12
 * lexed. They live outside the runtime entry, so the chunk mermaid loads for a usecase render
 * stays small (D217).
 */
import { paletteSlots } from '@mermaid-js/shared/svg/document';
export {
  CHEVROTAIN_NAMES,
  lexText,
  UsecaseTokenKind,
  usecaseTokens,
  usecaseView,
} from './parser/index.ts';
export type { UsecaseToken, UsecaseView } from './parser/index.ts';
export { usecaseLayoutProblems } from './layout/invariants.ts';
export { renderUsecaseForTest } from './render/harness.ts';
export type { RenderedUsecase, RenderUsecaseOptions } from './render/harness.ts';
/** The palette slots as the renderer reads them (fill by slot). */
export const usecasePaletteSlots = (
  theme: Parameters<typeof paletteSlots>[0]
): ReturnType<typeof paletteSlots> => paletteSlots(theme, 'slot');
export { renderUsecase } from './render/index.ts';
export type { UsecaseRenderContext } from './render/index.ts';
export { detectUsecase, parseUsecase } from './parser/index.ts';
export type { UsecaseParseOptions, UsecaseParseResult } from './parser/index.ts';
export type * from './parser/ast.ts';
export type * from './model.ts';
export * from './codes.ts';
export { layoutUsecase } from './layout/layout.ts';
export type { UsecaseLayout, UsecaseLayoutContext } from './layout/layout.ts';
export { prepareUsecase } from './layout/prepare.ts';
export type {
  ActorView,
  BoundaryView,
  EndMarkers,
  JsonRowView,
  JsonTableView,
  MarkerType,
  NoteEdgeView,
  NoteView,
  RelationEdgeView,
  UsecaseEdgeView,
  UsecaseNodeView,
  UsecasePrepared,
  UseCaseView,
} from './layout/prepare.ts';
export type { ConfigFont, UsecaseConfigKey, UsecaseLayoutConfig } from './config.ts';
