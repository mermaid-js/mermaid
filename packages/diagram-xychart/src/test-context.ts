/**
 * The layout context the XY chart tests lay out with (the package specs, the conformance layout
 * corpus and parity): the `default` theme, the table measurer unless one is given, warnings
 * collected, and an `xyChart` config section.
 */
import type { Warning } from '@mermaid-js/core';
import { tableMeasurer, type Measurer } from '@mermaid-js/core/text';
import type { Theme } from '@mermaid-js/core/theme';
import { namedTestTheme, sectionConfig } from '@mermaid-js/shared/testing/test-context';
import { XYCHART_SECTION } from './config.ts';
import type { XyChartLayoutContext } from './layout/index.ts';
import { theme as table } from './theme/table.ts';

/**
 * The `classic` theme (v12's `default`) resolved with the XY chart's theme table (D331): the
 * layout specs compare with v12, whose line plots are 2 px wide. The new `default` draws them
 * 2.5 px wide (`xyChartLineWidth`, D909), which the layout reads.
 */
export const xyChartTestTheme = (): Promise<Theme> => namedTestTheme('classic', table);

/** A layout context over `theme` with the `xyChart` section `section`; warnings go to `warnings`. */
export const xyChartTestContext = (
  theme: Theme,
  section: Readonly<Record<string, unknown>> = {},
  options: { measurer?: Measurer; warnings?: Warning[] } = {}
): XyChartLayoutContext => ({
  config: sectionConfig(XYCHART_SECTION, section),
  theme,
  measurer: options.measurer ?? tableMeasurer,
  warn: (w) => void options.warnings?.push(w),
});
