// Test helper: renders a JSON diagram to text through the `./ascii` entry, as the pipeline does
// (front matter, parser, cell layout and drawing), with the generated defaults and classic theme.
import type { TextRenderContext, Warning } from '@mermaid-js/core';
import { resolveLimits } from '@mermaid-js/core/limits';
import { cellMeasurer } from '@mermaid-js/core/ascii';
import { CORE_DEFAULTS, resolveConfig, type ResolvedConfig } from '@mermaid-js/core/config';
import { cellProfile, layered } from '@mermaid-js/core/layout';
import { preprocess } from '@mermaid-js/core/preprocess';
import { createTheme, loadTheme, type Theme } from '@mermaid-js/core/theme';
import { ascii } from '../ascii.ts';
import { layoutJson, type JsonPrepared } from '../layout/layout.ts';
import { cellMetrics } from '../layout/metrics.ts';
import { cellDrawing, type CellDrawing } from './route.ts';
import { jsonConfigDefaults } from '../generated/config-defaults.ts';
import type { JsonModel } from '../model.ts';
import { detectYaml, parseJson, parseYamlDiagram } from '../parser/index.ts';
import { theme as diagramTheme } from '../theme/table.ts';

export interface DrawOptions {
  charset?: 'unicode' | 'ascii';
  padding?: 'compact' | 'roomy';
}

export interface Drawn {
  text: string;
  warnings: Warning[];
  model: JsonModel;
}

// Text output reads no theme colour; the classic theme gives the font it measures with.
const classic: Promise<Theme> = loadTheme('classic').then((t) =>
  createTheme(t, { diagram: diagramTheme })
);

export async function context(
  src: string,
  options: DrawOptions
): Promise<{ ctx: TextRenderContext; warnings: Warning[]; model: JsonModel }> {
  const pre = preprocess(src);
  const resolved = resolveConfig(CORE_DEFAULTS, {}, pre.frontMatter?.config, [], {
    json: jsonConfigDefaults,
  } as never);
  const config = {
    ...resolved,
    ascii: { ...(resolved as { ascii?: object }).ascii, ...options },
  } as unknown as ResolvedConfig;
  const parse = detectYaml(src, pre)
    ? parseYamlDiagram(src, { preprocessed: pre })
    : parseJson(src, { preprocessed: pre });
  const theme = await classic;
  const warnings: Warning[] = [];
  const ctx = {
    config,
    limits: resolveLimits(config),
    measurer: cellMeasurer,
    units: cellProfile(options.padding),
    theme,
    layout: (graph) => layered(graph, { config }),
    warn: (w: Warning) => void warnings.push(w),
    ast: parse.ast,
  } as Partial<TextRenderContext> as TextRenderContext;
  return { ctx, warnings, model: parse.model };
}

/** `src` as text, with its warnings. */
export async function draw(src: string, options: DrawOptions = {}): Promise<Drawn> {
  const { ctx, warnings, model } = await context(src, options);
  return { text: ascii(model, undefined, ctx), warnings, model };
}

/** The cell layout the hook draws `src` from: the measured boxes, their frames and the routes. */
export async function cells(
  src: string,
  options: DrawOptions = {}
): Promise<{ json: JsonPrepared; drawing: CellDrawing; model: JsonModel }> {
  const { ctx, model } = await context(src, options);
  const laid = layoutJson(model, ctx, cellMetrics(ctx.units));
  return { json: laid.json!, drawing: cellDrawing(laid.json!, laid, model.direction), model };
}

/** Draws and returns the text alone. */
export const text = async (src: string, options?: DrawOptions): Promise<string> =>
  (await draw(src, options)).text;
