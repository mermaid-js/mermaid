/**
 * `@mermaid-js/diagram-packet/testing`: what the conformance gates read and a render never
 * does: v12's Langium token names, the token stream and the layout invariants (#456). They live
 * outside the runtime entry, which mermaid loads for every packet render, so that chunk stays
 * small (D217).
 */
export { LANGIUM_NAMES } from './parser/langium-names.ts';
export { PACKET_TRIVIA, PacketTokenKind, packetTokens } from './parser/index.ts';
export type { PacketToken } from './parser/index.ts';
export { PACKET_METRICS } from './layout/index.ts';
export { packetLayoutViolations } from './layout/invariants.ts';
export {
  detectPacket,
  isWholeField,
  MAX_PACKET_ROWS,
  PACKET_SEMANTIC_ERRORS,
  parsePacket,
} from './parser/index.ts';
export type {
  PacketDocument,
  PacketFieldDrop,
  PacketFieldNode,
  PacketHeaderNode,
  PacketParseOptions,
  PacketParseResult,
  PacketStatementNode,
  PacketTextNode,
} from './parser/index.ts';
export type { PacketField, PacketModel, PacketPiece } from './model.ts';
export { PACKET_CONFIG_DEFAULTS, packetConfig, packetSectionOf } from './config.ts';
export type { PacketConfig, PacketConfigProblem } from './config.ts';
export { layoutPacket } from './layout/index.ts';
export type {
  BitNumber,
  PacketLayout,
  PacketLayoutContext,
  PacketPieceLayout,
  PacketRowLayout,
  PlacedLabel,
} from './layout/index.ts';
export { renderPacket } from './render/index.ts';
export type { PacketRenderContext } from './render/index.ts';
