/**
 * Test harness (`@mermaid-js/diagram-json/testing`): the shared render harness
 * (`@mermaid-js/shared/testing/render-harness`) over the JSON plugin and its theme table, laid
 * out with core's `layered` or the engine given.
 */
import { layered } from '@mermaid-js/core/layout';
import {
  createRenderHarness,
  type TestRender,
  type TestRenderOptions,
} from '@mermaid-js/shared/testing/render-harness';
import type { JsonLayout } from '../layout/layout.ts';
import type { JsonModel } from '../model.ts';
import type { JsonDocument } from '../parser/index.ts';
import { json } from '../plugin.ts';

export type RenderJsonOptions = Pick<
  TestRenderOptions,
  | 'config'
  | 'idPrefix'
  | 'outline'
  | 'measurer'
  | 'engine'
  | 'allowErrors'
  | 'cssVariables'
  | 'tree'
>;

export type RenderedJson = TestRender<JsonModel, JsonLayout, JsonDocument>;

/** Renders `input` (a source, parsed with its front matter and directives, or a model). */
export const renderJsonForTest: (
  input: string | JsonModel,
  options?: RenderJsonOptions
) => Promise<RenderedJson> = createRenderHarness(json, { engine: layered });
