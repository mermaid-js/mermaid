/**
 * `@mermaid-js/mermaid-max` (D910, D911): the distribution tier that pre-registers every public
 * browser-compatible first-party extension plugin and layout engine as lazy loaders on its own
 * independent Mermaid instance, without modifying `mermaid`'s default instance.
 */
import elkLayouts from '@mermaid-js/layout-elk';
import gridLayouts from '@mermaid-js/layout-grid';
import tidyTreeLayouts from '@mermaid-js/layout-tidy-tree';
import {
  registerExtensionsSync,
  type RegisteredExtension,
} from '@mermaid-js/mermaid-base/internal';
import { handDrawnLoader } from '@mermaid-js/plugin-hand-drawn/loader';
import { createHtmlLabelsLoader } from '@mermaid-js/plugin-html-labels/loader';
import { iconsLoader } from '@mermaid-js/plugin-icons/loader';
import { interactionsLoader } from '@mermaid-js/plugin-interactions/loader';
import { math } from '@mermaid-js/plugin-math';
import {
  createMermaid as createBaseMermaid,
  type InitializeConfig,
  type LayoutLoader,
  type Mermaid,
} from 'mermaid';

export {
  MermaidError,
  NotLoadedError,
  renderErrorSvg,
  UnsupportedFormatError,
  readManifest,
  type AsyncIconLoader,
  type DiagramPlugin,
  type ExtensionClaim,
  type ExtensionPlugin,
  type ExternalDiagram,
  type FirstPartyDiagramId,
  type FirstPartyDiagramLoader,
  type FontRange,
  type FontTable,
  type HookContext,
  type IconifyAlias,
  type IconifyIcon,
  type IconifyJSON,
  type IconLoader,
  type IconPacks,
  type IconPackState,
  type InitializeConfig,
  type IntegratorOptions,
  type LaidOut,
  type LayoutLoader,
  type LazyDiagram,
  type LazyExtension,
  type ManifestPlugin,
  type Mermaid,
  type MermaidConfig,
  type MermaidErrorCode,
  type MermaidPlugin,
  type Mounted,
  type MountOptions,
  type ParseErrorHandler,
  type ParseOptions,
  type ParseResult,
  type PluginManifest,
  type PreloadRequest,
  type Prepared,
  type RegisterOptions,
  type RenderOptions,
  type RenderResult,
  type Resource,
  type RunOptions,
  type SvgRenderOptions,
  type SyncIconLoader,
  type TextRenderContext,
  type TextRenderOptions,
  type TextRenderResult,
  type StyledTextRenderResult,
  type StyledTextRun,
  type TextRole,
  type Warning,
} from 'mermaid';

/**
 * Integrator configuration accepted by `@mermaid-js/mermaid-max`'s `initialize()`, extending
 * `InitializeConfig` with the config keys of the pre-registered first-party plugins and layouts.
 */
export interface MaxInitializeConfig extends InitializeConfig {
  /** Enable HTML labels (`@mermaid-js/plugin-html-labels`, alias for `html.labels`; D911). */
  htmlLabels?: boolean;
  /** HTML labels plugin settings (`@mermaid-js/plugin-html-labels`; off by default in max, D911). */
  html?: { labels?: boolean };
  /** Hand-drawn look toggle (`@mermaid-js/plugin-hand-drawn`). */
  handDrawn?: boolean;
  /** Deterministic seed for `@mermaid-js/plugin-hand-drawn`. */
  handDrawnSeed?: number;
  /** ELK layout options (`@mermaid-js/layout-elk`). */
  elk?: Record<string, unknown>;
  /** Tidy-tree layout options (`@mermaid-js/layout-tidy-tree`). */
  tidyTree?: Record<string, unknown>;
  /** Grid layout options (`@mermaid-js/layout-grid`). */
  grid?: Record<string, unknown>;
  /** Interactions plugin settings (`@mermaid-js/plugin-interactions`). */
  interactions?: { foldToggle?: boolean };
}

/** Public API object returned by `@mermaid-js/mermaid-max`'s `createMermaid()`. */
export type MermaidMax = Omit<Mermaid, 'initialize'> & {
  initialize: (config?: MaxInitializeConfig) => void;
};

/**
 * The five browser-compatible first-party extensions, registered lazily (D910, D911).
 * HTML labels default to off and `html` is listed in `secure`, so only the integrator's
 * `initialize({ htmlLabels: true })` can enable them; diagram text cannot.
 */
const MAX_EXTENSIONS: readonly RegisteredExtension[] = [
  handDrawnLoader,
  createHtmlLabelsLoader({ defaultEnabled: false, secure: true }),
  iconsLoader,
  interactionsLoader,
  math,
];

/** The three external first-party layout loader packages (D910, D911). */
const MAX_LAYOUTS: readonly LayoutLoader[] = [...elkLayouts, ...tidyTreeLayouts, ...gridLayouts];

/**
 * A new `mermaid` API object with every first-party diagram and every public browser-compatible
 * first-party plugin and layout engine pre-registered as lazy loaders.
 */
export function createMermaid(): MermaidMax {
  const api = createBaseMermaid();
  registerExtensionsSync(api, MAX_EXTENSIONS);
  api.registerLayoutLoaders(MAX_LAYOUTS);
  return api as MermaidMax;
}

const mermaid: MermaidMax = createMermaid();

export const {
  render,
  prepare,
  renderSync,
  preload,
  parse,
  initialize,
  run,
  mount,
  contentLoaded,
  detectType,
  registerPlugins,
  registerExternalDiagrams,
  registerLayoutLoaders,
  registerIconPacks,
  setParseErrorHandler,
  init,
  getRegisteredDiagramsMetadata,
} = mermaid;

// Typed through `Mermaid` so the emitted `.d.ts` references `mermaid` rather than `@mermaid-js/core`.
export const supportsFormat: Mermaid['supportsFormat'] = mermaid.supportsFormat;

export default mermaid;
