/**
 * ELK layouts for Mermaid v13 (D171). For Mermaid v12, use `@mermaid-js/layout-elk@1.0.2`.
 * Both versions use the same registration call with the default export. In v13 you can also
 * import the named export `elkLayouts`.
 *
 * ```ts
 * import elkLayouts from '@mermaid-js/layout-elk';
 * mermaid.registerLayoutLoaders(elkLayouts);
 * ```
 *
 * Each loader imports the engine (and elkjs) on first use. Installing the package changes no
 * default: ELK lays out only diagrams that name it (D127, R-LAYOUT-7).
 *
 * Every loader carries the package's config fragment (the `elk` section, D153), so core knows
 * the `elk.*` keys from registration on, and the package's extension (`extension.ts`): its
 * `postLayout` turns what the engine noted into warnings. It is small and does nothing until an
 * ELK engine has loaded. `elk.lineHops` is drawn by core (D537): it overrides the shared
 * `lineHops` key whenever an ELK layout lays the diagram out, with no hook here.
 */
import type { ExtensionPlugin } from '@mermaid-js/core';
import type { ConfigFragment } from '@mermaid-js/core/config';
import type { LayoutEngine } from '@mermaid-js/core/layout';
import type { ElkAlgorithm } from './adapter.ts';
import { elkExtension, loadElkEngine } from './extension.ts';
import { configFragment } from './generated/config-fragment.ts';

/** A layout name and its engine, loaded on first use (`mermaid`'s `LayoutLoader`). */
export interface ElkLayoutLoader {
  readonly kind: 'layout';
  readonly name: string;
  loader(): Promise<LayoutEngine>;
  /** The `elk` config section (D153), shared by every loader. */
  readonly config: ConfigFragment;
  /** The package's hooks, shared by every loader. */
  readonly extension: ExtensionPlugin;
}

/** Every v12 ELK layout name and the ELK algorithm it selects (D171). */
const NAMES: readonly (readonly [string, ElkAlgorithm])[] = [
  ['elk', 'layered'],
  ['elk.layered', 'layered'],
  ['elk.stress', 'stress'],
  ['elk.force', 'force'],
  ['elk.mrtree', 'mrtree'],
  ['elk.sporeOverlap', 'sporeOverlap'],
  ['elk.box', 'box'],
  ['elk.rectpacking', 'rectpacking'],
  ['elk.radial', 'radial'],
];

/** The nine ELK layout loaders (`elk` and `elk.<algorithm>`). */
export const elkLayouts: readonly ElkLayoutLoader[] = NAMES.map(([name, algorithm]) => ({
  kind: 'layout',
  name,
  config: configFragment,
  extension: elkExtension,
  loader: () => loadElkEngine(algorithm),
}));

export default elkLayouts;
