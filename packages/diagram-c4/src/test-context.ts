/**
 * The C4 tests' context builder, which the layout specs (the package's and the conformance
 * layout corpus) share: the shared test context (`@mermaid-js/shared/testing/test-context`)
 * with the `c4` section and the plugin's defaults for it, and c4's theme table. The layout context
 * stays here: it is c4's own narrow `C4LayoutContext`, not a render context.
 */
import type { Warning } from '@mermaid-js/core';
import type { ResolvedConfig } from '@mermaid-js/core/config';
import type { Diagnostic } from '@mermaid-js/core/parser-kit';
import { preprocess, type PreprocessResult } from '@mermaid-js/core/preprocess';
import { tableMeasurer, type Measurer } from '@mermaid-js/core/text';
import { resolveThemeName, type Theme } from '@mermaid-js/core/theme';
import { namedTestTheme, testConfig } from '@mermaid-js/shared/testing/test-context';
import { C4_PLUGIN_CONFIG_DEFAULTS } from './config.ts';
import type { C4LayoutContext } from './layout/layout.ts';
import type { C4Model } from './model.ts';
import { parseC4 } from './parser/index.ts';
import { theme as c4ThemeTable } from './theme/table.ts';

/** The plugin's `configDefaults` as the config layer under the integrator's. */
export const C4_PLUGIN_DEFAULTS = { c4: C4_PLUGIN_CONFIG_DEFAULTS };

/** The config section of a c4-beta source: `c4beta` over `c4`, as the registry chains them (D534). */
export const C4_BETA_SECTION: readonly string[] = ['c4beta', 'c4'];

/**
 * The config a render of `pre` resolves: core's defaults and the `c4` section's generated
 * defaults (the plugin's `configDefaults`), then `integrator` as `initialize()` would get it, then
 * the front matter and `init` directives. With `beta`, the section is `c4beta` over `c4`, as the
 * registry chains them for a c4-beta source (D534); `c4beta`'s defaults come from core's.
 */
export const c4TestConfig = (
  pre?: PreprocessResult,
  integrator?: Readonly<Record<string, unknown>>,
  beta = false
): ResolvedConfig =>
  testConfig(beta ? C4_BETA_SECTION : 'c4', pre, integrator, undefined, C4_PLUGIN_DEFAULTS);

/** A source parsed: its model, its diagnostics, and the config its text resolves to. */
export interface ParsedC4 {
  readonly model: C4Model;
  readonly diagnostics: readonly Diagnostic[];
  readonly config: ResolvedConfig;
}

/** `src` preprocessed and parsed as the plugin does, with the config its text resolves to. */
export function parsedC4(src: string, integrator?: Readonly<Record<string, unknown>>): ParsedC4 {
  const preprocessed = preprocess(src);
  const { model, diagnostics } = parseC4(src, { preprocessed });
  return { model, diagnostics, config: c4TestConfig(preprocessed, integrator) };
}

/** A layout context over `config` and `theme`; warnings go to `warnings`. */
export function c4TestContext(
  config: ResolvedConfig,
  theme: Theme,
  warnings: Warning[] = [],
  measurer: Measurer = tableMeasurer
): C4LayoutContext {
  return { config, theme, measurer, warn: (w) => void warnings.push(w) };
}

/**
 * The theme a render draws in, built as the pipeline builds it: `name` resolved as the `theme`
 * option is (none gives the product default, `redux-color`, D151), with the plugin's table. A
 * layout spec that loads a theme by name alone misses the table and the default.
 */
export const c4TestTheme = (name?: string): Promise<Theme> =>
  namedTestTheme(resolveThemeName(name).name, c4ThemeTable);
