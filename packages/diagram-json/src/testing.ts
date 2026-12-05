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
