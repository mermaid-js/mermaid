/**
 * Test-only (not built, not exported): renders a hand-built `TimelineModel` for the package's
 * own specs, which read no files and hold no parser-produced corpus. It builds the render
 * context much as the public pipeline does (`mermaid/src/api.ts` `themeFor`,
 * `core/src/pipeline/draw.ts`): core's config defaults under the integrator's config, the theme
 * with its `themeVariables` and its dark half for `theme: 'auto'`, the deterministic table
 * measurer, and the writer with the theme's gradient; it has no `inline` or `labels`. Parsed
 * sources go through `createMermaid().render()` instead (`packages/mermaid/src/timeline.spec.ts`,
 * `packages/conformance/src/timeline/render.spec.ts`).
 */
import type { DiagramPlugin, RenderContext, Warning } from '@mermaid-js/core';
import { CORE_DEFAULTS, resolveConfig, type ResolvedConfig } from '@mermaid-js/core/config';
import { pxProfile } from '@mermaid-js/core/layout';
import { resolveLimits } from '@mermaid-js/core/limits';
import { streamWriter } from '@mermaid-js/core/svg';
import { tableMeasurer } from '@mermaid-js/core/text';
import { createTheme, loadTheme, resolveThemeName } from '@mermaid-js/core/theme';
import { layoutTimeline, type TimelineLayout } from '../layout/index.ts';
import type { TimelineModel } from '../model.ts';
import { renderTimeline } from './render.ts';
import { timeline as diagramPlugin } from '../plugin.ts';

/** The diagram's own theme table (D331), passed to `createTheme` as the pipeline does. */
const { theme: diagramTheme }: Pick<DiagramPlugin, 'id' | 'theme'> = diagramPlugin;

export interface RenderForTestOptions {
  /** Integrator config, as `initialize()` would get it. */
  readonly config?: Readonly<Record<string, unknown>>;
  readonly idPrefix?: string;
  /** `output.cssVariables`: `false` draws literal colours. Core's default when absent. */
  readonly cssVariables?: boolean;
  /** Replaces the layout before it is drawn (the cost spec counts what the renderer reads). */
  readonly mapLayout?: (layout: TimelineLayout) => TimelineLayout;
}

export interface RenderedForTest {
  readonly svg: string;
  readonly layout: TimelineLayout;
  readonly config: ResolvedConfig;
  readonly warnings: readonly Warning[];
  /** The render's gradient id, or false when the theme draws none (for `assertInert`). */
  readonly gradient: string | false;
  /** Whether the SVG carries a `theme: 'auto'` style sheet (for `assertInert`). */
  readonly themeStyle: boolean;
}

export const TEST_VERSION = '13.0.0-alpha.0';

export async function renderForTest(
  model: TimelineModel,
  options: RenderForTestOptions = {}
): Promise<RenderedForTest> {
  const warnings: Warning[] = [];
  const warn = (w: Warning): void => void warnings.push({ code: w.code, message: w.message });
  const config = resolveConfig(CORE_DEFAULTS, options.config, undefined, [], undefined, {
    warn,
    section: 'timeline',
  });
  const idPrefix = options.idPrefix ?? 'mermaid-0';
  const choice = resolveThemeName(config.theme, warn);
  const theme = createTheme(await loadTheme(choice.name), {
    diagram: diagramTheme,
    themeVariables: config.themeVariables as Record<string, unknown> | undefined,
    dark: choice.dark ? await loadTheme(choice.dark) : undefined,
    warn,
    idPrefix: () => idPrefix,
    cssVariables: options.cssVariables,
  });
  const ctx: RenderContext = {
    config,
    measurer: tableMeasurer,
    units: pxProfile,
    theme,
    securityLevel: 'strict',
    idPrefix,
    version: TEST_VERSION,
    layout: () => {
      throw new Error('timeline lays itself out');
    },
    limits: resolveLimits(config),
    warn,
  };
  const laid = layoutTimeline(model, ctx);
  const layout = options.mapLayout ? options.mapLayout(laid) : laid;
  const gradient = theme.gradient();
  const w = streamWriter({ gradient });
  renderTimeline(model, layout, ctx, w);
  return {
    svg: w.finish(),
    layout,
    config,
    warnings,
    gradient: gradient?.id ?? false,
    themeStyle: theme.autoDeclarations() !== undefined,
  };
}
