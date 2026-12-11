/**
 * `@mermaid-js/mermaid-max` (D908, D909): the distribution tier that pre-registers every public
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
import { createMermaid as createBaseMermaid, type LayoutLoader, type Mermaid } from 'mermaid';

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
  type Mounted,
  type MountOptions,
  type ParseErrorHandler,
  type ParseOptions,
  type ParseResult,
  type PluginManifest,
  type PreloadRequest,
  type Prepared,
  type RenderOptions,
  type RenderResult,
  type Resource,
  type RunOptions,
  type SvgRenderOptions,
  type SyncIconLoader,
  type TextRenderContext,
  type TextRenderOptions,
  type TextRenderResult,
  type Warning,
} from 'mermaid';

/**
 * The five browser-compatible first-party extensions, registered lazily (D908, D909).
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

/** The three external first-party layout loader packages (D908, D909). */
const MAX_LAYOUTS: readonly LayoutLoader[] = [...elkLayouts, ...tidyTreeLayouts, ...gridLayouts];

/**
 * A new `mermaid` API object with every first-party diagram and every public browser-compatible
 * first-party plugin and layout engine pre-registered as lazy loaders.
 */
export function createMermaid(): Mermaid {
  const api = createBaseMermaid();
  registerExtensionsSync(api, MAX_EXTENSIONS);
  api.registerLayoutLoaders(MAX_LAYOUTS);
  return api;
}

const mermaid = createMermaid();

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
