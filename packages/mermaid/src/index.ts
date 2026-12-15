/**
 * Public mermaid API (DESIGN §3): render, prepare, renderSync, preload, parse, initialize,
 * detectType, supportsFormat and the register functions. The v12 `mermaidAPI` object is
 * removed (R-API-5). `run` and `mount` are the DOM adapter (`@mermaid-js/mermaid-base`).
 */
import type { Mermaid } from '@mermaid-js/mermaid-base';
import { createInstance } from '@mermaid-js/mermaid-base/internal';
import { FIRST_PARTY } from './generated/registry.gen.ts';
import { LAYOUT_PARTS } from './layout-parts.ts';
import { VERSION } from './version.ts';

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
} from '@mermaid-js/mermaid-base';

/**
 * A new `mermaid` API object, with its own registry and defaults and every first-party diagram.
 */
export function createMermaid(): Mermaid {
  return createInstance(FIRST_PARTY, undefined, LAYOUT_PARTS, VERSION);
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
  supportsFormat,
  registerPlugins,
  registerExternalDiagrams,
  registerLayoutLoaders,
  registerIconPacks,
  setParseErrorHandler,
  init,
  getRegisteredDiagramsMetadata,
} = mermaid;

export default mermaid;
