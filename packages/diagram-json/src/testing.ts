/**
 * `@mermaid-js/diagram-json/testing`: what tests read and a render never does: the render
 * harness, which also returns the model and the layout, the token stream and the metrics. They
 * live outside the runtime entry, which mermaid loads for every JSON render, so that chunk stays
 * small (D217).
 */
export { JsonTokenKind, jsonTokens } from './parser/index.ts';
export type { JsonToken } from './parser/index.ts';
export { JSON_METRICS } from './layout/metrics.ts';
export { renderJsonForTest } from './render/harness.ts';
export type { RenderedJson, RenderJsonOptions } from './render/harness.ts';
export { JSON_DUPLICATE_KEY, JSON_FOLD_ROOT, JSON_PARSE, JSON_PATH_UNKNOWN } from './codes.ts';
export { renderJson } from './render/render.ts';
export {
  detectJson,
  detectYaml,
  MAX_JSON_DEPTH,
  parseJson,
  parseYamlDiagram,
} from './parser/index.ts';
export type {
  JsonAliasNode,
  JsonArrayNode,
  JsonDocument,
  JsonHeaderNode,
  JsonMemberNode,
  JsonObjectNode,
  JsonParseOptions,
  JsonParseResult,
  JsonScalarNode,
  JsonValueNode,
  YamlParseResult,
} from './parser/index.ts';
export type {
  JsonAlias,
  JsonArray,
  JsonBoolean,
  JsonMember,
  JsonModel,
  JsonNull,
  JsonNumber,
  JsonObject,
  JsonScalar,
  JsonString,
  JsonValue,
  JsonValueBase,
} from './model.ts';
export { layoutJson } from './layout/layout.ts';
export type {
  BoxView,
  JsonLayout,
  JsonPrepared,
  JsonRenderContext,
  RowView,
} from './layout/layout.ts';
export type { JsonBox, JsonRow, RowKind } from './layout/boxes.ts';
